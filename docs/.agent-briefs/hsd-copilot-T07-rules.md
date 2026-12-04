# Brief T07 — Rules engine (`domain/rules`)

Plan row T07. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent workers:** T09 (`content/policies`, `tests/unit/content`) and T10 (`src/server/db`, `scripts/db-*`, `tests/integration/db`). Do not touch their files, `domain/types` or `package.json` (if a type must change, stop and report).

## Read first
`app/AGENTS.md`; PRD AC-11…AC-19, §11.2, §12 (return window from purchase date; batch by purchase date); ADR-001 §3.4 (rules table), §4; ADR-005 §3 (status mapping — binding); `app/src/domain/types`, `app/src/domain/dates`, `app/src/domain/known-issues` (T05, T06 outputs).

## Editable files
`app/src/domain/rules/index.ts` (+ split files), `app/tests/unit/domain/rules/*.test.ts`.

## Contract
```ts
export type RuleFacts = Pick<CaseFacts, 'orderState' | 'orderStatus' | 'productId' | 'effectivePurchaseDate'> & { caseType: CaseType; reasonCategory: ReasonCategory; productKnown: boolean };
export function evaluateRules(facts: RuleFacts, businessDate: string): RuleResults;
```
`productKnown` = a product was resolved (from the order or by name). Computation (pure; no `Date.now()`; all arithmetic with `@/domain/dates`):
- `ORDER`: code = orderState; status per ADR-005 §3; `value` = order status for verified states, else null; label e.g. `Zamówienie zweryfikowane — zrealizowane`, `Zamówienie zweryfikowane — niezrealizowane (status: cancelled)`, `Nie znaleziono zamówienia`, `Nie podano numeru zamówienia`.
- `DAYS_SINCE_PURCHASE`: `daysBetween(effectivePurchaseDate, businessDate)`; status pass; label `14 dni od zakupu`.
- `RETURN_WINDOW`: return → days ≤ 14 open/pass else closed/fail, labels `14 dni — w terminie zwrotu` / `15 dni — po terminie zwrotu`; complaint → not_applicable.
- `WARRANTY`: active when `businessDate <= addCalendarMonths(purchase, 24)`; computed for both types; label `Gwarancja aktywna (do 2026-07-01)` / `Gwarancja wygasła (2026-06-30)`.
- `TRANSPORT_WINDOW`: only for reason `damaged in transport`: days ≤ 14 within/pass else outside/fail; otherwise not_applicable.
- `PRODUCT_CARD`: no product → `product_unknown`; card present (`cardForProduct`) → `present` with value = cardFile; else `absent` with the PRD AC-18 text `brak karty produktu — brak danych o znanych problemach`.
- `KNOWN_ISSUES` item: pass with value = number of issues, or not_applicable when no card/no issues; `knownIssues[]` = each registry issue of the product with `dateConditionMet` from `evaluateDateCondition`.
- `derived` filled consistently with the items.
Item order: ORDER, DAYS_SINCE_PURCHASE, RETURN_WINDOW, WARRANTY, TRANSPORT_WINDOW, PRODUCT_CARD, KNOWN_ISSUES.

## Tests (TDD: Red first) — business date 2026-07-01 unless stated
- 2026-06-17 → 14 days, return window open; 2026-06-16 → 15, closed (AC-12, AC-13).
- Warranty 2024-07-01 → active; 2024-06-30 → expired (AC-14); 2024-02-29 purchase at business date 2026-02-28 → active, at 2026-03-01 → expired.
- Order states: each of the four → status mapping and label; cancelled keeps `value: 'cancelled'`.
- Known issues: X15 (product id from the registry) bought 2025-09-30 → dateConditionMet false, 2025-10-01 → true; SonicWave 2024-10-31 true / 2024-11-01 false; X15 Creator → informational issue, no qualifying issue; P9 Lite → card present, no issues; a product without card → absent label exact; productKnown false → product_unknown.
- Transport: damaged in transport at 14 / 15 days → within / outside; other reasons → not_applicable.
- Complaint → RETURN_WINDOW not_applicable.
- Business date injected: same facts with business date 2026-07-02 shift day counts (no hidden clock).

## Verify and hand off
`npm test -- tests/unit/domain/rules`, `npm run lint`, `npm run typecheck` (Red then Green). Report files, commands with exit codes, deviations. Do not commit.
