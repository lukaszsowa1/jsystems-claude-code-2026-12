// Jev answer validator and mapper to JevJudgments (ADR-001 section 3.6, PRD AC-26).
import { DECISIONS, JEV_KEYS, NEXT_STEPS, type JevJudgment, type JevKey, type Thresholds } from '@/domain/types';
import { StepError } from '@/server/openrouter/errors';

const CHOICES: Partial<Record<JevKey, readonly string[]>> = {
  recommended_decision: DECISIONS,
  next_step: NEXT_STEPS,
};

function invalid(detail: string): never {
  throw new StepError('INVALID_MODEL_OUTPUT', detail);
}

function isUnit(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

type Mapped = Pick<JevJudgment, 'value' | 'probability' | 'distribution'>;

function mapAnswer(key: JevKey, answer: unknown): Mapped {
  const a = asRecord(answer);
  if (!a) invalid(`Brak odpowiedzi Jev dla pytania ${key}`);
  const choices = CHOICES[key];
  if (!choices) {
    if (a.type !== 'boolean' || !isUnit(a.probability)) invalid(`Nieprawidłowa odpowiedź logiczna dla ${key}`);
    const p = a.probability;
    return { value: p >= 0.5, probability: Math.max(p, 1 - p), distribution: { true: p, false: 1 - p } };
  }
  if (a.type !== 'choice' || typeof a.choice !== 'string' || !choices.includes(a.choice)) {
    invalid(`Nieprawidłowy wybór dla ${key}`);
  }
  const probs = asRecord(a.probabilities);
  if (!probs) invalid(`Brak rozkładu prawdopodobieństw dla ${key}`);
  const distribution: Record<string, number> = {};
  for (const [name, p] of Object.entries(probs)) {
    if (!isUnit(p)) invalid(`Prawdopodobieństwo poza zakresem 0-1 dla ${key}`);
    distribution[name] = p;
  }
  const chosen = distribution[a.choice];
  if (chosen === undefined) invalid(`Brak prawdopodobieństwa wybranej opcji dla ${key}`);
  return { value: a.choice, probability: chosen, distribution };
}

export function validateAndMap(
  raw: { answers: Record<string, unknown>; asked: JevKey[] },
  thresholds: Thresholds,
  confidences: Record<string, number | undefined>,
): JevJudgment[] {
  return JEV_KEYS.map((key): JevJudgment => {
    const threshold = thresholds[key];
    if (!raw.asked.includes(key)) {
      return {
        key,
        asked: false,
        value: null,
        probability: null,
        distribution: null,
        confidence: null,
        threshold,
        belowThreshold: false,
      };
    }
    const mapped = mapAnswer(key, raw.answers[key]);
    return {
      key,
      asked: true,
      ...mapped,
      confidence: confidences[key] ?? null,
      threshold,
      belowThreshold: (mapped.probability as number) < threshold,
    };
  });
}
