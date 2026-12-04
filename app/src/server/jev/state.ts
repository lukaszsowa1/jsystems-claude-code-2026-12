// Jev state builder (ADR-001 section 3.6). Pure: no I/O.
// Rule flags carry booleans and enums only (TAC-001-03). Customer history entries do carry dates:
// TAC-001-03 forbids date arithmetic and comparisons by the model, not data, so history is kept as given.
import { createHash } from 'node:crypto';
import type { Experimental_DecisionStatePart as DecisionStatePart } from 'ai';
import type { KnownIssue } from '@/domain/known-issues';
import type { CaseType, HistoryEntry, ImageAnalysis, ReasonCategory, RuleResults } from '@/domain/types';

export type JevCaseContext = {
  caseType: CaseType;
  reasonCategory: ReasonCategory | string;
  description: string;
  imageAnalysis: ImageAnalysis | null;
  rules: RuleResults;
  /** The product's registry issues. */
  knownIssues: KnownIssue[];
  history: { count: number; last: HistoryEntry[] };
  jpeg: Uint8Array | null;
  conversationNotes?: string;
};

/** Escapes text placed between tags so it cannot open or close a tag (shared with the agent context). */
export function escapeForTag(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Escapes only angle brackets (free chat text keeps its ampersands). */
export function escapeAngles(text: string): string {
  return text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const NOTES_MAX = 2000;
const HISTORY_MAX = 5;

function ruleFlags(ctx: JevCaseContext) {
  const { derived, knownIssues } = ctx.rules;
  return {
    order_verified: derived.orderState === 'verified_completed' || derived.orderState === 'verified_not_completed',
    order_completed: derived.orderState === 'verified_completed',
    within_return_window: derived.returnWindow === 'open',
    warranty_active: derived.warranty === 'active',
    transport_window: derived.transportWindow,
    known_issue_date_condition_met: Object.fromEntries(knownIssues.map((k) => [k.issueId, k.dateConditionMet])),
  };
}

function knownIssueSection(ctx: JevCaseContext) {
  return ctx.knownIssues.map((k) => ({
    issueId: k.issueId,
    classification: k.classification,
    cardQuote: k.cardQuote,
  }));
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function buildJevState(ctx: JevCaseContext): { parts: DecisionStatePart[]; stateForStorage: object } {
  const description = `<customer_text untrusted="true">${escapeForTag(ctx.description)}</customer_text>`;
  const imageAnalysis = ctx.imageAnalysis ? ctx.imageAnalysis.result : null;
  const flags = ruleFlags(ctx);
  const issues = knownIssueSection(ctx);
  const history = { count: ctx.history.count, last: ctx.history.last.slice(0, HISTORY_MAX) };
  const notes = ctx.conversationNotes ? escapeAngles(ctx.conversationNotes.slice(-NOTES_MAX)) : undefined;

  const texts: string[] = [
    `case_type: ${ctx.caseType}`,
    `reason_category: ${ctx.reasonCategory}`,
    `customer_description: ${description}`,
    imageAnalysis ? `image_analysis: ${JSON.stringify(imageAnalysis)}` : 'image_analysis: none',
    `rule_flags: ${JSON.stringify(flags)}`,
    issues.length > 0 ? `known_issue: ${JSON.stringify(issues)}` : 'known_issue: none',
    `customer_history: ${JSON.stringify(history)}`,
  ];
  if (notes) texts.push(`conversation_notes: ${notes}`);

  const parts: DecisionStatePart[] = texts.map((text) => ({ type: 'text', text }));
  if (ctx.jpeg) parts.push({ type: 'file', mediaType: 'image/jpeg', data: ctx.jpeg });

  const stateForStorage = {
    case_type: ctx.caseType,
    reason_category: ctx.reasonCategory,
    customer_description: description,
    image_analysis: imageAnalysis,
    rule_flags: flags,
    known_issue: issues.length > 0 ? issues : 'none',
    customer_history: history,
    ...(notes ? { conversation_notes: notes } : {}),
    photo: ctx.jpeg ? { mediaType: 'image/jpeg', bytes: ctx.jpeg.byteLength, sha256: sha256(ctx.jpeg) } : null,
  };
  return { parts, stateForStorage };
}
