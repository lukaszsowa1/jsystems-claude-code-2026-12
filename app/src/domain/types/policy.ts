import { z } from 'zod';
import {
  CaseTypeSchema,
  DecisionSchema,
  JevKeySchema,
  OutcomeSchema,
  PolicyRuleIdSchema,
  RoutingSchema,
  StepNameSchema,
  StepStatusSchema,
} from './enums';
import { ImageAnalysisSchema } from './image-analysis';
import { JevJudgmentSchema, ThresholdsSchema } from './jev';
import { RuleResultsSchema } from './facts';

export const RoutingReasonSchema = z.object({ code: z.string(), text: z.string() });
export type RoutingReason = z.infer<typeof RoutingReasonSchema>;

export const PolicyInputSchema = z.object({
  caseType: CaseTypeSchema,
  reasonCategory: z.string(),
  rules: RuleResultsSchema,
  jev: z.array(JevJudgmentSchema).nullable(),
  imageAnalysis: ImageAnalysisSchema.nullable(),
  steps: z.record(StepNameSchema, StepStatusSchema),
  thresholds: ThresholdsSchema,
});
export type PolicyInput = z.infer<typeof PolicyInputSchema>;

export const PolicyOutcomeSchema = z.object({
  decision: DecisionSchema.nullable(),
  outcome: OutcomeSchema.nullable(),
  hard: z.boolean(),
  appliedRuleIds: z.array(PolicyRuleIdSchema),
  knownIssueId: z.string().nullable(),
  routing: RoutingSchema,
  routingReasons: z.array(RoutingReasonSchema),
  usedJudgments: z.array(JevKeySchema),
  belowThreshold: z.array(JevKeySchema),
});
export type PolicyOutcome = z.infer<typeof PolicyOutcomeSchema>;

export const AgentProposalArgsSchema = z.object({
  decision: DecisionSchema,
  outcome: OutcomeSchema,
  citedRuleIds: z.array(z.string()).min(1),
  knownIssueId: z.string().optional(),
  routingRequest: RoutingSchema,
  conflict: z.string().optional(),
  customerInfoNeeded: z.array(z.string()).optional(),
});
export type AgentProposalArgs = z.infer<typeof AgentProposalArgsSchema>;

export const ProposalRecordSchema = z.object({
  version: z.number(),
  decision: DecisionSchema.nullable(),
  outcome: OutcomeSchema.nullable(),
  citedRuleIds: z.array(PolicyRuleIdSchema),
  knownIssueId: z.string().nullable(),
  routing: RoutingSchema,
  routingReasons: z.array(RoutingReasonSchema),
  conflict: z.string().nullable(),
  customerInfoNeeded: z.array(z.string()).nullable(),
  source: z.enum(['agent', 'policy_fallback']),
  messageId: z.string().nullable(),
  isRevision: z.boolean(),
});
export type ProposalRecord = z.infer<typeof ProposalRecordSchema>;

export const FinalDecisionInputSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }),
  z.object({
    action: z.literal('override'),
    decision: DecisionSchema,
    reason: z.string().trim().min(10, 'OVERRIDE_REASON_TOO_SHORT'),
  }),
]);
export type FinalDecisionInput = z.infer<typeof FinalDecisionInputSchema>;
