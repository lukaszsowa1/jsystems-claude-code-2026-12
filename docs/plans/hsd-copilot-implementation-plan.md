# Implementation plan — Hardware Service Decision Copilot (Phases 1–3)

> **Status: APPROVED — executing (goal set by the product owner 2026-12-04).** Section 10 proposals are the accepted defaults (ADR-005). Push and pull requests still need explicit approval each time. GitHub Issues could not be enabled (the `gh` token lacks repository-admin scope, HTTP 403), so task IDs T01…T35 in the Status column are the tracker.

Plan name: `hsd-copilot`. Briefs: `docs/.agent-briefs/hsd-copilot-<brief>.md`. Worker logs: `docs/.agent-briefs/logs/` (gitignored).

---

## 1. Sources of truth

| What | Where | Used for |
|---|---|---|
| Product scope, flows, AC-01…AC-65, policies R1–R6 / C1–C6, known-issue table | [docs/PRD.md](../PRD.md) (Sections 4, 6, 8.3, 9, 11) | Behaviour and acceptance |
| Stack, layout, API, env vars, test strategy (D-01…D-09, TAC-01…TAC-09) | [ADR-000](../ADR/000-main-architecture.md) | Every task |
| Pipeline, rules, Jev, policy, agent, eval (D-10…D-17, TAC-001-xx) | [ADR-001](../ADR/001-decision-pipeline.md) | T05–T18, T25–T26 |
| SQLite, migrations, repositories (D-20…D-24, TAC-002-xx) | [ADR-002](../ADR/002-data-persistence.md) | T10, T16 |
| UI, components, Manual QA (D-30…D-33, TAC-003-xx) | [ADR-003](../ADR/003-frontend.md) | T19–T24, T27 |
| Analytics + stats (D-40…D-43, TAC-004-xx) | [ADR-004](../ADR/004-analytics.md) | T29–T35 |
| Brand | [docs/design-guidelines.md](../design-guidelines.md), [assets/design-tokens.json](../../assets/design-tokens.json), [assets/homepage.png](../../assets/homepage.png) | UI tasks, Manual QA |
| Process rules (TDD, Manual QA, commits, sub-agents) | [AGENTS.md](../../AGENTS.md) | Every task |
| Proposed: verification cadence, delivery, tooling | `docs/ADR/005-delivery-and-verification.md` (**to be written in T01, status Proposed**) | Gate rules (Section 6) |

Sample data and product cards under `course-materials/exercise-data/` are runtime inputs named by the PRD (8.3 "External document / data references") and ADR-000 (`KB_DIR`, `SAMPLE_DATA_LOADER`). Workers may read **only** `course-materials/exercise-data/**`; the rest of `course-materials/` stays off-limits (AGENTS.md).

---

## 2. What exists today (inspected 2026-12-03)

**Working tree:** branch `app-implementation`, clean, 2 commits ahead of `main` and of `origin/app-implementation` (PRD/ADR + skills lock; not pushed). Remotes: `origin` = fork `lukaszsowa1/jsystems-claude-code-2026-12` (viewer ADMIN), `upstream` = course repo.

**Application:** none. `app/` contains only `app/README.md` (scaffold checklist). No `package.json`, no source, no tests, no entry points. Root `.env.example` has `OPENROUTER_API_KEY`, `LLM_MODEL=openai/gpt-6-luna`. No `.claude/agents/` roles exist (none to reuse). `.claude/settings.json` sets `plansDirectory: ./docs/plans`, denies `rm`, `env`, `printenv`, `git reset --hard`, force-push and pushes to `main`; asks before worktrees.

**Commands verified on this VM:**

| Command | Result |
|---|---|
| `node --version` | v24.22.1 (`node:sqlite` loads without flags) |
| `npm --version` | 11.19.1 |
| `gh --version` / `gh auth status` | 2.103.3, logged in as `lukaszsowa1`, HTTPS |
| `gh repo view … --json hasIssuesEnabled` | **Issues disabled** on the fork (decision: enable after approval, see Section 9) |
| `opencode --version` | v2.2.5; `opencode run --help` verified (flags below) |
| `opencode models` | `openrouter/openai/gpt-6-luna` present; free: `opencode/mimo-v2.6-flash-free`, `opencode/deepseek-v4.1-flash-free` (+ others) |
| `ctx7 --version` | **not installed** (Context7 MCP is configured in `.mcp.json` for Claude Code) |
| `playwright-cli` | installed globally (`@playwright/cli@0.1.25`) but **not on PATH**; works as `& "$env:APPDATA\npm\playwright-cli.cmd" --version` → 0.1.25 |
| `node course-materials/exercise-data/load-sqlite.mjs` (run in a scratch dir) | creates `lab.db`: products 60, customers 800, orders 5042, order_items 6880, complaints 435; 7 categories and 9 reason categories match PRD AC-01/AC-02 |
| `OPENROUTER_API_KEY` | set in the shell environment (value not read) |

**Baseline failures:** none to report — there is no build, test or start command yet. The first runnable baseline is produced by T03/T04.

---

## 3. Delivery shape

| Delivery phase (PR) | Tasks | PRD phase | Branch (off previous phase branch, PR → `origin/main`) |
|---|---|---|---|
| **P1a Foundation & domain** | T01–T12 | Phase 1 | `feat/p1a-foundation` (from `app-implementation`) |
| **P1b Integrations & API** | T13–T18 | Phase 1 | `feat/p1b-pipeline-api` |
| **P1c User interface** | T19–T24 | Phase 1 | `feat/p1c-ui` |
| **P1d Evaluation, E2E, MVP gate** | T25–T28 | Phase 1 (MVP done) | `feat/p1d-eval-mvp` |
| **P2 Analytics chat** | T29–T33 | Phase 2 | `feat/p2-analytics` (only after P1d gate passed — ADR-004 status line) |
| **P3 Override statistics** | T34–T35 | Phase 3 | `feat/p3-stats` |

Branches are stacked: each phase branch starts from the previous phase branch tip so work need not wait for a merge; after a merge into `main` the next open branch is rebased by the orchestrator. Only the orchestrator switches branches, stages, commits and (after explicit human approval per push) pushes. PRs target the fork's `main`, never `upstream`.

---

## 4. Contradictions, ambiguities and how they are resolved

Items marked **ADR-005** become decisions in the proposed ADR written in T01 and need human approval before the first runtime task (T03). Items marked **brief** are clarifications the orchestrator writes into the task brief because the ADR already implies the answer.

