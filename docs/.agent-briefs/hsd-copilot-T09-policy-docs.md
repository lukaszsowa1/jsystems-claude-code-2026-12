# Brief T09 — Company policy documents

Plan row T09. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. The orchestrator reviews the policy text line by line against the PRD. **Concurrent workers:** T07 (`src/domain/rules`) and T10 (`src/server/db`, `scripts/db-*`). Do not touch their files or `package.json`.

## Read first
PRD §8 "Business" constraints, §8.3 (policies R1–R6, C1–C6, known-issue table), §11.5, §12; ADR-001 §3.8 (how the agent uses the policies), §3.9; ADR-005 §3; `app/src/domain/known-issues` (registry IDs and quotes); `app/src/domain/types` (`POLICY_RULE_IDS`). **Never** use the historical `complaints` decisions as a source (PRD §8 Business).

## Editable files
`app/content/policies/returns-policy.md`, `app/content/policies/complaints-policy.md`, `app/src/server/policies/index.ts` (loader: `loadPolicy(type: CaseType): string` reading the file from `<app root>/content/policies` with `node:fs`, cached), `app/tests/unit/content/policies.test.ts`.

## Content
English rule text written **only** from PRD §8.3, each rule as a heading line `### R1 — <English short name> (PL: <Polish one-line label>)` followed by the rule text and clarifications:
- returns: R1–R6; definitions of "signs of use", "complete" (an accessory the product card says is sold separately — Nexon Tab S8 stylus — is not missing), "original box"; partial-refund conditions (R4, always human review); R5 may point to filing a complaint; R6 cancelled/pending.
- complaints: C1–C6; definition of user-caused mechanical damage (drops, impacts, liquid, diving beyond rating, misuse such as opening the Nexon X13 Air lid by the corner); the known-issue table with columns issueId, product (ID), classification, remedy, date condition, card quote (verbatim Polish from the registry); note that products without a card have no known-issue data; B2B out of scope (all customers are consumers); "Damaged in transport" C5.
- Both files start with a two-line header: purpose (internal PoC rules, not legal advice) and "Dates and day counts are computed by the system; never compute them yourself."
Polish labels examples: R1 `Zwrot w 14 dni bez podania przyczyny`, C1 `Gwarancja 24 miesiące`.

## Tests (TDD: Red first — tests before the files exist)
- Every `POLICY_RULE_IDS` id appears as a `### <ID> —` heading in exactly one of the two files (R* in returns, C* in complaints).
- Every non-informational registry issue's `issueId` and `cardQuote` appear in the complaints policy; informational ones appear too (so the agent can cite them).
- `loadPolicy('return')` / `loadPolicy('complaint')` return the right file.
- Neither file contains the words `accepted`, `rejected` or `partial refund` used as historical decision labels from the sample data (heuristic: no line mentions "historical").

## Verify and hand off
`npm test -- tests/unit/content`, `npm run lint`, `npm run typecheck`. Report files, commands with exit codes, and any PRD ambiguity found while writing. Do not commit.
