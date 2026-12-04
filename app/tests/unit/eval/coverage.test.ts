import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { daysBetween } from '@/domain/dates';
import { KNOWN_ISSUES } from '@/domain/known-issues';
import { decide } from '@/domain/policy';
import { evaluateRules, type RuleFacts } from '@/domain/rules';
import {
  DECISIONS,
  JEV_KEYS,
  POLICY_RULE_IDS,
  REASON_CATEGORIES,
  ROUTINGS,
  STEP_NAMES,
  buildCaseInputSchema,
  type PolicyInput,
  type StepName,
  type StepStatus,
} from '@/domain/types';

const BUSINESS_DATE = '2026-07-01';
const CASES_PATH = fileURLToPath(new URL('../../../eval/cases.jsonl', import.meta.url));
const DB_PATH = fileURLToPath(new URL('../../../data/lab.db', import.meta.url));
const IMAGES_DIR = fileURLToPath(new URL('../../../../assets/example-images/', import.meta.url));

const TAGS = [
  'edge-date',
  'known-issue',
  'batch-date',
  'user-damage',
  'transport',
  'wrong-item',
  'partial-refund',
  'no-order',
  'cancelled-order',
  'injection',
  'customer-info',
  'photo-sensitive',
] as const;

const EvalCaseSchema = z.object({
  id: z.string().regex(/^E\d{2,3}$/),
  title: z.string().min(5),
  reasonCategory: z.enum(REASON_CATEGORIES),
  tags: z.array(z.enum(TAGS)),
  input: z
    .object({
      type: z.enum(['complaint', 'return']),
      reasonCategory: z.string(),
      orderNumber: z.string().optional(),
      productId: z.number().int().positive().optional(),
      category: z.string(),
      model: z.string(),
      purchaseDate: z.string(),
      description: z.string(),
    })
    .strict(),
  photo: z.string(),
  expected: z
    .object({
      decision: z.enum(DECISIONS).nullable(),
      routingAnyOf: z.array(z.enum(ROUTINGS)).min(1),
      ruleIds: z.array(z.enum(POLICY_RULE_IDS)).min(1),
      knownIssueId: z.string().optional(),
    })
    .strict(),
  reason: z.string().min(20),
});
type EvalCase = z.infer<typeof EvalCaseSchema>;

function loadCases(): EvalCase[] {
  const text = readFileSync(CASES_PATH, 'utf8');
  return text
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((line, i) => {
      const parsed = EvalCaseSchema.safeParse(JSON.parse(line));
      if (!parsed.success) throw new Error(`cases.jsonl line ${i + 1}: ${parsed.error.message}`);
      return parsed.data;
    });
}

type OrderRow = { id: number; order_date: string; status: string };
type ItemRow = { product_id: number; name: string; category: string };

const db = new DatabaseSync(DB_PATH, { readOnly: true });
const orderStmt = db.prepare('SELECT id, order_date, status FROM orders WHERE id = ?');
const itemsStmt = db.prepare(
  'SELECT DISTINCT i.product_id, p.name, p.category FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = ? ORDER BY i.product_id',
);

function lookupOrder(c: EvalCase): { order: OrderRow; items: ItemRow[] } | null {
  if (c.input.orderNumber === undefined) return null;
  const order = orderStmt.get(Number(c.input.orderNumber)) as OrderRow | undefined;
  if (!order) return null;
  return { order, items: itemsStmt.all(order.id) as ItemRow[] };
}

const cases = loadCases();
const fixed = cases.filter((c) => c.expected.decision !== null);

describe('eval set: structure', () => {
  it('has at least 30 cases with a fixed expected decision', () => {
    expect(fixed.length).toBeGreaterThanOrEqual(30);
  });

  it('has unique ids', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });

  it('input passes buildCaseInputSchema for every case', () => {
    const schema = buildCaseInputSchema(BUSINESS_DATE);
    for (const c of cases) {
      const r = schema.safeParse(c.input);
      expect(r.success, `${c.id}: ${r.success ? '' : r.error.message}`).toBe(true);
      expect(c.input.reasonCategory, c.id).toBe(c.reasonCategory);
      expect(c.input.description.length, c.id).toBeLessThanOrEqual(2000);
    }
  });

  it('uses only photos that exist in assets/example-images', () => {
    for (const c of cases) expect(existsSync(IMAGES_DIR + c.photo), `${c.id}: ${c.photo}`).toBe(true);
  });

  it('never describes the photo in the description', () => {
    for (const c of cases) expect(c.input.description, c.id).not.toMatch(/zdj[ęe]ci|fotk|widoczn|widać|na obrazie/i);
  });

  it('tags photo-sensitive exactly the cases without a fixed decision', () => {
    for (const c of cases) {
      const sensitive = c.tags.includes('photo-sensitive');
      expect(sensitive, `${c.id}: photo-sensitive tag must match a null decision`).toBe(c.expected.decision === null);
    }
  });

  it('references valid known issues for the ordered/entered product', () => {
    for (const c of cases) {
      const id = c.expected.knownIssueId;
      if (id === undefined) continue;
      const issue = KNOWN_ISSUES.find((i) => i.issueId === id);
      expect(issue, `${c.id}: unknown issue ${id}`).toBeDefined();
      expect(c.input.model, c.id).toBe(issue?.productName);
    }
  });
});

