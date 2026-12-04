import {
  type CaseFacts,
  type CaseType,
  type Decision,
  type OrderState,
  type PolicyOutcome,
  type ReasonCategory,
  type Routing,
  type RuleResults,
  STEP_NAMES,
} from '@/domain/types';
import { withTransaction } from '../connection';
import { asDbError, nowIso, toJson, type Db, type Row } from './shared';

export interface NewCaseRecord {
  businessDate: string;
  type: CaseType;
  reasonCategory: ReasonCategory;
  orderNumberInput: string | null;
  orderState: OrderState;
  orderId: number | null;
  productId: number | null;
  customerId: number | null;
  formCategory: string;
  formModel: string;
  formPurchaseDate: string;
  effectivePurchaseDate: string;
  description: string;
  image: { jpeg: Uint8Array; originalType: 'jpeg' | 'png' | 'webp'; originalBytes: number; width: number; height: number; bytes: number };
  configSnapshot: unknown;
}
export interface NewRuleEvaluation {
  facts: CaseFacts;
  results: RuleResults;
  trigger: 'created' | 'facts_changed';
}

export interface CaseRecord {
  id: number;
  caseNumber: string;
  createdAt: string;
  updatedAt: string;
  businessDate: string;
  type: CaseType;
  reasonCategory: ReasonCategory;
  orderNumberInput: string | null;
  orderState: OrderState;
  orderId: number | null;
  productId: number | null;
  customerId: number | null;
  formCategory: string;
  formModel: string;
  formPurchaseDate: string;
  effectivePurchaseDate: string;
  description: string;
  image: { originalType: 'jpeg' | 'png' | 'webp'; originalBytes: number; width: number; height: number; bytes: number };
  status: 'open' | 'closed';
  configSnapshot: unknown;
}

const caseNumber = (id: number) => `HSD-${String(id).padStart(6, '0')}`;

