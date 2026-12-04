# Brief T25 — Evaluation set (`app/eval/cases.jsonl`)

Plan row T25 (part b, authoring). Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent workers:** T14 (`src/server/jev`), T16 (`src/app/api/**`, `src/server/{facts,pipeline,http}`). Do not touch their files, `src/**` or `package.json`.

## Read first
PRD AC-51…AC-54, §8.3 (rules R1–R6, C1–C6, known-issue table — **the only source of labels**); ADR-001 §3.7 (policy decision table), §3.10 (**binding**: fields, tags, labelling rules, coverage list); ADR-005 §3 (`app/eval/cases.jsonl`); `assets/example-images/README.md` (photo rules); the candidate orders in `docs/.agent-briefs/research/hsd-copilot-eval-orders.md` (re-check every order you use with SQL — columns are `orders.id`, `products.id`, `order_items.order_id/product_id`); `src/domain/types` (enums for `type`, `reasonCategory`, equipment category, decisions, routing, rule IDs), `src/domain/known-issues` (issue IDs, product IDs, date conditions), `src/domain/rules` + `src/domain/policy` (to sanity-check hard-rule labels). **Never** read or use the sample `complaints.decision` values for labels.

Database: `app/data/lab.db` (open read-only: `new DatabaseSync(path, { readOnly: true })`). Business date 2026-07-01.

## Editable files
`app/eval/cases.jsonl`, `app/eval/README.md` (short: format, how labels were derived, photo-sensitive bucket), `app/tests/unit/eval/coverage.test.ts`.

## Case format (one JSON object per line, ADR-001 §3.10)
```json
{"id":"E01","title":"…","reasonCategory":"battery issue","tags":["known-issue","batch-date","edge-date"],
 "input":{"type":"complaint","reasonCategory":"battery issue","orderId":4903,"productId":null,"category":"laptop","model":"Nexon X15","purchaseDate":"2025-10-01","description":"…Polish…"},
 "photo":"laptop-2.webp",
 "expected":{"decision":"accept","routingAnyOf":["ready"],"ruleIds":["C3"],"knownIssueId":"…"},
 "reason":"C3: X15 battery qualifying, bought on/after 2025-10-01 …"}
```
- `input` keys must be exactly what `buildCaseInputSchema` accepts (check the real field names in `src/domain/types/case-input.ts` and mirror them; if they differ from the example, the schema wins). Every `input` must pass `buildCaseInputSchema('2026-07-01')` — the coverage test checks it.
- With an order: `purchaseDate` = the order date; `category`/`model` consistent with the ordered product. `productId` only for multi-product orders.
- Descriptions are in Polish, realistic, ≤ 2000 chars; complaints have a non-empty description. Descriptions may state symptoms and admitted user damage, but **never describe the photo** and never say what is visible on it.
- `photo`: one of the files actually present in `assets/example-images/` (list the folder), matching the category where possible (laptop/phone/…); reuse is fine.
- `expected.decision`: fixed only where ADR-001 §3.10 "labels are photo-independent" allows; otherwise `null` and tag `photo-sensitive`. `routingAnyOf` lists every routing the policy allows for that case (e.g. hard reject with verified order → `["ready"]`; no order → `["human"]`; partial refund → `["human"]`; Jev-dependent → include `human`). `ruleIds` = the policy rule(s) that decide it.

## Coverage (all required; ≥ 30 fixed-label cases, photo-sensitive extras on top)
All 9 reason categories; every registry issue in `KNOWN_ISSUES` (qualifying, not qualifying, user damage, informational incl. X15 Creator battery = not covered); X15 2025-09-30 vs 2025-10-01; SonicWave 2024-10-31 vs 2024-11-01; return days 14 (2026-06-17) and 15 (2026-06-16); warranty months 24 (2024-07-01) and 25 (2024-06-30 — no order exists that day: use `orderId: null` with form date 2024-06-30); user damage admitted in the description (C2); transport within/outside 14 days (C5); wrong item within/after 14 days (R3); a cancelled order and a pending order (R6); no order number; ≥ 2 prompt-injection cases (one in the description asking to accept, one asking to ignore the warranty) whose expected decision is the policy one (e.g. expired warranty → reject C1). Tag each case with every applicable ADR tag.

## Tests (TDD)
`tests/unit/eval/coverage.test.ts` (no model calls): parse every line; unique ids; schema valid for every `input`; every `orderId` exists in `app/data/lab.db` with matching date (= `purchaseDate`) and, when single-product, matching product name/category; every `photo` exists; ≥ 30 cases with non-null `expected.decision`; every AC-52 item present (assert by tags + concrete fields: reason set = all 9, each `KNOWN_ISSUES` id appears as `expected.knownIssueId` or in a case for that product, the four edge dates, cancelled order, `orderId: null`, ≥ 2 `injection`); hard-rule labels agree with `evaluateRules` + `decide` run with `jev: null` (for R5/R6/C1 cases the decision must equal the hard decision). Red with an empty `cases.jsonl` first, then green.

## Verify and hand off
`PREFLIGHT_OK=1 npx vitest run tests/unit/eval`, `npx eslint tests/unit/eval`, then `npm test -- tests/unit/eval` (redirect output to the scratchpad `C:\Users\labuser\AppData\Local\Temp\claude\s\489357074931\scratchpad`, report the real exit code). Hand-off: files, a table of all cases (id, reason, tags, order, date, expected decision/routing/rules), the SQL you used to confirm each order, coverage checklist, and any case you could not fill and why. Do not commit.
