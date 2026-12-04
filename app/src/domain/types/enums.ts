import { z } from 'zod';

export const CASE_TYPES = ['complaint', 'return'] as const;
export const COMPLAINT_REASONS = [
  'battery issue',
  'connectivity issues',
  'damaged in transport',
  'manufacturing defect',
  'performance issues',
  'screen defect',
] as const;
export const RETURN_REASONS = ['changed mind', 'does not meet expectations', 'wrong item delivered'] as const;
export const REASON_CATEGORIES = [...COMPLAINT_REASONS, ...RETURN_REASONS] as const;
export const EQUIPMENT_CATEGORIES = ['laptop', 'smartphone', 'tablet', 'monitor', 'headphones', 'smartwatch', 'router'] as const;
export const DECISIONS = ['accept', 'reject', 'partial_refund'] as const;
export const OUTCOMES = [
  'refund',
  'repair',
  'replacement',
  'battery_or_device_replacement',
  'unit_replacement',
  'paid_repair_offer',
  'firmware_update',
  'none',
] as const;
export const ROUTINGS = ['ready', 'customer_info', 'human'] as const; // strictness: ready < customer_info < human
export const ORDER_STATES = ['verified_completed', 'verified_not_completed', 'not_found', 'not_provided'] as const;
export const STEP_NAMES = ['image_analysis', 'jev', 'agent'] as const;
export const STEP_STATUSES = ['pending', 'running', 'done', 'failed', 'skipped'] as const;
export const RULE_IDS = [
  'ORDER',
  'DAYS_SINCE_PURCHASE',
  'RETURN_WINDOW',
  'WARRANTY',
  'PRODUCT_CARD',
  'KNOWN_ISSUES',
  'TRANSPORT_WINDOW',
] as const;
export const RULE_STATUSES = ['pass', 'fail', 'not_applicable', 'not_verified'] as const;
export const POLICY_RULE_IDS = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6'] as const;
export const KNOWN_ISSUE_CLASSIFICATIONS = ['qualifying', 'not_qualifying', 'user_damage', 'informational'] as const;
export const REMEDIES = [
  'battery_or_device_replacement',
  'unit_replacement',
  'firmware_update',
  'within_norm',
  'paid_repair_offer',
  'none',
] as const;
export const JEV_KEYS = ['known_issue_match', 'user_caused_damage', 'recommended_decision', 'next_step'] as const;
export const NEXT_STEPS = ['decide_automatically', 'send_to_human', 'ask_customer'] as const;

export const CaseTypeSchema = z.enum(CASE_TYPES);
export const ReasonCategorySchema = z.enum(REASON_CATEGORIES);
export const EquipmentCategorySchema = z.enum(EQUIPMENT_CATEGORIES);
export const DecisionSchema = z.enum(DECISIONS);
export const OutcomeSchema = z.enum(OUTCOMES);
export const RoutingSchema = z.enum(ROUTINGS);
export const OrderStateSchema = z.enum(ORDER_STATES);
export const StepNameSchema = z.enum(STEP_NAMES);
export const StepStatusSchema = z.enum(STEP_STATUSES);
export const RuleIdSchema = z.enum(RULE_IDS);
export const RuleStatusSchema = z.enum(RULE_STATUSES);
export const PolicyRuleIdSchema = z.enum(POLICY_RULE_IDS);
export const KnownIssueClassificationSchema = z.enum(KNOWN_ISSUE_CLASSIFICATIONS);
export const RemedySchema = z.enum(REMEDIES);
export const JevKeySchema = z.enum(JEV_KEYS);
export const NextStepSchema = z.enum(NEXT_STEPS);

export type CaseType = z.infer<typeof CaseTypeSchema>;
export type ReasonCategory = z.infer<typeof ReasonCategorySchema>;
export type EquipmentCategory = z.infer<typeof EquipmentCategorySchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type Outcome = z.infer<typeof OutcomeSchema>;
export type Routing = z.infer<typeof RoutingSchema>;
export type OrderState = z.infer<typeof OrderStateSchema>;
export type StepName = z.infer<typeof StepNameSchema>;
export type StepStatus = z.infer<typeof StepStatusSchema>;
export type RuleId = z.infer<typeof RuleIdSchema>;
export type RuleStatus = z.infer<typeof RuleStatusSchema>;
export type PolicyRuleId = z.infer<typeof PolicyRuleIdSchema>;
export type KnownIssueClassification = z.infer<typeof KnownIssueClassificationSchema>;
export type Remedy = z.infer<typeof RemedySchema>;
export type JevKey = z.infer<typeof JevKeySchema>;
export type NextStep = z.infer<typeof NextStepSchema>;

export const ROUTING_RANK: Record<Routing, number> = { ready: 0, customer_info: 1, human: 2 };

export function reasonsForType(type: CaseType): readonly string[] {
  return type === 'complaint' ? COMPLAINT_REASONS : RETURN_REASONS;
}

export function isReasonCompatible(type: CaseType, reason: string): boolean {
  return reasonsForType(type).includes(reason);
}

export function stricterRouting(a: Routing, b: Routing): Routing {
  return ROUTING_RANK[a] >= ROUTING_RANK[b] ? a : b;
}
