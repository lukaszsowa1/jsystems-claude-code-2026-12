# Brief T05 — `domain/types` and `domain/dates`

Plan row T05 ([plan](../plans/hsd-copilot-implementation-plan.md)). You are a worker: edit only the files below, no state-changing git, return a hand-off report. **This is the shared contract for every later task — follow the shapes exactly; if a shape looks wrong, report it instead of changing it.** No other worker runs concurrently.

## Read first
`app/AGENTS.md`; `docs/ADR/000-main-architecture.md` §4 (domain imports nothing but Zod); `docs/ADR/001-decision-pipeline.md` §3.3, §3.4, §3.6, §3.7, §4; `docs/ADR/005-delivery-and-verification.md` §3 (rule status mapping); `docs/PRD.md` AC-01…AC-06, AC-11…AC-14, AC-25. Zod 4 docs via Context7 if needed.

## Editable files
`app/src/domain/types/*.ts` (split by topic, plus `index.ts` barrel), `app/src/domain/dates/index.ts`, `app/tests/unit/domain/types/*.test.ts`, `app/tests/unit/domain/dates/*.test.ts`.

## TDD
Write the tests first, run `npm test -- tests/unit/domain` and paste the failing output (Red), then implement until green. Tests must not touch the network or DB (the runner's preflight still runs; that is expected).

## `domain/dates` (pure, date-only UTC, ISO `YYYY-MM-DD` strings, no `Date.now()`)
- `isIsoDate(s): boolean` — strict `YYYY-MM-DD` and a real calendar date (2025-02-29 false).
- `daysBetween(fromIso, toIso): number` — calendar days, `toIso − fromIso` (2026-06-17 → 2026-07-01 = 14; same day = 0; negative allowed).
- `addCalendarMonths(iso, months): string` — month-end clamp: 2024-02-29 + 24 = 2026-02-28; 2024-08-31 + 24 = 2026-08-31; 2024-01-31 + 1 = 2024-02-29.
- `compareIso(a, b): -1 | 0 | 1`.
- Tests also cover DST-irrelevance (e.g. 2026-03-28 → 2026-03-30 = 2) and the warranty boundary helper use: `compareIso('2026-07-01', addCalendarMonths('2024-07-01', 24)) <= 0` and the 2024-06-30 case > 0.

## `domain/types` — Zod schemas + inferred types (export both `XSchema` and `type X`)

```ts
CASE_TYPES = ['complaint', 'return'] as const
COMPLAINT_REASONS = ['battery issue','connectivity issues','damaged in transport','manufacturing defect','performance issues','screen defect'] as const
RETURN_REASONS = ['changed mind','does not meet expectations','wrong item delivered'] as const
REASON_CATEGORIES = [...COMPLAINT_REASONS, ...RETURN_REASONS]
EQUIPMENT_CATEGORIES = ['laptop','smartphone','tablet','monitor','headphones','smartwatch','router'] as const
DECISIONS = ['accept','reject','partial_refund'] as const
OUTCOMES = ['refund','repair','replacement','battery_or_device_replacement','unit_replacement','paid_repair_offer','firmware_update','none'] as const
ROUTINGS = ['ready','customer_info','human'] as const   // strictness order: ready < customer_info < human
ORDER_STATES = ['verified_completed','verified_not_completed','not_found','not_provided'] as const
STEP_NAMES = ['image_analysis','jev','agent'] as const
STEP_STATUSES = ['pending','running','done','failed','skipped'] as const
RULE_IDS = ['ORDER','DAYS_SINCE_PURCHASE','RETURN_WINDOW','WARRANTY','PRODUCT_CARD','KNOWN_ISSUES','TRANSPORT_WINDOW'] as const
RULE_STATUSES = ['pass','fail','not_applicable','not_verified'] as const
POLICY_RULE_IDS = ['R1','R2','R3','R4','R5','R6','C1','C2','C3','C4','C5','C6'] as const
KNOWN_ISSUE_CLASSIFICATIONS = ['qualifying','not_qualifying','user_damage','informational'] as const
REMEDIES = ['battery_or_device_replacement','unit_replacement','firmware_update','within_norm','paid_repair_offer','none'] as const
JEV_KEYS = ['known_issue_match','user_caused_damage','recommended_decision','next_step'] as const
NEXT_STEPS = ['decide_automatically','send_to_human','ask_customer'] as const
```
Helpers: `reasonsForType(type)`, `isReasonCompatible(type, reason)`, `stricterRouting(a, b)`, `ROUTING_RANK`.

**Case input (form)** — `buildCaseInputSchema(businessDate: string)` returns a Zod schema for:
`{ type, reasonCategory, orderNumber?: string (trimmed; empty string → undefined; when present must be digits only, 1–9 chars → issue code 'ORDER_NUMBER_INVALID'), productId?: number (positive int), category, model: string (trimmed, 1–200, code 'MODEL_REQUIRED'), purchaseDate: ISO (code 'PURCHASE_DATE_REQUIRED'; > businessDate → 'PURCHASE_DATE_IN_FUTURE'), description: string (trimmed, ≤ 2000 → 'DESCRIPTION_TOO_LONG'; complaint and < 10 chars → 'DESCRIPTION_REQUIRED') }`, reason incompatible with type → 'REASON_INCOMPATIBLE', missing reason → 'REASON_REQUIRED', missing category → 'CATEGORY_REQUIRED', missing type → 'TYPE_REQUIRED'.
Issues carry the **code** as the Zod issue `message` and the field `path`. Polish texts are mapped later by `lib/messages-pl` (T11); the domain has no UI text. Export `CaseInput` type and `CASE_INPUT_ERROR_CODES`.

**Facts and rules**
```ts
OrderWarning = { field: 'category'|'model'|'purchaseDate', formValue: string, orderValue: string }
HistoryEntry = { date: string, productName: string, type: 'complaint'|'return', reasonCategory: string, decision: string, source: 'historical'|'app' }
CaseFacts = { orderState, orderNumberInput: string|null, orderId: number|null, orderStatus: string|null, orderDate: string|null,
  customerId: number|null, customerName: string|null, productId: number|null, productName: string|null, productCategory: string|null,
  effectivePurchaseDate: string, orderWarnings: OrderWarning[], history: { count: number, last: HistoryEntry[] } }
RuleItem = { ruleId: RuleId, status: RuleStatus, code: string /* machine value e.g. 'open','closed','active','expired','within','verified_completed' */, value: string|number|null, labelPl: string }
KnownIssueResult = { issueId: string, productId: number, cardFile: string, classification, remedy, dateCondition: { kind: 'purchasedOnOrAfter'|'purchasedOnOrBefore', date: string } | null, dateConditionMet: boolean | 'not_applicable', cardQuote: string }
RuleResults = { businessDate, effectivePurchaseDate, items: RuleItem[], knownIssues: KnownIssueResult[],
  derived: { orderState, orderStatus: string|null, daysSincePurchase: number, returnWindow: 'open'|'closed'|'not_applicable',
    warranty: 'active'|'expired', transportWindow: 'within'|'outside'|'not_applicable', productCard: 'present'|'absent'|'product_unknown' } }
```
(`labelPl` is produced by the rules module itself — it is case data, not UI chrome; e.g. "14 dni — w terminie zwrotu".)

**Image analysis** — `ImageAnalysisComplaintSchema` and `ImageAnalysisReturnSchema` exactly as ADR-001 §3.3 field lists (enums as listed; `observations` max 600; `assessmentConfidence` low/medium/high), plus a discriminated union `ImageAnalysis = { kind: 'complaint', result } | { kind: 'return', result }`.

**Jev**
```ts
Thresholds = Record<JevKey, number>   // each 0..1
JevJudgment = { key: JevKey, asked: boolean, value: boolean | string | null, probability: number | null,
  distribution: Record<string, number> | null, confidence: number | null, threshold: number, belowThreshold: boolean }
JevRunResult = { version: number, modelRequested: string, modelSnapshot: string, requestId: string, costUsd: number | null, judgments: JevJudgment[] /* always 4, in JEV_KEYS order */ }
```

**Policy and proposals**
```ts
RoutingReason = { code: string, text: string }        // text is Polish case data
PolicyInput = { caseType, reasonCategory, rules: RuleResults, jev: JevJudgment[] | null, imageAnalysis: ImageAnalysis | null,
  steps: Record<StepName, StepStatus>, thresholds: Thresholds }
PolicyOutcome = { decision: Decision | null, outcome: Outcome | null, hard: boolean, appliedRuleIds: PolicyRuleId[], knownIssueId: string | null,
  routing: Routing, routingReasons: RoutingReason[], usedJudgments: JevKey[], belowThreshold: JevKey[] }
AgentProposalArgs = { decision: Decision, outcome: Outcome, citedRuleIds: string[] (min 1), knownIssueId?: string,
  routingRequest: Routing, conflict?: string, customerInfoNeeded?: string[] }
ProposalRecord = { version: number, decision: Decision | null, outcome: Outcome | null, citedRuleIds: PolicyRuleId[], knownIssueId: string | null,
  routing: Routing, routingReasons: RoutingReason[], conflict: string | null, customerInfoNeeded: string[] | null,
  source: 'agent' | 'policy_fallback', messageId: string | null, isRevision: boolean }
FinalDecisionInput = { action: 'confirm' } | { action: 'override', decision: Decision, reason: string (trimmed min 10 → 'OVERRIDE_REASON_TOO_SHORT') }
```

## Tests (minimum)
Dates cases above; `buildCaseInputSchema('2026-07-01')`: complaint with 9 spaces + 1 char → DESCRIPTION_REQUIRED; return without description valid; purchase 2026-07-02 → PURCHASE_DATE_IN_FUTURE, 2026-07-01 valid; 'battery issue' with type return → REASON_INCOMPATIBLE; orderNumber '' → undefined, 'abc' → ORDER_NUMBER_INVALID; description 2001 chars → DESCRIPTION_TOO_LONG; `stricterRouting('ready','human') === 'human'`; schema round-trips of one sample for each structure; override reason 9 chars rejected.

## Verify and hand off
`npm test -- tests/unit/domain` (paste Red then Green summaries), `npm run lint`, `npm run typecheck`. Coverage of `src/domain` will be checked at the gate. Report files, commands + exit codes, deviations. Do not commit.
