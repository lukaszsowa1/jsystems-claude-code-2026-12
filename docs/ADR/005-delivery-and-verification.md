# ADR-005: Delivery, Verification Cadence and Clarifications

**Date:** 2026-12-04
**Status:** Accepted (the product owner set the implementation goal on 2026-12-04 with the plan's proposals as defaults)
**Relates to:** [`000-main-architecture.md`](000-main-architecture.md) D-09 and §10, [`001-decision-pipeline.md`](001-decision-pipeline.md) §3.4 and §3.7, [`003-frontend.md`](003-frontend.md) TAC-003-05, [implementation plan](../plans/hsd-copilot-implementation-plan.md) §4

---

## 1. Scope

This ADR fixes the gaps the implementation plan found between the PRD, ADR-000…004 and `AGENTS.md`. It changes no product behaviour. Every item keeps D-09 intact: there are no LLM or Jev test doubles, and there is one `npm test` command.

---

## 2. Decisions

### D-50 Scoped real runs per task, full run per phase gate
**Context:** D-09 asks for a full `npm test` (about 150–250 paid model calls) before every runtime commit. `AGENTS.md` asks to verify the changed scope. The plan has about 35 commits.
**Decision:** A task commit is verified by `npm test -- <filter>`. That run still starts with the real-endpoint preflight and runs lint and typecheck. A **full** `npm test` is mandatory at each delivery-phase gate before its pull request, and for the MVP.
**Consequences:** (+) Cost and time per commit stay bounded, while every model-touching test is still real. (-) A regression outside the filter can surface only at the gate; gates are therefore small (one per delivery phase).

### D-51 Stage manifest for stages that do not exist yet
**Context:** D-09 requires "skipped = 0". E2E and evaluation stages do not exist before delivery phases P1c/P1d.
**Decision:** `app/tests/stages.json` lists each stage and the delivery phase from which it is required, plus the current phase. A stage whose phase is not reached yet prints `not built (required from <phase>)` and is not counted as skipped. From the P1d gate on, every stage is required and skipped must be 0.

### D-52 First-message latency is measured by the evaluation run
**Context:** PRD AC-29 (≤ 60 s p95) had no automated measurement.
**Decision:** The evaluation report records, per case, the time from case creation to the first streamed token and to the end of the first message, and reports the p95. The MVP gate checks it.

### D-53 Lighthouse at UI gates
**Decision:** TAC-003-05 is checked with `npx lighthouse` (desktop preset) at the P1c and P1d gates.

### D-54 Tooling choices that the ADRs left open
- TypeScript scripts (`db-setup.ts`, `run-eval.ts`, `tokens-to-css.ts`, the test runner) run with `tsx` unless the implementation research proves plain Node 24 type stripping handles the imports used. The choice is recorded in `app/AGENTS.md`.
- `import/no-cycle` comes from an ESLint plugin compatible with ESLint flat config (`eslint-plugin-import-x` or the plugin the research confirms).
- `create-next-app` is run in a temporary directory, and its files are moved into `app/`, keeping `app/README.md`.
- OpenCode workers get Context7 through the repository `opencode.json` (remote MCP) and run with restricted edit and shell permissions.

### D-55 Cost guard for real-endpoint runs
**Decision:** The test runner prints the total model cost per run. The orchestrator pauses and asks the product owner when one full run exceeds USD 5 or the cumulative cost of the implementation plan exceeds USD 60.

### D-56 Jev through `experimental_decide` (AI SDK 7.1)
**Context:** The implementation research (T02a, verified in Context7) found that `ai@7.1.0`, the current release, exports the Decisions API as `experimental_decide`; `experimental_evaluate` exists only up to 7.0.x. ADR-001 D-13 names `experimental_evaluate`.
**Decision:** Install `ai@7.1.x` and call `experimental_decide({ model: openrouter.evaluationModel(JEV_MODEL) as unknown as Experimental_DecisionModel` — `@openrouter/ai-sdk-provider@3.1.0` exposes only `evaluationModel()` (legacy `doEvaluate`), which `ai` adapts at runtime; verified live by the T04 preflight — `, state: [...text/json parts, { type: 'file', mediaType: 'image/jpeg', data }], questions })` inside `JevClient`. Results: `answers[q].probability` (boolean), `answers[q].choice` + `probabilities` (choice), `providerMetadata.openrouter.answers[q].confidence`, `providerMetadata.openrouter.usage.cost`, `response.id` (request ID), `response.modelId` (served snapshot). D-13's direct-HTTP fallback stays valid.

### D-57 First message streamed outside `useChat`'s send path
**Context:** AI SDK UI 4.x has no documented way to start an assistant turn without a user message (T02a §5); ADR-003 §3.4 left this to implementation.
**Decision:** For the `initial-proposal` trigger only, the client `POST`s `{ trigger: 'initial-proposal' }` to `/api/cases/{id}/chat` with `fetch`, reads the response with `readUIMessageStream` from `ai`, and mirrors each partial assistant message into the `useChat` instance with `setMessages`. Normal chat turns use `useChat.sendMessage` with `DefaultChatTransport` and `prepareSendMessagesRequest` sending only the last user message. No user bubble is ever created for the trigger.

### D-58 Implementation details confirmed by research
- Server streams use `createUIMessageStream` + `toUIMessageStream({ stream: result.stream, sendStart: false })` + `createUIMessageStreamResponse`, and persist in the UI stream `onEnd` callback (SDK 7 deprecates the `result.toUIMessageStreamResponse()` helpers).
- Image parts for vision and Jev are `{ type: 'file', mediaType: 'image/jpeg', data: Uint8Array }`.
- The cycle rule is `import-x/no-cycle` (`eslint-plugin-import-x`); lint runs through the ESLint CLI because Next 16 removed `next lint`.
- Route handlers keep `export const runtime = 'nodejs'` (TAC-07); Cache Components stays disabled, so the export is allowed.
- TypeScript scripts run with `tsx` (path aliases); `create-next-app@16.5.0` runs in a temporary directory with `--yes --ts --app --src-dir --tailwind --eslint --use-npm --import-alias "@/*"`, because it refuses a directory containing `README.md`.

---

### D-59 Jev receives a 256 px copy of the photo

**Context:** ADR-001 D-11 sends Jev the compressed intake JPEG (longest side 1568 px). The real Jev endpoint (`typesafe/jev-1.13-20260917`) rejects that request with HTTP 400 `max_tokens_exceeded`; T14 probed 1568, 1024, 768, 704, 640, 600, 512 and 384 px, which all failed with a realistic Nexon X15 description, while 256 px passed repeatedly. The limit appears to be one token budget shared by the image and the text.
**Decision:** `JevClient` downsizes its own copy of the photo to at most 256 px on the longest side (`JEV_IMAGE_MAX_DIMENSION`) before building the state. The stored intake JPEG and the vision step are unchanged (1568 px). This amends ADR-001 D-11 for the Jev input only.
**Consequences:** photo-dependent Jev judgments rest on a small image; the vision model's analysis (full size) still reaches Jev as text. The margin at 256 px is unknown: a long description or customer history could exceed the budget again, which surfaces as a failed `jev` step (retry / skip per ADR-001 §3.1). The evaluation run (T26) reports such failures; if they occur, the follow-up is to trim the text parts, not to fake answers.

## 3. Clarifications of existing decisions (no new architecture)

| Topic | Clarification |
|---|---|
| Rule status mapping (ADR-001 §4 `RuleResults.items[].status`) | `ORDER`: verified_completed → pass, verified_not_completed → fail, not_found / not_provided → not_verified. `RETURN_WINDOW`: open → pass, closed → fail, complaints → not_applicable. `WARRANTY`: active → pass, expired → fail. `TRANSPORT_WINDOW`: within → pass, outside → fail, otherwise not_applicable. `DAYS_SINCE_PURCHASE`: pass (value only). `PRODUCT_CARD`: present → pass, absent / product_unknown → not_applicable. |
| Return with window open, Jev `accept` and `user_caused_damage = true` | Not covered by ADR-001 §3.7 step 2, so the existing catch-all applies: decision `null`, routing `human`. |
| Hard rule together with an unverified order | Strictest routing wins (ADR-001 §3.7 step 4): decision follows the hard rule, routing `human`. |
| Evaluation set location | `app/eval/cases.jsonl` (the PRD path is relative to the application). |
| Agent briefs | `docs/.agent-briefs/` is committed; `docs/.agent-briefs/logs/` is ignored. |