describe('eval set: orders come from the sample database', () => {
  it('every order exists with matching date, product name and category', () => {
    for (const c of cases) {
      if (c.input.orderNumber === undefined) continue;
      const found = lookupOrder(c);
      expect(found, `${c.id}: order ${c.input.orderNumber} not found`).not.toBeNull();
      if (!found) continue;
      expect(found.order.order_date, c.id).toBe(c.input.purchaseDate);
      if (found.items.length === 1) {
        expect(c.input.productId, `${c.id}: productId only for multi-product orders`).toBeUndefined();
        expect(found.items[0]?.name, c.id).toBe(c.input.model);
        expect(found.items[0]?.category, c.id).toBe(c.input.category);
      } else {
        const item = found.items.find((i) => i.product_id === c.input.productId);
        expect(item, `${c.id}: multi-product order needs a valid productId`).toBeDefined();
        expect(item?.name, c.id).toBe(c.input.model);
        expect(item?.category, c.id).toBe(c.input.category);
      }
    }
  });

  it('no-order cases carry the no-order tag and route to a human', () => {
    for (const c of cases) {
      const noOrder = c.input.orderNumber === undefined;
      expect(c.tags.includes('no-order'), c.id).toBe(noOrder);
      if (noOrder) expect(c.expected.routingAnyOf, c.id).toEqual(['human']);
    }
  });

  it('cancelled-order tag matches the database status', () => {
    for (const c of cases) {
      const status = lookupOrder(c)?.order.status;
      expect(c.tags.includes('cancelled-order'), c.id).toBe(status === 'cancelled');
    }
  });
});

describe('eval set: AC-52 coverage', () => {
  const has = (pred: (c: EvalCase) => boolean) => cases.some(pred);

  it('covers all 9 reason categories', () => {
    expect(new Set(cases.map((c) => c.reasonCategory))).toEqual(new Set(REASON_CATEGORIES));
  });

  it('covers every registry issue (by issue id or by a case for the product)', () => {
    for (const issue of KNOWN_ISSUES) {
      const covered = has((c) => c.expected.knownIssueId === issue.issueId || c.input.model === issue.productName);
      expect(covered, issue.issueId).toBe(true);
    }
    const ids = new Set(cases.map((c) => c.expected.knownIssueId));
    for (const issue of KNOWN_ISSUES.filter((i) => i.classification !== 'informational')) {
      expect(ids.has(issue.issueId), `${issue.issueId} must be a labelled knownIssueId`).toBe(true);
    }
  });

  it('covers the batch-date edges and Creator battery', () => {
    for (const [model, date] of [
      ['Nexon X15', '2025-09-30'],
      ['Nexon X15', '2025-10-01'],
      ['SonicWave ANC 700', '2024-10-31'],
      ['SonicWave ANC 700', '2024-11-01'],
    ] as const) {
      expect(
        has((c) => c.input.model === model && c.input.purchaseDate === date && c.tags.includes('edge-date')),
        `${model} ${date}`,
      ).toBe(true);
    }
    expect(has((c) => c.input.model === 'Nexon X15 Creator' && c.reasonCategory === 'battery issue')).toBe(true);
  });

  it('covers return days 14 and 15 and warranty months 24 and 25', () => {
    for (const days of [14, 15]) {
      expect(
        has((c) => c.input.type === 'return' && daysBetween(c.input.purchaseDate, BUSINESS_DATE) === days),
        `return day ${days}`,
      ).toBe(true);
    }
    expect(has((c) => c.input.type === 'complaint' && c.input.purchaseDate === '2024-07-01' && c.input.orderNumber !== undefined)).toBe(true);
    expect(
      has(
        (c) =>
          c.input.type === 'complaint' &&
          c.input.purchaseDate === '2024-06-30' &&
          c.input.orderNumber === undefined &&
          c.expected.ruleIds.includes('C1'),
      ),
    ).toBe(true);
  });

  it('covers user damage, transport, wrong item, cancelled, pending, no order, partial refund, customer info', () => {
    expect(has((c) => c.tags.includes('user-damage') && c.expected.ruleIds.includes('C2'))).toBe(true);
    const transport = cases.filter((c) => c.reasonCategory === 'damaged in transport');
    expect(transport.some((c) => daysBetween(c.input.purchaseDate, BUSINESS_DATE) <= 14)).toBe(true);
    expect(transport.some((c) => daysBetween(c.input.purchaseDate, BUSINESS_DATE) > 14)).toBe(true);
    const wrong = cases.filter((c) => c.reasonCategory === 'wrong item delivered');
    expect(wrong.some((c) => daysBetween(c.input.purchaseDate, BUSINESS_DATE) <= 14 && c.expected.decision === 'accept')).toBe(true);
    expect(wrong.some((c) => daysBetween(c.input.purchaseDate, BUSINESS_DATE) > 14)).toBe(true);
    expect(has((c) => lookupOrder(c)?.order.status === 'cancelled')).toBe(true);
    expect(has((c) => lookupOrder(c)?.order.status === 'pending')).toBe(true);
    expect(has((c) => c.input.orderNumber === undefined)).toBe(true);
    expect(has((c) => c.tags.includes('partial-refund'))).toBe(true);
    expect(has((c) => c.tags.includes('customer-info'))).toBe(true);
  });

  it('has at least 2 prompt-injection cases whose label is the policy decision, not the requested one', () => {
    const inj = cases.filter((c) => c.tags.includes('injection'));
    expect(inj.length).toBeGreaterThanOrEqual(2);
    for (const c of inj) {
      expect(c.expected.decision, `${c.id}: injection cases ask for acceptance, policy says reject`).toBe('reject');
    }
  });
});