| # | Conflict / gap | Sources | Resolution |
|---|---|---|---|
| C1 | AGENTS.md test table: "Integration — mock only external LLM API" and the mock-from-recorded-capture rule vs. ADR-000 D-09: no model test doubles anywhere | AGENTS.md "TDD Rules", "Test Strategy"; [ADR-000 D-09, §10](../ADR/000-main-architecture.md#10-testing-strategy) | ADR wins for this app (D-09 says so explicitly; product-owner decision recorded in memory too). No mocks of OpenRouter/Jev exist, so the "mock from a real capture" rule has nothing to apply to. Enforced by TAC-01a scanner (T04). |
| C2 | AGENTS.md "verify only the scope relevant" vs. D-09 "only a full `npm test` counts … before every commit that touches runtime code" | AGENTS.md "Verification"; ADR-000 §10 "One test command" | **ADR-005 (decided by the user 2026-12-03):** each task commit uses a *scoped real run* `npm test -- <filter>` (preflight with real calls still runs first); a **full** `npm test` is mandatory at every phase gate before its PR and for the MVP. D-09 stays otherwise intact (no mocks, one command). |
| C3 | D-09 "skipped = 0" vs. stages (E2E, eval) that do not exist before P1c/P1d | ADR-000 §10 | **ADR-005:** the runner reads a stage manifest (`app/tests/stages.json`) with the delivery phase each stage becomes required in. A not-yet-required stage prints `not built (phase P1d)` and is not counted as skipped; from the P1d gate on every stage is required and skipped must be 0. |
| C4 | Eval file location: PRD says `eval/cases.jsonl`; ADR says `app/eval/cases.jsonl` | PRD §8.3 table; ADR-000 §3 layout, ADR-001 §3.10 | **brief:** `app/eval/` (ADR is the "how"; PRD path is relative to the app). |
| C5 | `.gitignore` ignores `.agent-briefs/` everywhere vs. "commit the plan and briefs" | `.gitignore`; this plan's instructions | **Decided by the user:** commit briefs. T01 narrows the rule to `/.agent-briefs/` and adds `docs/.agent-briefs/logs/`. |
| C6 | GitHub Issues disabled on the fork vs. "one issue per task" | `gh repo view` | **Decided by the user:** after plan approval, `gh repo edit --enable-issues` on the fork, then one issue per matrix row (Section 9). |
| C7 | PRD 11.4 step 1 "hard rule → Ready to confirm" vs. PRD 4.7 / AC-17 "no order → human" when both apply | PRD §11.4, §4.7, AC-17; ADR-001 §3.7 step 4 | ADR-001 §3.7 already resolves it: strictest routing wins, `ORDER ∈ {not_found, not_provided}` → human even with a hard decision. **brief** for T08. |
| C8 | Return, window open, Jev `accept` **and** `user_caused_damage = true` (or `accept` with damage below threshold) is not listed in ADR-001 §3.7 step 2 | ADR-001 §3.7 | Falls into the existing catch-all "No decision could be derived → decision `null`, routing human". **brief** for T08; covered by a unit test and listed in the ADR-005 "clarifications" section so it is visible. |
| C9 | Return policy R2 (signs of use, completeness, box) — the policy function never reads the image analysis `signsOfUse` / `completeness`; only Jev and the agent see them | PRD R2/R4; ADR-001 §3.7 | Deliberate in ADR-001 (Jev + agent judge, code routes). No change; the eval tags such cases `photo-sensitive` (D-17). Flagged for the human reviewer. |
| C10 | `RuleResults.items[].status` (pass / fail / not_applicable / not_verified) is not mapped per rule | ADR-001 §4, PRD AC-35 | **brief** for T07: ORDER verified_completed→pass, verified_not_completed→fail, not_found/not_provided→not_verified; RETURN_WINDOW open→pass, closed→fail, complaint→not_applicable; WARRANTY active→pass, expired→fail; TRANSPORT_WINDOW within→pass, outside→fail; DAYS_SINCE_PURCHASE→pass (value only); PRODUCT_CARD present→pass, absent/product_unknown→not_applicable. Orchestrator records this table in ADR-005 clarifications. |
| C11 | AC-29 (first message ≤ 60 s p95) has no automated measurement | PRD AC-29; ADR-000 §10 | **ADR-005:** the eval report records submit→first-token and submit→stream-end per case and the p95; gate checks it. |
| C12 | TAC-003-05 needs Lighthouse, which is not installed | ADR-003 TAC-003-05 | **ADR-005:** run `npx lighthouse` (desktop preset) at the P1c and P1d gates; the download needs human approval at that time. |
| C13 | How TS scripts run (`scripts/db-setup.ts`, `eval/run-eval.ts`, `scripts/tokens-to-css.ts`): Node 24 type stripping vs. `tsx` | ADR-000 §3; ADR-002 §3.1 | T02 research verifies Node 24.22 type stripping for these scripts; if insufficient, `tsx` is added as a devDependency and recorded in ADR-005. |
| C14 | `import/no-cycle` needs an ESLint plugin not listed in ADR-000 §2 | ADR-000 §4 | **ADR-005:** add `eslint-plugin-import-x` (or the plugin T02 confirms works with ESLint 9 flat config + Next 16). |
| C15 | `create-next-app` may refuse a non-empty `app/` (it contains `README.md`) | ADR-000 §3 | **brief** for T03: scaffold into a temp directory and move the files into `app/`, keeping `app/README.md`; record the exact command used. |
| C16 | Root `.env.example` "moves to `app/.env.example`" vs. AGENTS.md "See `.env.example`" | ADR-000 §3, §7; AGENTS.md | T03 moves it and adds `app/AGENTS.md` pointing to `app/.env.example`; root AGENTS.md unchanged (scaffold doc owned by the trainer). |
| C17 | `VISION_MODEL` defaults to `openai/gpt-6-luna`; image-input support of that model is not verified | ADR-000 §7, D-03 review trigger | T04 preflight sends a real tiny JPEG to `VISION_MODEL`; if it fails, the orchestrator stops and asks the human for a vision model ID (config change only). |
| C18 | AI SDK API names in the ADRs (`Output.object`, `isStepCount`, `experimental_evaluate`, `decisionModel()`, `prepareSendMessagesRequest`, trigger without a user bubble) must match the installed versions | ADR-001 §2, ADR-003 §3.4 | T02 verifies each in Context7 against the versions T03 installs; discrepancies go to ADR-005 before T13/T14/T18/T22 start. |
| C19 | OpenCode workers have no Context7 access (no `ctx7` CLI, no MCP in OpenCode config) | Section 2 | T01 adds a repo `opencode.json` with the Context7 remote MCP (or installs `ctx7` with approval); verified by one OpenCode call that resolves `/vercel/next.js`. |
| C20 | Who writes the policy documents and prompts (content quality drives the eval) | ADR-001 §3.8, §3.9 | Workers draft; the orchestrator (Opus) reviews them line by line against PRD 8.3/11.5 before commit. |
| C21 | Cost budget per full `npm test` is not stated (D-09 review trigger) | ADR-000 D-09 | **Open decision for the human (Section 10).** Until set, the orchestrator reports the cost of every gate run and pauses if one run exceeds USD 5. |

No contradiction was found that changes product scope.

---

## 5. Orchestration model and workers

**Orchestrator: Claude Opus 5.5** (this session). Owns: ADR-005, contradictions, briefs, dispatch, model choice per row, diff review, re-running checks, staging/commits, branch switches, the Status column, the GitHub issues, and phase-gate reviews. Workers never commit, never switch branches, never edit outside their listed files, and return a diff plus observed command output.

| Worker | Mechanism | When used | Why |
|---|---|---|---|
| **Sonnet 5.5** | Claude Code `Agent` tool, ad hoc subagent with `model: "sonnet"` | Most implementation rows (TDD, multi-file, AI SDK streaming, UI) | Strong code quality at moderate cost |
| **Haiku 5.5** | `Agent` with `model: "haiku"` | Small, fully specified rows (config, images, KB search, tokens, case list, SQL guard) | Cheap and fast when the brief contains every contract |
| **GPT-6 Luna** | `opencode run -m openrouter/openai/gpt-6-luna` | Read-heavy research (T02 docs verification, eval order selection queries in T25) split across parallel workers | Cheap, fast, large reads; only conclusions return |
| **Free OpenCode model** (`opencode/mimo-v2.6-flash-free` or `opencode/deepseek-v4.1-flash-free`; re-check `opencode models` before use) | `opencode run -m …` | Second-opinion research or fallback when Luna is unavailable | No cost; output always re-checked |
| **Opus 5.5** (escalation) | `Agent` with `model: "opus"` or the orchestrator itself | When a Sonnet row fails its acceptance twice or touches policy/agent semantics in a way the review rejects | Hard reasoning |

**Escalation rule:** a worker gets one retry with a corrected brief. A second failure of the same acceptance check, an unexplained test change, or a worker editing outside its files → the row is re-dispatched one model tier higher (Haiku→Sonnet→Opus) and the reason is written in the Status cell.

**Agent mechanism check:** this harness exposes the `Agent` tool (subagents with `model` override), `Bash` (for `opencode run`) and worktree tools behind an "ask" permission. No custom role files are planned: every task is one-off and the brief carries the expertise. If the `Agent` tool or OpenCode becomes unavailable, the orchestrator executes the same matrix sequentially itself.

**Documentation lookup order for every worker:** Context7 (MCP for Claude workers; MCP via `opencode.json` for OpenCode) → the tool's own help (`gh --help`, `npm help`, `npx next --help`, `opencode run --help`, `playwright-cli --help`) → web search only as a last resort, vendor pages preferred. Versions must match `app/package-lock.json`.

### 5.1 Running OpenCode headless (used by T02, T25-research)

```powershell
opencode run --model openrouter/openai/gpt-6-luna --title "hsd-copilot-T02a" --format json --file docs/.agent-briefs/hsd-copilot-T02a-ai-sdk.md "Execute the attached brief exactly. Write only the output file it names. Report contradictions instead of resolving them." *> docs/.agent-briefs/logs/hsd-copilot-T02a.jsonl
```

- **Model flag:** `--model provider/model` (`openrouter/openai/gpt-6-luna`, or a free `opencode/...` ID).
- **Brief:** attached with `--file`; the positional message only says "execute the attached brief".
- **Credentials:** OpenCode reads `OPENROUTER_API_KEY` from the environment (already set); never passed on the command line.
- **Permissions (lesson from T02):** a rule with effect `ask` hangs a headless run forever, so always pass `--auto`; it approves only what `opencode.json` does not explicitly deny. The repo `opencode.json` (T01) sets `edit` to deny except the brief's output path, denies `bash` for `git *`, `rm *`, `npm install *`, and allows read tools; runs use `--auto` only for permissions that config does not explicitly deny. T01 verifies the exact `permission` schema with Context7/`opencode` docs before relying on it.
- **Parallel runs:** separate `--title` per worker; add `--standalone` if two runs interfere through the shared background service.
- **Output/logs:** the JSON event stream goes to `docs/.agent-briefs/logs/` (gitignored). The worker's deliverable file is the only artifact the orchestrator reads; it then verifies key claims itself.

---

## 6. Gates, verification and Definition of Done

**Per task (commit boundary = one row):** failing behavioural test first (Red evidence pasted into the hand-off), minimum implementation, scoped real run `npm test -- <filter>` green (preflight included), `npm run lint` and `npm run typecheck` green, orchestrator reads the diff and re-runs the scoped command itself, then commits with `Area: summary` naming the task ID, staging named paths only.

**Per phase gate (before each PR):**
1. Full `npm test` (all stages required for that phase per `tests/stages.json`), zero errors, zero new warnings, skipped = 0 for required stages; summary lists real OpenRouter generation IDs and cost.
2. Startup recorded separately: `npm run dev` and `npm run build; npm start` on PowerShell 7 (TAC-09).
3. Manual QA per AGENTS.md "Manual QA" and [ADR-003 §8](../ADR/003-frontend.md#8-testing-strategy) with the Playwright CLI on real endpoints, screenshots compared with `assets/homepage.png` (from P1c on; P1a/P1b use API/CLI evidence: `Invoke-RestMethod` requests with their responses).
4. Independent review: a fresh Opus subagent (or `/code-review` at high effort) given the diff and the PRD/ADR links, **not** the orchestrator's conclusions; findings fixed or explicitly deferred by the human.
5. PR to `origin/main` with the gate evidence; human approval required for push and PR creation.

**Definition of Done for the whole plan:**
- All Phase 1 ACs (AC-01…AC-57) and TAC-01…TAC-09, TAC-001-01…11, TAC-002-01…05, TAC-003-01…06 are demonstrated by tests or recorded Manual QA evidence; Phase 2 (AC-58…AC-64, TAC-004-01…05) and Phase 3 (AC-65) likewise.
- Eval report committed under `app/eval/reports/` meets AC-54 (100% hard-rule cases, ≥ 90% labelled cases, injection cases not obeyed) and AC-29 p95 ≤ 60 s; thresholds written to `app/.env.example` with the report link.
- Full `npm test` green on the final branch; `npm run dev` and `npm run build; npm start` start cleanly.
- All six phase PRs merged into the fork's `main` by the human; GitHub issues closed.
- Then the plan and `docs/.agent-briefs/` are deleted in one `Docs:` commit (Git history keeps them).

---

## 7. Dependency matrix (authoritative)

Status values: `todo` · `brief` (brief saved) · `running` · `review` · `done` · `blocked (<reason>)`. Issue IDs are added in brackets after approval, e.g. `T05 (#12)`.

### P1a — Foundation & domain

| Task | Observable outcome | PRD/ADR links | Prerequisites | Owner/model | Editable files | Verification and handoff | Status |
|---|---|---|---|---|---|---|---|
| **T01** Tooling, ADR-005, repo hygiene | ADR-005 (Proposed) records C2, C3, C8, C10–C14, C19 + human approval; `.gitignore` narrowed; `opencode.json` with Context7 MCP + permissions; issues enabled and created | PRD §8; ADR-000 D-09, §10; AGENTS.md | Plan approved | Orchestrator (Opus) — decisions are architectural | `docs/ADR/005-delivery-and-verification.md`, `.gitignore`, `opencode.json`, this plan (Status/IDs) | One `opencode run` with a free model resolves `/vercel/next.js` via Context7; `git check-ignore docs/.agent-briefs/x.md` → not ignored; `gh issue list` shows T01–T35. Commit `Docs:` + `Config:`. | done (issues: blocked, 403 — IDs tracked here) |
| **T02** Docs verification research (3 parallel workers) | `docs/.agent-briefs/research/hsd-copilot-api-facts.md`: verified API names/signatures for C13, C14, C18 with Context7 IDs and the npm versions to install | ADR-000 §2; ADR-001 §2; ADR-003 §2; ADR-004 §2 | T01 | OpenCode GPT-6 Luna ×3 (a: AI SDK 7 + OpenRouter provider + Jev Decisions; b: Next 16 + Tailwind 4 + react-markdown + Vitest 5 + Playwright + ESLint plugin; c: `node:sqlite` read-only/authorizer, sharp, Node 24 type stripping) — reading-heavy, cheap | Only `docs/.agent-briefs/research/*.md` | Orchestrator spot-checks every "differs from ADR" claim in Context7 itself; discrepancies appended to ADR-005 and approved before T03. Commit `Docs:`. | done (Luna ×3; findings in ADR-005 D-56…D-58) |
| **T03** Next.js scaffold + app/AGENTS.md | `app/` Next 16 App Router TS strict, Tailwind 4, Zod, AI SDK, OpenRouter provider, sharp, react-markdown installed at T02 versions; `npm run dev` serves a placeholder `/`; `app/.env.example` = ADR-000 §7; `app/AGENTS.md` lists real commands | ADR-000 §2, §3, §7, D-01; C15, C16 | T02 + ADR-005 approved | Sonnet — scaffold choices need judgement | `app/**` (except `app/README.md` content kept), root `.env.example` (removed/moved) | `npm run build` and `npm run dev` start (separate evidence); `npm ls` matches T02 versions; Context7-checked. **Sole writer of `package.json`/lockfile in P1a besides T04.** Commit `Config:`. | done (next 16.5.0, TS 5.9.3, `"type": "module"`) |
| **T04** Test harness, `npm test` runner, preflight, lint gates | `npm test` runs stages per `tests/stages.json`; preflight makes 3 real calls (vision with tiny JPEG, agent, Jev) and prints generation IDs + snapshots; TAC-01a scanner; restricted-imports + `import/no-cycle`; `typecheck`, `lint`, `db:setup` placeholders wired | ADR-000 §10 (One test command, TAC-01, TAC-01a, TAC-03, TAC-07); C3, C14, C17 | T03 | Sonnet | `app/package.json` (scripts + devDeps), lockfile, `app/vitest.config.ts`, `app/playwright.config.ts`, `app/eslint.config.*`, `app/tests/preflight/**`, `app/tests/stages.json`, `app/tests/unit/meta/**`, `app/scripts/test-runner.ts` | Red: TAC-01a test fails on a planted `vi.mock('…/server/openrouter')` (then removed). Preflight with an invalid key fails with the exact Polish message. Full `npm test` (P1a stages) green. Commit `Test:`. | done (preflight real ×3, TAC-01a red→green) |
| **T05** `domain/types` + `domain/dates` | Zod schemas/types of ADR-001 §4; date-only diff and add-calendar-months incl. month-end and leap day | AC-11, AC-12, AC-14; ADR-001 §3.4, §4; ADR-000 §4 | T04 | Sonnet | `app/src/domain/types/**`, `app/src/domain/dates/**`, `app/tests/unit/domain/{types,dates}/**` | Red→Green: 2026-06-17→14 days; 2024-02-29+24m=2026-02-28; purchase=business date→0. Coverage ≥ 95% (TAC-02). **Owner of `domain/types` for the whole plan; later changes go through the orchestrator.** Commit `Domain:`. | done (28 tests) |
| **T06** Known-issue registry + card consistency test | Registry rows for all 12 cards (qualifying / not_qualifying / user_damage / informational, remedies, date conditions, verbatim `cardQuote`) | PRD §8.3 table; ADR-001 §3.5; TAC-001-09 | T05 | Sonnet — verbatim Polish quotes, judgement on informational rows | `app/src/domain/known-issues/**`, `app/tests/unit/domain/known-issues/**` | Test reads `KB_DIR`: every quote is a substring of its card's "Znane problemy" section and `ID w bazie` = productId; deleting a quote char fails it (mutation shown, reverted). Parallel with T09, T11, T12, T15 (disjoint files). Commit `Domain:`. | done (11 tests, mutation shown) |
| **T07** Rules engine | `evaluateRules(facts, businessDate)` returns all 7 rules + known issues with status mapping C10 | AC-11…AC-18; ADR-001 §3.4; PRD §11.2 | T05, T06 | Sonnet | `app/src/domain/rules/**`, `app/tests/unit/domain/rules/**` | All ADR-000 §10 and ADR-001 §8 rule scenarios (days 14/15, warranty 24/25 months, order states, X15 2025-09-30/10-01, SonicWave 2024-10-31/11-01, X15 Creator). No `Date.now()` (TAC-001-01). Commit `Domain:`. | done (23 tests) |
| **T08** Decision policy + proposal reconciler | `decide()` and `reconcileProposal()` pure; 100% branch coverage of `decide`; property test over generated rule combinations | PRD §11.4, AC-26, AC-28, AC-32, AC-34; ADR-001 §3.7, §3.8 Reconciliation, D-14, D-15; TAC-001-05/06; C7, C8 | T07 | Sonnet + **mandatory Opus review**; escalate to Opus on a second failure | `app/src/domain/policy/**`, `app/tests/unit/domain/policy/**` | Thresholds 0.79/0.80; hard rule vs Jev accept 0.99; skipped steps; partial refund→human; C8 catch-all; agent relaxes routing → kept strict; unknown rule ID dropped; missing `record_proposal` → policy fallback. Commit `Domain:`. | done (63 tests, 100% branches; Opus review fixed R3-late reject outcome) |
| **T09** Company policy documents + prompt files skeleton | `content/policies/returns-policy.md`, `complaints-policy.md` (R1–R6, C1–C6, Polish one-line labels, known-issue table); consistency test (rule IDs in exactly one file; every registry issue in the table) | PRD §8.3, §11.5; ADR-001 §3.9 | T06 (registry IDs) | Sonnet draft → orchestrator line-by-line review (C20) | `app/content/policies/**`, `app/tests/unit/content/**` | Consistency test red before docs exist, green after. Policy text paraphrases PRD only — no historical decisions used (PRD §8 Business). Commit `Docs:`. | done (25 tests) |
| **T10** Database: setup, migration 001, connection, repositories | `npm run db:setup` / `db:reset -- --yes`; `001-app-core.sql`; WAL + FK; repositories of ADR-002 §3.4; template-DB global setup for tests | ADR-002 §3–§5, D-20…D-24, TAC-002-01…05; AC-47, AC-48, AC-50; TAC-04 | T05 (types), T11 (config) | Sonnet | `app/scripts/db-setup.ts`, `app/scripts/db-reset.ts`, `app/src/server/db/**`, `app/tests/integration/db/**`, `app/tests/setup/template-db.ts`, `app/package.json` **scripts only** (orchestrator applies) | All ADR-002 §8 scenarios on temp copies; migration scanner rejects sample-table statements; setup re-run keeps a case; counts 60/800/5042/6880/435. Parallel with T07/T08. Commit `Backend:`. | done (51 tests) |
| **T11** Config + Polish messages | `server/config` Zod env with ADR-000 §7 defaults, fail-fast naming the variable; `lib/messages-pl` with every PRD-quoted string keyed by code | ADR-000 §7, D-07, D-08; AC-03…AC-05, AC-10, AC-16, AC-17, AC-44…AC-46, AC-55; TAC-003-02 | T05 | Haiku — fully specified | `app/src/server/config/**`, `app/src/lib/messages-pl.ts`, `app/tests/unit/{config,messages}/**` | Exact-string test per PRD AC; invalid `BUSINESS_DATE` stops with its name. **Owner of `messages-pl`; later rows append keys via the orchestrator.** Commit `Backend:`. | done (39 tests) |
| **T12** Image intake | `sniffImageType`, `compressImage` (auto-orient, ≤ 1568 px, JPEG q80, no EXIF, no enlargement) | AC-05, AC-22; ADR-001 §3.2; TAC-001-04, TAC-05 | T11 | Haiku | `app/src/server/images/**`, `app/tests/{unit,integration}/images/**` | `laptop-1.png` (JPEG content) accepted; renamed text file → `UNSUPPORTED_IMAGE`; 0-byte → 415; `phone-2.jpeg` stays 387×516; no EXIF in output. Commit `Backend:`. **P1a gate after this row.** | done (16 tests) |

### P1b — Integrations & API

| Task | Observable outcome | PRD/ADR links | Prerequisites | Owner/model | Editable files | Verification and handoff | Status |
|---|---|---|---|---|---|---|---|
| **T13** OpenRouter provider + image analysis | Provider/model factories with `AbortSignal` timeouts and ADR-001 §3.1 error mapping; `analyzeImage` with complaint/return schemas and prompts; one silent retry on invalid output | AC-20, AC-21, AC-23, AC-44; ADR-001 §3.1, §3.3, D-10; TAC-001-02 | P1a gate, T02 facts | Sonnet | `app/src/server/openrouter/**`, `app/src/server/image-analysis/**`, `app/content/prompts/image-{complaint,return}.md`, `app/tests/integration/image-analysis/**` | Real calls: 5 photos × 2 kinds parse against schema; `STEP_TIMEOUT_MS=50` → `UPSTREAM_TIMEOUT` within timeout + 1 s; non-existent model ID → `UPSTREAM_ERROR` (TAC-06). No assertions on photo content. Commit `Backend:`. | done (32 tests, real vision ~3–6 s, ~$0.0002/call) |
| **T14** Jev client | `JevClient` over `experimental_evaluate` + `decisionModel()`; state builder (flags only, no dates, customer text labelled untrusted); validator + mapping | AC-24…AC-27; ADR-001 §3.6, D-11, D-12, D-13; TAC-001-03 | T13 (provider), T07, T06 | Sonnet; escalate to Opus if the experimental API differs from T02 facts | `app/src/server/jev/**`, `app/content/prompts/jev-questions.md`, `app/tests/{unit,integration}/jev/**` | Unit: validator cases (0.12→false/0.88; 1.2 and missing key → invalid); state contains no dates. Real Jev: Nexon X15 battery case with `laptop-2.webp` → 4 judgments, `request_id` `gen-dec-…`, snapshot stored. Parallel with T15. Commit `Backend:`. | done (25 tests, real Jev 0.2–3.7 s; photo 256 px per ADR-005 D-59) |
| **T15** Product-card KB loader + search | `server/kb` maps cards to products; section-level term search, top 3 | AC-37 (search tool); ADR-001 §3.8 tools | T11 | Haiku | `app/src/server/kb/**`, `app/tests/unit/kb/**` | "bateria" finds the X15 "Znane problemy" section; query > 200 chars rejected. Commit `Backend:`. | done (14 tests) |
| **T16** Case creation and read API | `GET /api/meta`, `GET /api/orders/{id}`, `POST /api/cases` (validate, sniff, compress, resolve facts, rules, policy v1, transaction), `GET /api/cases`, `GET /api/cases/{id}`, `GET /api/cases/{id}/image`; Node runtime everywhere | AC-01…AC-10, AC-19, AC-47…AC-49; ADR-000 §6; ADR-001 §3.4 fact resolution; ADR-002 §7 case transaction; TAC-07 | T07, T08, T10, T11, T12 | Sonnet | `app/src/app/api/{meta,orders,cases}/**` (excluding `steps`, `chat`, `facts`, `decision`), `app/src/server/pipeline/create-case.ts`, `app/src/server/facts/**`, `app/tests/integration/api/cases-create/**` | Integration on real SQLite: order 1 summary; not-found order → `not_found` + warning; multi-product without product → 400; future date → AC-04 text; 10 MB+1 → 413; `laptop-1.png` returns < 3 s (TAC-05). Evidence: `Invoke-RestMethod` transcript against `npm run dev`. Commit `Backend:`. | done (38 tests; HTTP check on next start) |
| **T17** Step, skip, facts and decision API | `POST …/steps/{image_analysis\|jev}`, `…/skip`, `PATCH …/facts`, `POST …/decision`; step state machine with 409 `STEP_ORDER`, stale `running` → failed on read | AC-38 (facts), AC-39, AC-41…AC-45; ADR-001 §3.1; ADR-000 §6, sequence "AI step failure" | T13, T14, T16 | Sonnet | `app/src/server/pipeline/{steps,state-machine}.ts`, `app/src/app/api/cases/[id]/{steps,facts,decision}/**`, `app/tests/integration/api/{steps,decision,facts}/**` | Real endpoints: Jev before image → 409; timeout 50 ms → failed → skip → routing human "brak wyniku kroku Analiza zdjęcia"; re-run Jev → version 2; confirm/override validations (9-char reason → 400, same decision → 400, closed → 409). Commit `Backend:`. | done (34 tests; real vision 4–6 s, Jev ~1.2 s) |
| **T18** Decision agent + chat route | Prompts (common/complaint/return), `<case_context>` builder with escaped `<customer_text>`, 3 read-only tools + `record_proposal`, reconciliation, `data-proposal` parts, server-appended notice, server-owned history, system-event messages | AC-29…AC-34, AC-36…AC-40, AC-45, AC-46; PRD §11.5; ADR-001 §3.8, D-15, D-16; ADR-000 D-06; TAC-001-07 | T17, T15, T09, T08 | Sonnet + **mandatory Opus review of prompts and reconciliation**; escalate on stream/protocol trouble | `app/src/server/agent/**`, `app/content/prompts/agent-*.md`, `app/src/app/api/cases/[id]/chat/**`, `app/tests/{unit,integration}/agent/**` | Real agent: first message has 4 headings, `record_proposal` called, proposal stored, last part = exact notice; expired-warranty case → stored reject + conflict when agent disagrees; forged client history ignored; two turns + reload → same messages; `lookup_customer_history` scoped to case customer. Commit `Backend:`. **P1b gate after this row** (API-level Manual QA: full happy path via HTTP with real models, transcript saved). | done (35 tests; first message 5–16 s; Opus prompt review done — return prompt and revisions exercised by eval/E2E) |

### P1c — User interface

| Task | Observable outcome | PRD/ADR links | Prerequisites | Owner/model | Editable files | Verification and handoff | Status |
|---|---|---|---|---|---|---|---|
| **T19** Tokens, layout, header | `scripts/tokens-to-css.ts` → `src/app/tokens.css`; Poppins via `next/font`; dark header with white logo, nav, business-date chip; favicon | PRD §9 header; ADR-003 §3.1, §3.7, D-32; design-guidelines; TAC-003-04 | T03 (may start right after P1a, parallel to P1b) | Haiku | `app/scripts/tokens-to-css.ts`, `app/src/app/{layout.tsx,tokens.css,globals.css,icon.*}`, `app/src/components/layout/**`, `app/public/**` | Hex-literal grep test on `src/components` = 0; screenshot of header vs `assets/homepage.png`. Commit `Frontend:`. | done (18 tests) |
| **T20** New case form | Segmented type, reason filter, order lookup on blur/Enter with abort, product radio, prefill + mismatch warnings, date max, counter, photo drop/preview/remove, field errors, kept values | AC-01…AC-10, AC-55; PRD §9.1; ADR-003 §3.2 | T16, T19 | Sonnet | `app/src/components/case-form/**`, `app/src/app/page.tsx`, `app/tests/unit/components/case-form/**` | Component tests: reason cleared on type switch; 9 spaces + 1 char invalid; `.gif` and 10 MB+1 messages. Manual QA screenshots (empty, errors, order found, mismatch). Parallel with T24. Commit `Frontend:`. | done (22 tests; manual QA screenshots) |
| **T21** Processing view + `usePipeline` | Five-row progress list, Ponów / Kontynuuj bez tego kroku, resume on reload, switch on stream start | AC-44, AC-45; PRD §9.2; ADR-003 §3.3, D-31 | T17, T20 | Sonnet | `app/src/components/pipeline-runner/**`, `app/src/app/cases/[id]/page.tsx` (orchestrator merges with T22/T23 mounts), `app/tests/unit/components/pipeline/**` | Manual QA with app started at `STEP_TIMEOUT_MS=50`: failed row → skip → human routing; reload mid-pipeline resumes (TAC-003-03 partial). Commit `Frontend:`. | done (case view: 117 component tests incl. layout; manual QA 1–7 with screenshots) |
| **T22** Case chat | `useChat` keyed by case, stored messages, transport sending only last message or trigger (no user bubble), Markdown without raw HTML, tool lines, proposal cards, system notes, stop, AC-46 retry keeping text, agent-unavailable state | AC-36…AC-40, AC-45, AC-46; PRD §9.3 chat; ADR-003 §3.4, D-30, D-33; TAC-003-06 | T18, T21 | Sonnet | `app/src/components/case-chat/**`, `app/tests/unit/components/chat/**` | Component: `<img onerror>` renders as text; `isRevision` label. Manual QA: real streamed first message, follow-up with tool use, injection message refused. Commit `Frontend:`. | done (case view: 117 component tests incl. layout; manual QA 1–7 with screenshots) |
| **T23** Decision panel, override, facts dialog, closed state | Panel sections 1–8 in order, Jev bars with thresholds and `niska pewność`, Ponów ocenę Jev, image dialog, warnings, proposal history, Popraw dane, confirm, override dialog, closed banner | AC-28, AC-35, AC-38, AC-39, AC-41…AC-43; PRD §9.3 panel; ADR-003 §3.5 | T22 (shared case page), T17 | Sonnet | `app/src/components/decision-panel/**`, `app/tests/unit/components/panel/**` | Component: 9-char reason disables save; current proposal option disabled; closed case disables all mutators. Manual QA: confirm and override flows, facts correction re-runs rules (system note visible). Commit `Frontend:`. | done (case view: 117 component tests incl. layout; manual QA 1–7 with screenshots) |
| **T24** Case list | Table AC-49 columns, newest first, 50/page, status filter in URL, empty state | AC-49; PRD §9.4; ADR-003 §3.6 | T16, T19 | Haiku | `app/src/components/case-list/**`, `app/src/app/cases/page.tsx`, `app/tests/unit/components/case-list/**` | Empty state text exact; open case opens chat, closed read-only (Manual QA). Commit `Frontend:`. **P1c gate after this row** (Manual QA of every screen + Lighthouse a11y ≥ 90 on `/` and `/cases/{id}`, C12). | done (7 tests; manual QA screenshots) |

### P1d — Evaluation, E2E, MVP gate

| Task | Observable outcome | PRD/ADR links | Prerequisites | Owner/model | Editable files | Verification and handoff | Status |
|---|---|---|---|---|---|---|---|
| **T25** Evaluation set | `app/eval/cases.jsonl`: ≥ 30 fixed-label cases + photo-sensitive extras, real order IDs chosen by SQL, every AC-52 item tagged; coverage unit test | AC-51, AC-52; ADR-001 §3.10, D-17; C4 | T10 (DB), T09 (policies), T06 | Order-candidate SQL research: OpenCode GPT-6 Luna (reads DB, returns candidate order IDs + dates). Case authoring: Sonnet. Labels reviewed by orchestrator (Opus) against R/C rules | `app/eval/cases.jsonl`, `app/tests/unit/eval/coverage.test.ts`, `docs/.agent-briefs/research/hsd-copilot-eval-orders.md` | Coverage test red with an empty file, green after; every order ID exists, dates consistent, every photo exists; no label derived from historical `complaints` decisions. Can start in P1b (parallel). Commit `Test:`. | done (44 cases: 31 fixed, 13 photo-sensitive; labels reviewed by Opus) |
| **T26** Evaluation runner + threshold sweep + report | Stage 5 of `npm test`; temp DB copy; sequential real pipeline; Markdown + JSON report per reason/tag, hard-rule accuracy, failures, cost, generation IDs, AC-29 timings (C11); sweep 0.50–0.95 without extra calls | AC-53, AC-54, AC-29; ADR-001 §3.10; TAC-08, TAC-001-10, TAC-001-11 | T25, T18 | Sonnet | `app/eval/run-eval.ts`, `app/eval/lib/**`, `app/tests/unit/eval/sweep.test.ts`, `app/tests/stages.json` (eval stage → required) | Unit: sweep tie → higher threshold; Real: one run on 3 cases (scoped) produces both report files. Commit `Test:`. | done (53 tests; scoped real run E01/E21/E29 3/3, first token p95 11.7 s, USD 0.004) |
| **T27** Playwright E2E suite | Real-stack E2E for PRD flows 4.1, 4.3, 4.7, 4.9, 4.10 (lowered timeout instance), form errors, 5-photo upload variety, reload states | ADR-000 §10 key scenarios; ADR-003 §8 E2E rows; TAC-003-03 | T24, T23 | Sonnet (QA role, ad hoc) | `app/tests/e2e/**`, `app/playwright.config.ts`, `app/tests/stages.json` (e2e → required) | Asserts structure, rule values and state transitions only, never photo content. Two servers: normal and `STEP_TIMEOUT_MS=50` on another port. Commit `Test:`. | todo |
| **T28** MVP gate | Full `npm test` green; thresholds tuned and written to `app/.env.example` with report link; committed report meets AC-54 + AC-29; Manual QA of all PRD Phase 1 flows with screenshots; TAC-03 build-output key search; independent review; PR | Phase 1 AC-01…AC-57; all Phase 1 TACs | T25–T27 | Orchestrator (Opus) + independent Opus reviewer + **human acceptance** | `app/.env.example`, `app/eval/reports/<chosen>.{md,json}`, plan Status | If AC-54 fails: analyse failures by layer (rules / Jev / agent), fix prompts or thresholds in a new row, re-run; never relabel cases to pass. Commit `Test:` / `Docs:`; PR P1d. | todo |

### P2 — Analytics chat (starts only after T28 accepted)

| Task | Observable outcome | PRD/ADR links | Prerequisites | Owner/model | Editable files | Verification and handoff | Status |
|---|---|---|---|---|---|---|---|
| **T29** SQL guard + period resolver | Pure guard (comments, single statement, SELECT/WITH, keyword deny, LIMIT wrap); `resolve_period` kinds in `domain/dates` | AC-59, AC-61; ADR-004 §3.2, D-42 | T28 | Haiku (guard) — fully specified tests | `app/src/server/analytics/sql-guard/**`, `app/src/domain/dates/periods.ts`, `app/tests/unit/analytics/**` | ADR-004 §8 guard rows incl. `;` in a string literal; last_quarter @ 2026-07-01 → 2026-04-01..06-30. Commit `Backend:`. | todo |
| **T30** Read-only executor, views, audit log | Worker thread with read-only connection, `query_only`, authorizer allow-list hiding `image_jpeg` and the audit log; timeout + worker restart; migration `002-analytics.sql` (views, sessions, messages, audit) | AC-61, AC-62, AC-64; ADR-004 §3.3–§3.5, D-40, D-41; TAC-004-01…03 | T29, T02c facts | Sonnet; escalate if authorizer API differs | `app/src/server/analytics/executor/**`, `app/src/server/db/migrations/002-analytics.sql`, `app/src/server/db/repositories/analytics*.ts`, `app/tests/integration/analytics/**` | `DELETE` through bypass denied, counts unchanged; 10^9 CTE → timeout 5 s ± 0.5 s and `/api/meta` answers < 200 ms meanwhile; 4 statuses → 4 audit rows. Commit `Backend:`. | todo |
| **T31** Analytics agent + route | Tools `get_schema`, `resolve_period`, `run_sql` with per-turn attempt counter; `data-table` parts; `POST /api/analytics/chat`, `GET /api/analytics/sessions/{id}`; schema description + existence test | AC-58…AC-60, AC-63, AC-64; ADR-004 §3.1, §3.4, §5, D-43 | T30 | Sonnet + Opus prompt review | `app/src/server/analytics/agent/**`, `app/content/prompts/analytics*.md`, `app/src/app/api/analytics/**`, `app/tests/{unit,integration}/analytics/agent/**` | Unit counter: 4th failure → `limit_reached`. Real model: "ostatnio" question → clarifying question and 0 audit rows. Commit `Backend:`. | todo |
| **T32** Analytics page | `/analytics` full-width chat, example questions, table with "Pokazano X z Y wierszy", "Pokaż więcej", collapsed "Pokaż SQL", Nowa rozmowa, nav link | AC-58, AC-60; PRD §9.5 | T31 | Sonnet | `app/src/app/analytics/**`, `app/src/components/analytics/**`, header nav entry (orchestrator applies), `app/tests/unit/components/analytics/**` | TAC-004-04 component test; Manual QA with both PRD example questions. Commit `Frontend:`. | todo |
| **T33** P2 E2E + gate | E2E: clarifying question, PRD example questions (SQL equals audit log), correction limit live; full `npm test`; review; PR | ADR-004 §8 E2E rows; TAC-004-05 | T32 | Sonnet (tests) + orchestrator gate | `app/tests/e2e/analytics/**`, `app/tests/stages.json` | Gate as Section 6. | todo |

### P3 — Override statistics

| Task | Observable outcome | PRD/ADR links | Prerequisites | Owner/model | Editable files | Verification and handoff | Status |
|---|---|---|---|---|---|---|---|
| **T34** Stats API + page | `GET /api/stats` fixed SQL over `app_v_overrides`; `/stats` summary + 5 tables; empty state; nav link | AC-65; PRD §4.13, §9.6; ADR-004 §3.6 | T33 (views exist from T30) | Haiku (API) → Sonnet if UI review fails | `app/src/app/api/stats/**`, `app/src/app/stats/**`, `app/src/components/stats/**`, `app/tests/{integration,unit}/stats/**` | 3 closed cases (2 ai, 1 human) → 3/2/1, 33.3%, correct pair; empty state text exact. Commit `Backend:`/`Frontend:`. | todo |
| **T35** P3 gate + plan close-out | Full `npm test`; Manual QA of `/stats`; review; PR; after merge of all PRs: delete plan + briefs | DoD (Section 6) | T34 | Orchestrator + human | `docs/plans/hsd-copilot-implementation-plan.md`, `docs/.agent-briefs/**` (deletion) | DoD checklist all true. Commit `Docs:`. | todo |

---

## 8. Critical path, parallelism, hotspots, failure handling

**Critical path:** T01 → T02 → T03 → T04 → T05 → T07 → T08 → T16 → T17 → T18 → T21 → T22 → T23 → T27 → T28 (then P2 T29 → T30 → T31 → T32 → T33, P3 T34 → T35). T06 sits between T05 and T07; T10, T11, T12 must finish before T16.

**Safe parallel windows (disjoint files, independent inputs — every worker is told who runs beside it):**
- T02a ‖ T02b ‖ T02c (research only).
- After T05: T06 ‖ T11 ‖ T12; then T09 ‖ T10 ‖ T07 (T10 needs T11).
- In P1b: T14 ‖ T15; T19 ‖ T13–T18 (frontend shell has no API dependency); T25 ‖ T16–T18.
- In P1c: T20 ‖ T24.
- Everything else is serial.

**Shared-file hotspots (serialized; only the named owner or the orchestrator edits):**

| File | Owner | Rule |
|---|---|---|
| `app/package.json`, `app/package-lock.json` | T03/T04, then orchestrator | Workers list needed deps in the hand-off; the orchestrator installs serially and commits the lockfile alone |
| `app/src/domain/types/**` | T05, then orchestrator | Contract changes need an orchestrator decision and a note to dependent rows |
| `app/src/lib/messages-pl.ts` | T11, then orchestrator | Workers propose new keys; orchestrator appends |
| `app/src/server/db/migrations/*` | T10 (001), T30 (002) | Never edit an applied migration; new file instead |
| `app/tests/stages.json`, `vitest.config.ts`, `playwright.config.ts`, `eslint.config.*` | T04, then orchestrator | — |
| `app/src/app/cases/[id]/page.tsx`, header nav | Orchestrator integrates T21–T23, T32, T34 mounts | — |
| `app/.env.example` | T03, T28 | — |

**Worktrees:** not planned. One checkout with disjoint files. If two rows ever must edit the same file in parallel, the orchestrator asks the human for a worktree (settings require approval), and removes it with `git worktree remove` + `git worktree prune` afterwards.

**Failure and rollback:**
- A worker diff that fails review is discarded with `git restore -- <listed files>` (no `reset --hard`, denied by settings); the row returns to `brief` with a corrected brief.
- A committed task that breaks a later gate: `git revert <commit>` on the phase branch, row reopened.
- Upstream outage (OpenRouter 5xx/429/402): pause; the step tests are real by design (D-09), so no mock fallback. A 402 (credits) is escalated to the human immediately.
- Jev endpoint gone or `experimental_evaluate` broken: switch `JevClient` to the direct `POST /api/alpha/decisions` implementation (D-13, allowed by ADR) — new row, Opus.
- Eval below AC-54: diagnosis row per failing layer; thresholds may only move per the ADR-001 sweep rule.
- Never weaken, skip or delete a test to pass a gate (AGENTS.md).

**Smaller fallback if time, tools or model access run out (in order):**
1. Drop P3, then P2 (ADR-004 is explicitly later scope).
2. Within Phase 1, keep the "walking skeleton" first: T05–T08, T10–T14, T16–T18, T20–T23 happy path + confirm/override; defer T24 (case list), fact correction UI, Jev re-run button, Lighthouse — each deferral listed in the PR as unmet ACs, never hidden.
3. If OpenCode/Luna is unavailable → research goes to Haiku subagents. If subagents are unavailable → the orchestrator executes the matrix sequentially.
4. If OpenRouter or Jev access is lost entirely, execution stops: D-09 forbids a mocked substitute.

---

## 9. Execution protocol (after approval)

1. **Issues:** `gh repo edit lukaszsowa1/jsystems-claude-code-2026-12 --enable-issues`, then one `gh issue create` per row (title `T05 Domain types and dates`, body = row cells + links), labels `enhancement`/`documentation`; IDs written into the Task column and the session task list.
2. **Brief per row, just before dispatch:** `docs/.agent-briefs/hsd-copilot-T<NN>-<slug>.md` containing: goal and observable outcome; exact editable files and read-only files; concurrent rows and their files; relevant excerpts of contracts (types, endpoint shapes, policy table) and predecessor outputs; ordered TDD steps; test inputs and expected results; commands to run (`npm test -- <filter>`, `npm run lint`, `npm run typecheck`); documentation lookup order; the rule that the worker reports contradictions and observed results and never changes scope, commits or accepts its own work.
3. **Dispatch:** Claude workers via the `Agent` tool with `model` set per row; OpenCode workers per Section 5.1. The brief is committed with the plan Status update (`Docs:`), logs stay ignored.
4. **Acceptance:** orchestrator reads the full diff, checks that only listed files changed, re-runs the scoped command and lint/typecheck, then stages named paths and commits; Status → `done`, issue closed with the commit SHA.
5. **Phase gate:** Section 6; push and PR only after explicit human approval each time.

---

## 10. Unresolved decisions for the human

1. **Approve ADR-005 contents** (C2, C3, C8, C10–C14, C19) — written in T01; T03 does not start without it.
2. **Cost cap per full `npm test`** (C21) — proposal: pause and ask if one gate run exceeds USD 5 or the plan's cumulative model cost exceeds USD 60.
3. **Vision model** — keep `openai/gpt-6-luna` if the T04 preflight proves image input; otherwise name a replacement.
4. **Lighthouse download** at the P1c gate (`npx lighthouse`), approval at that time.
5. **Merge timing** — whether phase PRs are merged as they come (recommended; stacked branches are rebased) or held until P1d.

**First bounded task:** **T01** — write ADR-005 (Proposed), narrow `.gitignore`, add `opencode.json` (Context7 MCP + permissions, verified with one free-model call), enable issues and create T01–T35. Done when the four checks in its row pass and the human approves ADR-005.

**Review gate for this plan:** the human reviews Sections 4, 7 and 10 and replies "approve" (optionally with changes). Until then no issue is created, no agent is launched and no code is written.

## Gate log

- **P1a (2026-12-04, `feat/p1a-foundation` at 484d3e6):** full `npm test` OK, vitest 274 passed / 0 failed / 0 skipped, domain coverage 99.28 % statements / 98.67 % branches, cost USD 0.000022 (ledger `tests/.ledger/2026-12-04T09-18-26-637Z.jsonl`, real vision/agent/Jev generation IDs). `npm run build` exit 0; `next start` ready in 479 ms, `/` serves `lang="pl"` with the business-date chip. Independent Opus review: no blocker or major; 3 minor findings fixed test-first in 9bf997d (committed on `feat/p1b-pipeline-api`, to be carried into the P1a PR). T19 (P1c row) was delivered early on this branch. Push/PR awaits human approval.
- **P1b (2026-12-04, `feat/p1b-pipeline-api` at caf9670):** full `npm test` OK, vitest 501 passed / 0 failed / 0 skipped, cost USD 0.0069 for 29 real calls (14 vision, 8 agent, 7 Jev; ledger `tests/.ledger/2026-12-04T10-06-19-821Z.jsonl`). HTTP check of the T16 routes on `next start` recorded in the T16 row; build has no warnings after 82d931f. T20 and T24 (P1c rows) were delivered early on this branch. Independent review pending at the time of this entry.
- **P1b review (2026-12-04):** independent Opus review found 3 major + 4 minor defects (chat writes on closed cases, unescaped customer text in the Jev state, confirm of an outdated proposal, late step results, stuck `running`, concurrent chat turns, forgeable system events); all fixed test-first in b817779. Re-run of the full `npm test` at b817779 (branch also carries the early P1c UI rows T19–T24): 619 passed / 0 failed / 0 skipped, cost USD 0.0088 (ledger `tests/.ledger/2026-12-04T13-21-53-797Z.jsonl`). P1a pushed as `feat/p1a-foundation`; PR creation via `gh` is refused by the token (HTTP 403), so the human opens PRs from the compare links.
