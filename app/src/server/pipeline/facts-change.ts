// PATCH /facts (ADR-001 sections 3.4 and 3.8): re-resolve facts, store rule evaluation v(N+1), recompute policy,
// append a system event. Open cases only.
import { randomUUID } from 'node:crypto';
import { evaluateRules } from '@/domain/rules';
import { buildCaseInputSchema, CASE_INPUT_ERROR_CODES, type OrderWarning, type ReasonCategory, type RuleResults } from '@/domain/types';
import { caseInputErrorMessage } from '@/lib/messages-pl';
import {
  appendMessages,
  getLatestRuleEvaluation,
  insertRuleEvaluation,
  updateFacts,
  withTransaction,
  type PolicyOutcomeRecord,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { resolveFacts } from '@/server/facts';
import { ApiError } from '@/server/http/errors';
import { refreshPolicy } from './policy-refresh';
import { assertStillOpen, loadCase } from './steps';

export interface FactsPatch {
  purchaseDate?: string;
  orderNumber?: string | null;
  productId?: number;
}

export interface FactsChangeResult {
  ruleResults: RuleResults;
  orderWarnings: OrderWarning[];
  policyOutcome: PolicyOutcomeRecord;
}

export interface FactsDiff {
  purchaseDate?: [string, string];
  orderNumber?: [string | null, string | null];
  product?: [string | null, string | null];
}

/** Polish system-event text. */
export function describeFactsChange(diff: FactsDiff, ruleSummaries: string[]): string {
  const changes: string[] = [];
  if (diff.purchaseDate) changes.push(`data zakupu ${diff.purchaseDate[0]} → ${diff.purchaseDate[1]}`);
  if (diff.orderNumber) changes.push(`numer zamówienia ${diff.orderNumber[0] ?? 'brak'} → ${diff.orderNumber[1] ?? 'brak'}`);
  if (diff.product) changes.push(`produkt ${diff.product[0] ?? 'brak'} → ${diff.product[1] ?? 'brak'}`);
  return `Zmieniono dane sprawy: ${changes.join(', ')}; nowe wyniki reguł: ${ruleSummaries.join('; ')}`;
}

const KNOWN_CODES: readonly string[] = CASE_INPUT_ERROR_CODES;

export function applyFactsChange(db: Db, caseId: number, patch: FactsPatch): FactsChangeResult {
  const record = loadCase(db, caseId);
  if (record.status !== 'open') throw new ApiError(409, 'CASE_CLOSED', 'Zgłoszenie jest zamknięte');
  const previous = getLatestRuleEvaluation(db, caseId)!;

  const orderNumber = patch.orderNumber === undefined ? record.orderNumberInput : patch.orderNumber?.trim() || null;
  const orderChanged = patch.orderNumber !== undefined && orderNumber !== record.orderNumberInput;
  const parsed = buildCaseInputSchema(record.businessDate).safeParse({
    type: record.type,
    reasonCategory: record.reasonCategory,
    orderNumber: orderNumber ?? undefined,
    productId: patch.productId ?? (orderChanged ? undefined : (previous.facts.productId ?? undefined)),
    category: record.formCategory,
    model: record.formModel,
    purchaseDate: patch.purchaseDate ?? record.formPurchaseDate,
    description: record.description,
  });
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? 'form');
      if (fields[field]) continue;
      fields[field] = KNOWN_CODES.includes(issue.message)
        ? caseInputErrorMessage(issue.message as (typeof CASE_INPUT_ERROR_CODES)[number], record.businessDate)
        : 'Nieprawidłowa wartość';
    }
    throw new ApiError(400, 'VALIDATION_FAILED', 'Dane zawierają błędy', fields);
  }

  const { facts, productKnown } = resolveFacts(db, parsed.data);
  const ruleResults = evaluateRules(
    {
      orderState: facts.orderState,
      orderStatus: facts.orderStatus,
      productId: facts.productId,
      effectivePurchaseDate: facts.effectivePurchaseDate,
      caseType: record.type,
      reasonCategory: record.reasonCategory as ReasonCategory,
      productKnown,
    },
    record.businessDate,
  );

  const diff: FactsDiff = {};
  if (parsed.data.purchaseDate !== record.formPurchaseDate) diff.purchaseDate = [record.formPurchaseDate, parsed.data.purchaseDate];
  if (facts.orderNumberInput !== record.orderNumberInput) diff.orderNumber = [record.orderNumberInput, facts.orderNumberInput];
  if (facts.productId !== previous.facts.productId) diff.product = [previous.facts.productName, facts.productName];

  return withTransaction(db, () => {
    assertStillOpen(db, caseId);
    updateFacts(db, caseId, {
      orderState: facts.orderState,
      orderNumberInput: facts.orderNumberInput,
      orderId: facts.orderId,
      productId: facts.productId,
      customerId: facts.customerId,
      formPurchaseDate: parsed.data.purchaseDate,
      effectivePurchaseDate: facts.effectivePurchaseDate,
    });
    insertRuleEvaluation(db, caseId, { facts, results: ruleResults, trigger: 'facts_changed' });
    const policyOutcome = refreshPolicy(db, caseId);
    const summaries = ruleResults.items.map((i) => i.labelPl);
    const text = describeFactsChange(diff, summaries);
    appendMessages(db, caseId, [{ id: randomUUID(), role: 'system_event', parts: [{ type: 'text', text }] }]);
    return { ruleResults, orderWarnings: facts.orderWarnings, policyOutcome };
  });
}