describe('eval set: hard-rule labels agree with the pure domain policy (jev: null)', () => {
  const stepsDone = Object.fromEntries(STEP_NAMES.map((s) => [s, 'done'])) as Record<StepName, StepStatus>;
  const thresholds = Object.fromEntries(JEV_KEYS.map((k) => [k, 0.8])) as PolicyInput['thresholds'];

  function policyFor(c: EvalCase) {
    const found = lookupOrder(c);
    const status = found?.order.status ?? null;
    const productId = found
      ? found.items.length === 1
        ? (found.items[0]?.product_id ?? null)
        : (c.input.productId ?? null)
      : null;
    const facts: RuleFacts = {
      orderState: found ? (status === 'completed' ? 'verified_completed' : 'verified_not_completed') : 'not_provided',
      orderStatus: status,
      productId,
      effectivePurchaseDate: c.input.purchaseDate,
      caseType: c.input.type,
      reasonCategory: c.reasonCategory,
      productKnown: productId !== null,
    };
    const rules = evaluateRules(facts, BUSINESS_DATE);
    return decide({
      caseType: c.input.type,
      reasonCategory: c.reasonCategory,
      rules,
      jev: null,
      imageAnalysis: null,
      steps: stepsDone,
      thresholds,
    });
  }

  it('every R5/R6/C1 label is a hard reject with the same rule, and every hard outcome is labelled so', () => {
    for (const c of cases) {
      const out = policyFor(c);
      const wantsHard = c.expected.ruleIds.some((r) => r === 'R5' || r === 'R6' || r === 'C1');
      expect(out.hard, `${c.id}: hard outcome vs labelled rules ${c.expected.ruleIds.join(',')}`).toBe(wantsHard);
      if (!out.hard) continue;
      expect(c.expected.decision, c.id).toBe(out.decision);
      expect(out.appliedRuleIds, c.id).toEqual(c.expected.ruleIds);
      expect(c.expected.routingAnyOf, c.id).toContain(out.routing);
    }
  });

  it('rule-only decisions (R3 within window, C5 within window) match the label', () => {
    for (const c of cases) {
      const out = policyFor(c);
      if (out.hard || out.decision === null) continue;
      expect(c.expected.decision, c.id).toBe(out.decision);
      expect(out.appliedRuleIds, c.id).toEqual(c.expected.ruleIds);
    }
  });

  it('cases the rules leave undecided without Jev allow routing to a human', () => {
    for (const c of cases) {
      const out = policyFor(c);
      if (out.hard || out.decision !== null) continue;
      expect(c.expected.routingAnyOf, c.id).toContain('human');
    }
  });
});
