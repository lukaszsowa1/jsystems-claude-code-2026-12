// Agent tools (ADR-001 section 3.8): three read-only lookups and `record_proposal`, the only write.
import { tool } from 'ai';
import { z } from 'zod';
import { reconcileProposal } from '@/domain/policy';
import { AgentProposalArgsSchema, type AgentProposalArgs, type HistoryEntry, type ProposalRecord } from '@/domain/types';
import {
  getCustomerHistory,
  getLatestPolicyOutcome,
  getLatestProposal,
  getOrder,
  insertProposal,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { assertStillOpen } from '@/server/pipeline/steps';
import { searchProductCards } from '@/server/kb';

export const HISTORY_LIMIT = 20;

export type StoredProposalView = ProposalRecord & { isRevision: boolean };

export interface AgentToolsDeps {
  db: Db;
  caseId: number;
  /** Customer of the case; the agent can only read this customer's history. */
  customerId: number | null;
  /** Id of the assistant message being produced (stored with each proposal). */
  messageId: string;
  /** Proposals prepared in this turn, in order; the stream persists them with the message. */
  prepared: PreparedProposal[];
  /** Called synchronously with each prepared proposal (the stream writes `data-proposal`). */
  onProposal: (proposal: StoredProposalView) => void;
}

export function lookupCustomerHistory(db: Db, customerId: number | null): { count: number; entries: HistoryEntry[] } {
  if (customerId === null) return { count: 0, entries: [] };
  return getCustomerHistory(db, customerId, HISTORY_LIMIT);
}

export interface PreparedProposal {
  proposal: StoredProposalView;
  policyOutcomeId: number;
  /** Rows are written together with the assistant message (app_proposals.message_id references app_messages). */
  args: AgentProposalArgs | null;
}

/**
 * Reconciles against the LATEST policy outcome and predicts the next version (`pending` proposals of this turn
 * are not stored yet). Nothing is written: see `persistProposals`.
 */
export function prepareProposal(
  db: Db,
  caseId: number,
  messageId: string,
  args: AgentProposalArgs | null,
  pending: number,
): PreparedProposal {
  assertStillOpen(db, caseId);
  const policy = getLatestPolicyOutcome(db, caseId);
  if (!policy) throw new Error(`Zgłoszenie ${caseId} nie ma wyniku polityki`);
  const next = (getLatestProposal(db, caseId)?.version ?? 0) + pending + 1;
  const { proposal, droppedRuleIds } = reconcileProposal(args, policy.outcome, { version: next, messageId, isRevision: next > 1 });
  if (droppedRuleIds.length > 0) console.warn('[agent] dropped unknown rule ids', droppedRuleIds);
  return { proposal: { ...proposal, isRevision: next > 1 }, policyOutcomeId: policy.id, args };
}

/** Call inside the transaction that stores the assistant message (the FK needs the message row first). */
export function persistProposals(db: Db, caseId: number, prepared: PreparedProposal[]): void {
  for (const { proposal, policyOutcomeId } of prepared) {
    const stored = insertProposal(db, caseId, {
      decision: proposal.decision,
      outcome: proposal.outcome,
      citedRuleIds: proposal.citedRuleIds,
      knownIssueId: proposal.knownIssueId,
      routing: proposal.routing,
      routingReasons: proposal.routingReasons,
      conflict: proposal.conflict,
      customerInfoNeeded: proposal.customerInfoNeeded,
      source: proposal.source,
      messageId: proposal.messageId,
      policyOutcomeId,
    });
    // The tool result and the data-proposal part reported `proposal.version`; never store a different one.
    if (stored !== proposal.version) throw new Error(`Wersja propozycji ${stored} różni się od zgłoszonej ${proposal.version}`);
  }
}

export function createAgentTools(deps: AgentToolsDeps) {
  const { db, caseId } = deps;
  return {
    lookup_order: tool({
      description: 'Look up an order by its numeric ID: status, date, customer name and items. Read-only.',
      inputSchema: z.object({ orderId: z.number().int().positive() }),
      execute: async ({ orderId }) => {
        const order = getOrder(db, orderId);
        return order ? { found: true as const, order } : { found: false as const };
      },
    }),
    lookup_customer_history: tool({
      description: "Complaint and return history (count and the last 20 entries) of this case's customer. Takes no input.",
      inputSchema: z.object({}),
      execute: async () => lookupCustomerHistory(db, deps.customerId),
    }),
    search_product_cards: tool({
      description: 'Search the product cards (knowledge base) by words; returns up to 3 matching sections.',
      inputSchema: z.object({ query: z.string().min(1).max(200) }),
      execute: async ({ query }) => ({
        sections: searchProductCards(query).map((s) => ({ file: s.file, heading: s.heading, text: s.text })),
      }),
    }),
    record_proposal: tool({
      description:
        'Record the decision proposal for this case. The server reconciles it with the policy and returns the stored version, decision and final routing.',
      inputSchema: AgentProposalArgsSchema,
      execute: async (args) => {
        const prepared = prepareProposal(db, caseId, deps.messageId, args, deps.prepared.length);
        deps.prepared.push(prepared);
        deps.onProposal(prepared.proposal);
        const { version, decision, routing } = prepared.proposal;
        return { version, decision, routing };
      },
    }),
  };
}

export type AgentTools = ReturnType<typeof createAgentTools>;
