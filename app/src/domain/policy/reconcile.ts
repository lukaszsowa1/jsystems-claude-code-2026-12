import {
  POLICY_RULE_IDS,
  stricterRouting,
  type AgentProposalArgs,
  type PolicyOutcome,
  type PolicyRuleId,
  type ProposalRecord,
  type Routing,
  type RoutingReason,
} from '../types';
import { conflictText, reason } from './reasons';

type Meta = { version: number; messageId: string | null; isRevision: boolean };

const KNOWN: readonly string[] = POLICY_RULE_IDS;

export function reconcileProposal(
  args: AgentProposalArgs | null,
  policy: PolicyOutcome,
  meta: Meta,
): { proposal: ProposalRecord; droppedRuleIds: string[] } {
  const base = { version: meta.version, messageId: meta.messageId, isRevision: meta.isRevision };
  if (args === null) {
    return {
      droppedRuleIds: [],
      proposal: {
        ...base,
        decision: policy.decision,
        outcome: policy.outcome,
        citedRuleIds: policy.appliedRuleIds,
        knownIssueId: policy.knownIssueId,
        routing: 'human',
        routingReasons: [...policy.routingReasons, reason('NO_AGENT_PROPOSAL')],
        conflict: null,
        customerInfoNeeded: null,
        source: 'policy_fallback',
      },
    };
  }

  const differs = policy.decision !== null && args.decision !== policy.decision;
  let conflict: string | null = args.conflict ?? null;
  if (differs && policy.decision !== null && (policy.hard || conflict === null)) {
    conflict = conflictText(args.decision, policy.decision, policy.hard);
  }

  const stored = policy.hard
    ? { decision: policy.decision, outcome: policy.outcome, knownIssueId: policy.knownIssueId }
    : {
        decision: args.decision,
        outcome: args.outcome,
        knownIssueId: args.knownIssueId ?? (differs || policy.decision === null ? null : policy.knownIssueId),
      };

  let routing: Routing = stricterRouting(policy.routing, args.routingRequest);
  const reasons: RoutingReason[] = [...policy.routingReasons];
  const add = (code: string) => {
    reasons.push(reason(code));
  };
  if (conflict !== null) {
    routing = 'human';
    add('AGENT_CONFLICT');
  }
  if (args.routingRequest === 'human') add('AGENT_REQUESTED_HUMAN');
  if (args.routingRequest === 'customer_info') add('AGENT_REQUESTED_CUSTOMER_INFO');

  const cited = args.citedRuleIds.filter((id) => KNOWN.includes(id)) as PolicyRuleId[];
  const dropped = args.citedRuleIds.filter((id) => !KNOWN.includes(id));

  return {
    droppedRuleIds: dropped,
    proposal: {
      ...base,
      ...stored,
      citedRuleIds: cited.length > 0 ? cited : policy.appliedRuleIds,
      routing,
      routingReasons: reasons,
      conflict,
      customerInfoNeeded: args.customerInfoNeeded ?? null,
      source: 'agent',
    },
  };
}