/** Case, 3 pending steps, rule evaluation v1 and policy outcome v1 in one transaction. */
export function createCase(
  db: Db,
  record: NewCaseRecord,
  ruleEvaluation: NewRuleEvaluation,
  policyOutcome: PolicyOutcome,
): { id: number; caseNumber: string } {
  try {
    return withTransaction(db, () => {
      const now = nowIso();
      const res = db
        .prepare(
          `INSERT INTO app_cases (created_at, updated_at, business_date, type, reason_category, order_number_input, order_state,
             order_id, product_id, customer_id, form_category, form_model, form_purchase_date, effective_purchase_date, description,
             image_jpeg, image_original_type, image_original_bytes, image_width, image_height, image_bytes, status, config_snapshot)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
        )
        .run(
          now, now, record.businessDate, record.type, record.reasonCategory, record.orderNumberInput, record.orderState,
          record.orderId, record.productId, record.customerId, record.formCategory, record.formModel, record.formPurchaseDate,
          record.effectivePurchaseDate, record.description, record.image.jpeg, record.image.originalType,
          record.image.originalBytes, record.image.width, record.image.height, record.image.bytes, toJson(record.configSnapshot),
        );
      const id = Number(res.lastInsertRowid);
      const number = caseNumber(id);
      db.prepare('UPDATE app_cases SET case_number = ? WHERE id = ?').run(number, id);
      const step = db.prepare("INSERT INTO app_case_steps (case_id, step, status, attempts, updated_at) VALUES (?, ?, 'pending', 0, ?)");
      for (const name of STEP_NAMES) step.run(id, name, now);
      const re = db
        .prepare('INSERT INTO app_rule_evaluations (case_id, version, facts, results, trigger, created_at) VALUES (?, 1, ?, ?, ?, ?)')
        .run(id, toJson(ruleEvaluation.facts), toJson(ruleEvaluation.results), ruleEvaluation.trigger, now);
      db.prepare('INSERT INTO app_policy_outcomes (case_id, version, rule_evaluation_id, jev_run_id, outcome, created_at) VALUES (?, 1, ?, NULL, ?, ?)').run(
        id,
        Number(re.lastInsertRowid),
        toJson(policyOutcome),
        now,
      );
      return { id, caseNumber: number };
    });
  } catch (e) {
    throw asDbError(e);
  }
}

function toCase(r: Row): CaseRecord {
  return {
    id: r.id as number,
    caseNumber: r.case_number as string,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    businessDate: r.business_date as string,
    type: r.type as CaseType,
    reasonCategory: r.reason_category as ReasonCategory,
    orderNumberInput: r.order_number_input as string | null,
    orderState: r.order_state as OrderState,
    orderId: r.order_id as number | null,
    productId: r.product_id as number | null,
    customerId: r.customer_id as number | null,
    formCategory: r.form_category as string,
    formModel: r.form_model as string,
    formPurchaseDate: r.form_purchase_date as string,
    effectivePurchaseDate: r.effective_purchase_date as string,
    description: r.description as string,
    image: {
      originalType: r.image_original_type as 'jpeg' | 'png' | 'webp',
      originalBytes: r.image_original_bytes as number,
      width: r.image_width as number,
      height: r.image_height as number,
      bytes: r.image_bytes as number,
    },
    status: r.status as 'open' | 'closed',
    configSnapshot: JSON.parse(r.config_snapshot as string),
  };
}

const CASE_COLUMNS = `id, case_number, created_at, updated_at, business_date, type, reason_category, order_number_input, order_state,
  order_id, product_id, customer_id, form_category, form_model, form_purchase_date, effective_purchase_date, description,
  image_original_type, image_original_bytes, image_width, image_height, image_bytes, status, config_snapshot`;

export function getCase(db: Db, id: number): CaseRecord | null {
  const r = db.prepare(`SELECT ${CASE_COLUMNS} FROM app_cases WHERE id = ?`).get(id) as Row | undefined;
  return r ? toCase(r) : null;
}

export function getCaseImage(db: Db, id: number): { jpeg: Uint8Array; bytes: number } | null {
  const r = db.prepare('SELECT image_jpeg, image_bytes FROM app_cases WHERE id = ?').get(id) as Row | undefined;
  return r ? { jpeg: r.image_jpeg as Uint8Array, bytes: r.image_bytes as number } : null;
}

export interface CaseListRow {
  id: number;
  caseNumber: string;
  createdAt: string;
  type: CaseType;
  productName: string;
  status: 'open' | 'closed';
  proposal: { version: number; decision: Decision | null; routing: Routing } | null;
  finalDecision: { decision: Decision; source: 'ai' | 'human' } | null;
}

export const CASES_PAGE_SIZE = 50;

export function listCases(db: Db, filter: { status?: 'open' | 'closed'; page?: number } = {}): { rows: CaseListRow[]; total: number } {
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const status = filter.status ?? null;
  const total = (db.prepare('SELECT COUNT(*) AS n FROM app_cases WHERE (?1 IS NULL OR status = ?1)').get(status) as { n: number }).n;
  const rows = db
    .prepare(
      `SELECT c.id, c.case_number, c.created_at, c.type, c.status, COALESCE(p.name, c.form_model) AS product_name,
              cp.version AS p_version, cp.decision AS p_decision, cp.routing AS p_routing,
              d.decision AS f_decision, d.decision_source AS f_source
       FROM app_cases c
         LEFT JOIN products p ON p.id = c.product_id
         LEFT JOIN app_v_current_proposal cp ON cp.case_id = c.id
         LEFT JOIN app_final_decisions d ON d.case_id = c.id
       WHERE (?1 IS NULL OR c.status = ?1)
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT ?2 OFFSET ?3`,
    )
    .all(status, CASES_PAGE_SIZE, (page - 1) * CASES_PAGE_SIZE) as Row[];
  return {
    total,
    rows: rows.map((r) => ({
      id: r.id as number,
      caseNumber: r.case_number as string,
      createdAt: r.created_at as string,
      type: r.type as CaseType,
      productName: r.product_name as string,
      status: r.status as 'open' | 'closed',
      proposal:
        r.p_version === null
          ? null
          : { version: r.p_version as number, decision: r.p_decision as Decision | null, routing: r.p_routing as Routing },
      finalDecision: r.f_decision === null ? null : { decision: r.f_decision as Decision, source: r.f_source as 'ai' | 'human' },
    })),
  };
}

// Fixed whitelist: property name -> column name. Column names never come from input.
const FACT_COLUMNS = {
  orderState: 'order_state',
  orderNumberInput: 'order_number_input',
  orderId: 'order_id',
  productId: 'product_id',
  customerId: 'customer_id',
  formCategory: 'form_category',
  formModel: 'form_model',
  formPurchaseDate: 'form_purchase_date',
  effectivePurchaseDate: 'effective_purchase_date',
  reasonCategory: 'reason_category',
} as const;
export type FactsPatch = Partial<Pick<CaseRecord, keyof typeof FACT_COLUMNS>>;

export function updateFacts(db: Db, id: number, patch: FactsPatch): void {
  const keys = (Object.keys(FACT_COLUMNS) as (keyof typeof FACT_COLUMNS)[]).filter((k) => patch[k] !== undefined);
  const sets = keys.map((k) => `${FACT_COLUMNS[k]} = ?`);
  const values = keys.map((k) => patch[k] as string | number | null);
  try {
    db.prepare(`UPDATE app_cases SET ${[...sets, 'updated_at = ?'].join(', ')} WHERE id = ?`).run(...values, nowIso(), id);
  } catch (e) {
    throw asDbError(e);
  }
}

