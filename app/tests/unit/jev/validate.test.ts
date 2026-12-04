import { describe, expect, it } from 'vitest';
import { JEV_KEYS, type JevKey, type Thresholds } from '@/domain/types';
import { StepError } from '@/server/openrouter/errors';
import { validateAndMap } from '@/server/jev/validate';

const thresholds: Thresholds = {
  known_issue_match: 0.8,
  user_caused_damage: 0.7,
  recommended_decision: 0.8,
  next_step: 0.6,
};

const decision = { type: 'choice', choice: 'accept', probabilities: { accept: 0.91, reject: 0.07, partial_refund: 0.02 } };
const nextStep = {
  type: 'choice',
  choice: 'send_to_human',
  probabilities: { decide_automatically: 0.2, send_to_human: 0.5, ask_customer: 0.3 },
};

function answers(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    known_issue_match: { type: 'boolean', probability: 0.95 },
    user_caused_damage: { type: 'boolean', probability: 0.12 },
    recommended_decision: decision,
    next_step: nextStep,
    ...overrides,
  };
}

const allAsked: JevKey[] = [...JEV_KEYS];

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof StepError ? e.code : `other:${String(e)}`;
  }
  return undefined;
}

describe('validateAndMap', () => {
  it('maps boolean probability 0.12 to false with probability 0.88', () => {
    const [, damage] = validateAndMap({ answers: answers(), asked: allAsked }, thresholds, {});
    expect(damage.key).toBe('user_caused_damage');
    expect(damage.value).toBe(false);
    expect(damage.probability).toBeCloseTo(0.88, 10);
    expect(damage.distribution).toEqual({ true: 0.12, false: expect.closeTo(0.88, 10) });
    expect(damage.threshold).toBe(0.7);
    expect(damage.belowThreshold).toBe(false);
    expect(damage.asked).toBe(true);
  });

  it('maps boolean probability 0.5 to true', () => {
    const [issue] = validateAndMap(
      { answers: answers({ known_issue_match: { type: 'boolean', probability: 0.5 } }), asked: allAsked },
      thresholds,
      {},
    );
    expect(issue.value).toBe(true);
    expect(issue.probability).toBe(0.5);
    expect(issue.belowThreshold).toBe(true);
  });

  it('maps choices to the chosen value with its own probability and keeps the distribution', () => {
    const judgments = validateAndMap({ answers: answers(), asked: allAsked }, thresholds, {});
    expect(judgments.map((j) => j.key)).toEqual([...JEV_KEYS]);
    const [, , rec, next] = judgments;
    expect(rec.value).toBe('accept');
    expect(rec.probability).toBe(0.91);
    expect(rec.distribution).toEqual(decision.probabilities);
    expect(rec.belowThreshold).toBe(false);
    expect(next.value).toBe('send_to_human');
    expect(next.probability).toBe(0.5);
    expect(next.belowThreshold).toBe(true);
  });

  it('attaches confidence from the map, null when absent', () => {
    const judgments = validateAndMap({ answers: answers(), asked: allAsked }, thresholds, { user_caused_damage: 0.66 });
    expect(judgments[1].confidence).toBe(0.66);
    expect(judgments[0].confidence).toBeNull();
  });

  it('stores a not-asked question as asked=false with null value', () => {
    const asked = allAsked.filter((k) => k !== 'known_issue_match');
    const raw = answers();
    delete raw.known_issue_match;
    const [issue, ...rest] = validateAndMap({ answers: raw, asked }, thresholds, {});
    expect(issue).toEqual({
      key: 'known_issue_match',
      asked: false,
      value: null,
      probability: null,
      distribution: null,
      confidence: null,
      threshold: 0.8,
      belowThreshold: false,
    });
    expect(rest).toHaveLength(3);
  });

  it('rejects probability 1.2 (and negative) as INVALID_MODEL_OUTPUT', () => {
    for (const p of [1.2, -0.1]) {
      expect(
        code(() =>
          validateAndMap(
            { answers: answers({ user_caused_damage: { type: 'boolean', probability: p } }), asked: allAsked },
            thresholds,
            {},
          ),
        ),
      ).toBe('INVALID_MODEL_OUTPUT');
    }
  });

  it('rejects a missing asked answer', () => {
    const raw = answers();
    delete raw.next_step;
    expect(code(() => validateAndMap({ answers: raw, asked: allAsked }, thresholds, {}))).toBe('INVALID_MODEL_OUTPUT');
  });

  it('rejects an unknown choice, a choice with missing probability, and a wrong answer type', () => {
    const bad = [
      { recommended_decision: { type: 'choice', choice: 'refund_all', probabilities: { refund_all: 0.9 } } },
      { recommended_decision: { type: 'choice', choice: 'accept', probabilities: { reject: 1 } } },
      { recommended_decision: { type: 'choice', choice: 'accept' } },
      { recommended_decision: { type: 'boolean', probability: 0.9 } },
      { user_caused_damage: { type: 'boolean', probability: 'high' } },
      { next_step: null },
    ];
    for (const override of bad) {
      expect(code(() => validateAndMap({ answers: answers(override), asked: allAsked }, thresholds, {}))).toBe(
        'INVALID_MODEL_OUTPUT',
      );
    }
  });

  it('rejects a choice probability outside [0,1]', () => {
    const rec = { type: 'choice', choice: 'accept', probabilities: { accept: 1.4, reject: 0, partial_refund: 0 } };
    expect(code(() => validateAndMap({ answers: answers({ recommended_decision: rec }), asked: allAsked }, thresholds, {}))).toBe(
      'INVALID_MODEL_OUTPUT',
    );
  });
});
