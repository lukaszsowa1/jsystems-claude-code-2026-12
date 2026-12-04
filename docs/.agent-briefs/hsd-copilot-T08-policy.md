# Brief T08 — Decision policy and proposal reconciler

Plan row T08. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. The orchestrator (Opus) reviews this row line by line. **Concurrent worker:** T10 (`src/server/db`, `scripts/db-*`). Do not touch `domain/types` (report needed changes), `domain/rules` or `package.json`.

## Read first
PRD §4.3–4.7, §11.4, AC-16, AC-17, AC-26, AC-28, AC-32…AC-34; ADR-001 §3.7 (**the authoritative algorithm**), §3.8 "Reconciliation", D-14, D-15, TAC-001-01, TAC-001-05, TAC-001-06; ADR-005 §3 (C7 strictest routing; C8 catch-all); `app/src/domain/types`, `app/src/domain/rules`, `app/src/domain/known-issues`.

## Editable files
`app/src/domain/policy/index.ts`, `app/src/domain/policy/decide.ts`, `app/src/domain/policy/reconcile.ts`, `app/src/domain/policy/reasons.ts`, `app/tests/unit/domain/policy/*.test.ts`.

## Contracts
```ts
export function decide(input: PolicyInput): PolicyOutcome;
export function reconcileProposal(args: AgentProposalArgs | null, policy: PolicyOutcome, meta: { version: number; messageId: string | null; isRevision: boolean }): { proposal: ProposalRecord; droppedRuleIds: string[] };
```

### `decide` — follow ADR-001 §3.7 exactly. Details fixed here:
- Judgment helper: a judgment is *usable* when `asked && value !== null`. "Jev says X" means the judgment's value is X (regardless of probability); the probability only drives routing. When a step uses a judgment, add its key to `usedJudgments`; if that judgment is `belowThreshold`, add to `belowThreshold`. When `jev` is null, every Jev-dependent branch yields **no decision** (→ catch-all).
- Step 2 return, window open: `recommended_decision` = partial_refund → partial_refund [R4], outcome `refund`; = accept and `user_caused_damage` usable and false → accept, outcome `refund` [R1, R2]; = reject → reject [R2], outcome `none`; anything else (incl. accept + user damage true/missing) → decision null (ADR-005 §3).
- R3 window open → accept, outcome `refund` [R3], not hard. R3 closed → decision = Jev recommended_decision if usable (used), else null; routing human with reason `R3_LATE`.
- Step 3 complaint: C1 expired → reject hard, outcome `none`. Transport within → accept [C5], outcome `repair`; outside → Jev decision, routing human (`C5_LATE`). `user_caused_damage` true → reject [C2], outcome `paid_repair_offer` if the product has a `user_damage` registry issue with remedy `paid_repair_offer`, else `none`, `knownIssueId` = that issue if any. Known-issue branch only when `known_issue_match` usable and true and the product has a non-informational issue: qualifying + date met or no condition → accept [C3], outcome = remedy, knownIssueId; qualifying + date not met → fall through to C6 and add reason `DATE_CONDITION_NOT_MET`; not_qualifying → reject [C4], outcome = remedy mapped (`firmware_update` → `firmware_update`, `within_norm` → `none`); user_damage → reject [C2]. Otherwise → Jev recommended_decision [C6] with outcome `repair` for accept, `none` for reject, `refund` for partial_refund.
- R6 first: `verified_not_completed` → reject hard [R6], reason text `zamówienie nie zostało zrealizowane (status: <status>)`.
- Routing (start `ready`, apply all, strictest wins via `stricterRouting`): below-threshold used judgment (not for hard decisions) → human `LOW_CONFIDENCE:<key>`; `image_analysis` or `jev` skipped → human `STEP_SKIPPED:<step>` unless the decision is hard; `agent` skipped → human `STEP_SKIPPED:agent` always; `ORDER` not_found / not_provided → human `ORDER_UNVERIFIED` (`zamówienie niezweryfikowane`) even with a hard decision; partial_refund → human `PARTIAL_REFUND`; R3/C5 late → human; `next_step` = ask_customer usable, not below threshold and decision not hard → customer_info `ASK_CUSTOMER`; `next_step` = send_to_human (any probability) → human `JEV_SEND_TO_HUMAN`; complaint with image analysis `deviceVisible = false` or `showsReportedProblem = 'not_visible'` and not hard → customer_info `PHOTO_NEEDS_DEFECT` (`potrzebne zdjęcie pokazujące usterkę`); decision null → human `NO_DECISION`.
- `reasons.ts`: Polish text per code (`brak wyniku kroku Analiza zdjęcia` / `Ocena Jev` / `Propozycja decyzji`, `niska pewność: <Polish judgment name>`, etc.). These are case data; keep them in this one file.

### `reconcileProposal` — ADR-001 §3.8 "Reconciliation"
- `args === null` → policy fallback: decision/outcome from policy, `source: 'policy_fallback'`, routing `human`, reason `NO_AGENT_PROPOSAL` (`brak jawnej propozycji agenta`).
- Policy hard and agent decision differs → stored decision = policy decision, conflict `Agent zaproponował <X>, reguła nadrzędna <Y>` (Polish decision labels), routing human.
- Policy has a non-hard decision and agent differs → stored = agent decision, conflict = agent's `conflict` text or generated `Agent zaproponował <X>, polityka wskazuje <Y>`, routing human (AC-32).
- Policy decision null → stored = agent decision, routing at least human (policy already human).
- Final routing = strictest(policy routing, agent `routingRequest`, conflict→human); reasons = policy reasons + agent-derived ones (`AGENT_CONFLICT`, `AGENT_REQUESTED_HUMAN`, `AGENT_REQUESTED_CUSTOMER_INFO`); `customerInfoNeeded` kept.
- `citedRuleIds` filtered to POLICY_RULE_IDS; unknown ones returned in `droppedRuleIds`; if none remain, use policy `appliedRuleIds`.
- Agent may escalate, never relax routing.

## Tests (TDD: Red first)
Build fixtures with `evaluateRules` from T07 + hand-made `JevJudgment[]` (pure data, not model doubles). Required: every ADR-001 §8 policy row (hard rules, thresholds 0.79/0.80 with threshold 0.80 → human/ready, partial refund 0.95 → human, jev skipped → null/human, image skipped on hard-rule case → ready), R6 with Jev accept 0.99, expired warranty + order not provided → reject + human, R3 open/closed, C5 within/outside, C3 X15 date met/not met, C4 ProBook, C2 P9 Pro paid repair, C8 catch-all, send_to_human at 0.3, ask_customer above/below threshold, photo not visible → customer_info.
**Property tests** (TAC-001-05/06): enumerate combinations (case type × reasons × order states × window/warranty/transport × known-issue variants × each Jev value with probabilities {0.5, 0.79, 0.8, 0.99} × step states — sample if the product is too large, ≥ 2 000 combos, deterministic seed) and assert: a hard policy decision is never replaced by reconciliation for any agent decision; final routing is never less strict than policy routing; `decide` is deterministic. 100% branch coverage of `decide.ts` (run `npx vitest run tests/unit/domain/policy --coverage --coverage.include=src/domain/policy/**` and paste the table).

## Verify and hand off
`npm test -- tests/unit/domain`, `npm run lint`, `npm run typecheck`, coverage table. Report files, commands with exit codes, any ADR ambiguity you had to resolve (list each with the choice). Do not commit.
