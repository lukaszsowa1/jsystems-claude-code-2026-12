import { evaluateRules, type RuleFacts } from '@/domain/rules';
import {
  JEV_KEYS,
  type ImageAnalysis,
  type JevJudgment,
  type JevKey,
  type PolicyInput,
  type StepName,
  type StepStatus,
} from '@/domain/types';

export const BD = '2026-07-01';
export const OPEN_DATE = '2026-06-20'; // 11 days
export const CLOSED_DATE = '2026-06-01'; // 30 days
export const EXPIRED_DATE = '2023-01-01';

export function facts(over: Partial<RuleFacts> = {}): RuleFacts {
  return {
    orderState: 'verified_completed',
    orderStatus: 'completed',
    productId: 6,
    effectivePurchaseDate: OPEN_DATE,
    caseType: 'return',
    reasonCategory: 'changed mind',
    productKnown: true,
    ...over,
  };
}

export function judgment(key: JevKey, value: boolean | string | null, p: number | null = 0.99, threshold = 0.8): JevJudgment {
  return {
    key,
    asked: value !== null,
    value,
    probability: p,
    distribution: null,
    confidence: p,
    threshold,
    belowThreshold: p !== null && value !== null && p < threshold,
  };
}

export type JevSpec = Partial<Record<JevKey, [boolean | string, number?] | null>>;

export function jevOf(spec: JevSpec): JevJudgment[] {
  return JEV_KEYS.map((k) => {
    const s = spec[k];
    return s ? judgment(k, s[0], s[1] ?? 0.99) : judgment(k, null, null);
  });
}

export function steps(over: Partial<Record<StepName, StepStatus>> = {}): PolicyInput['steps'] {
  return { image_analysis: 'done', jev: 'done', agent: 'done', ...over };
}

export function input(f: Partial<RuleFacts>, jev: JevSpec | null, over: Partial<PolicyInput> = {}): PolicyInput {
  const ff = facts(f);
  return {
    caseType: ff.caseType,
    reasonCategory: ff.reasonCategory,
    rules: evaluateRules(ff, BD),
    jev: jev === null ? null : jevOf(jev),
    imageAnalysis: null,
    steps: steps(),
    thresholds: { known_issue_match: 0.8, user_caused_damage: 0.8, recommended_decision: 0.8, next_step: 0.8 },
    ...over,
  };
}

export function complaintImage(
  over: Partial<{ deviceVisible: boolean; showsReportedProblem: 'yes' | 'no' | 'not_visible' }> = {},
): ImageAnalysis {
  return {
    kind: 'complaint',
    result: {
      deviceVisible: true,
      deviceMatchesCategory: 'yes',
      damageVisible: false,
      damageTypes: [],
      damageLocation: '',
      likelyCause: 'unknown',
      showsReportedProblem: 'yes',
      observations: 'x',
      assessmentConfidence: 'high',
      ...over,
    },
  };
}

export function returnImage(): ImageAnalysis {
  return {
    kind: 'return',
    result: {
      deviceVisible: false,
      deviceMatchesCategory: 'yes',
      signsOfUse: false,
      signsOfUseDetails: '',
      damageVisible: false,
      completeness: 'yes',
      originalPackaging: 'yes',
      resaleCondition: 'yes',
      observations: 'x',
      assessmentConfidence: 'high',
    },
  };
}
