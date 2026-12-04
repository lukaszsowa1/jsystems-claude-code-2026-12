# Brief T03 + T04 — Next.js scaffold and the `npm test` harness

Plan: [docs/plans/hsd-copilot-implementation-plan.md](../plans/hsd-copilot-implementation-plan.md) rows T03 and T04. Run T03 first, then T04, in this order. **No other worker runs concurrently.**

You are a worker. You edit only the files listed below, you never run `git add/commit/switch/stash/reset/checkout`, and you never accept your own work: you return a hand-off report (format at the end). If something in this brief contradicts the ADRs or reality, report it; do not change scope.

## Read first (authoritative, do not re-derive)
- `AGENTS.md` (repository rules), `docs/ADR/000-main-architecture.md` §2, §3 (layout), §4 (module rules), §7 (env vars), §10 (testing: "One test command", TAC-01, TAC-01a, TAC-03, TAC-07, TAC-09), `docs/ADR/005-delivery-and-verification.md` (all of it: D-50, D-51, D-55, D-56, D-58 are binding).
- Verified library facts: `docs/.agent-briefs/research/hsd-copilot-T02a-ai-sdk.md`, `...-T02b-web-stack.md`. Use them instead of memory. For anything not covered: Context7 MCP (`resolve-library-id` → `query-docs`), then `<tool> --help`, web search last.
- Do **not** read `course-materials/` except `course-materials/exercise-data/**` if needed.

## Environment facts
Windows Server, Node v24.22.1, npm 11.19.1. Your Bash tool is Git Bash; `rm` is denied by settings — use `mv` into the scratch directory if you must move something out of the way. `OPENROUTER_API_KEY` is already set in the process environment: **never print it, never write it to any file**, do not create `.env.local` (Next.js reads `process.env`). Scratch directory for temporary files: `C:/Users/labuser/AppData/Local/Temp/claude/s/489357074931/scratchpad`.

## T03 — scaffold

1. `create-next-app@16.5.0` refuses `app/` because it contains `README.md`. Run it in the scratch dir:
   `npx create-next-app@16.5.0 hsd-app --yes --ts --app --src-dir --tailwind --eslint --use-npm --import-alias "@/*"` (keep Turbopack default). Then move every generated file/folder (including dotfiles, `node_modules` excluded — reinstall instead) into `app/`, **keeping the existing `app/README.md`** (do not overwrite it; discard the generated README). Run `npm install` in `app/`.
2. Install runtime deps (exact latest-at-research versions, caret ranges are fine; the lockfile pins):
   `ai@7.1.0 @ai-sdk/react@4.0.195 @openrouter/ai-sdk-provider@3.1.0 zod@4 sharp@0.35.6 react-markdown@10.1.0`
   Dev deps: `vitest@5.1.2 @vitest/coverage-v8@5.1.2 jsdom@31.0.1 @testing-library/react@16.3.3 @testing-library/dom@10.4.2 @testing-library/jest-dom@8.0.0 @playwright/test@1.65.2 tsx@4.23.15 eslint-plugin-import-x@4.19.0`.
   Keep whatever `typescript` / `eslint` / `react` versions create-next-app chose if `npm run build` works with them; report them.
3. `app/.env.example`: every variable of ADR-000 §7 with the defaults shown there, one comment line each, `OPENROUTER_API_KEY=` empty. (The orchestrator removes the root `.env.example` with git.)
4. `app/next.config.ts`: keep minimal; do not enable Cache Components; add `serverExternalPackages` only if the build proves it is needed.
5. Replace the generated `src/app/page.tsx` with a minimal Polish placeholder (`<main><h1>Hardware Service Decision Copilot</h1><p>Aplikacja w budowie.</p></main>`), set `<html lang="pl">` and the title `Hardware Service Decision Copilot` in `layout.tsx`. Leave design work to T19 (do not add tokens/fonts now; you may remove the generated Geist font usage).
6. `app/AGENTS.md` (short, < 60 lines): stack, folder layout (ADR-000 §3), the real commands you verified (`npm run dev`, `npm run build`, `npm start`, `npm run lint`, `npm run typecheck`, `npm test`, `npm test -- <filter>`), the rule "no LLM/Jev test doubles (ADR-000 D-09), scoped real runs per task and full run at gates (ADR-005 D-50)", "domain/ is pure", "client components never import `@/server/*`", "TypeScript scripts run with tsx". `app/CLAUDE.md` containing only `@AGENTS.md`.
7. Evidence: `npm run build` succeeds; `npm run dev` serves `/` with HTTP 200 (start it in the background, curl `http://localhost:3000/`, then stop it). Record both separately.

## T04 — test harness

Files (create): `app/scripts/test-runner.ts`, `app/tests/stages.json`, `app/tests/preflight/preflight.ts` (logic), `app/tests/preflight/global-setup.ts` (Vitest globalSetup wrapper), `app/tests/setup/jest-dom.ts`, `app/tests/unit/meta/no-model-doubles.test.ts`, `app/tests/unit/meta/stages.test.ts`, `app/src/server/telemetry/model-ledger.ts`, `app/vitest.config.ts`, `app/playwright.config.ts`, `app/tests/e2e/.gitkeep`; edit `app/eslint.config.mjs` (or the generated name), `app/package.json` (scripts), `app/tsconfig.json` if needed, `app/.gitignore` (add `tests/.ledger/`, `eval/reports/*` except committed ones later, `data/`, `test-results/`, `playwright-report/`).

1. **package.json scripts:** `dev`, `build`, `start` (as generated), `lint` = `eslint .`, `typecheck` = `tsc --noEmit`, `test` = `tsx scripts/test-runner.ts`. No other test scripts (D-09: no `test:unit`, `test:e2e`, `eval`).
2. **`tests/stages.json`** (D-51):
   ```json
   { "currentPhase": "P1a",
     "phaseOrder": ["P1a", "P1b", "P1c", "P1d", "P2", "P3"],
     "stages": [
       { "name": "preflight", "requiredFrom": "P1a" },
       { "name": "lint", "requiredFrom": "P1a" },
       { "name": "typecheck", "requiredFrom": "P1a" },
       { "name": "vitest", "requiredFrom": "P1a" },
       { "name": "e2e", "requiredFrom": "P1c" },
       { "name": "eval", "requiredFrom": "P1d" } ] }
   ```
3. **`scripts/test-runner.ts`** — order and behaviour of ADR-000 §10 "One test command":
   - Parse `process.argv.slice(2)` as the filter. Always run **preflight first** (real calls). On failure print exactly `Testy wymagają działających prawdziwych endpointów OpenRouter i Jev` plus the reason, exit 1.
   - Then `lint`, then `typecheck`, then `vitest run` (with the filter args if given; with `--coverage` on a full run), stop at the first failure.
   - Full run only (no filter): `e2e` = `npx playwright test`, `eval` = `tsx eval/run-eval.ts` — each only if its `requiredFrom` phase ≤ `currentPhase`; otherwise print `not built (required from <phase>)` and do not count it as skipped.
   - Set `PREFLIGHT_OK=1` and `MODEL_LEDGER_FILE=tests/.ledger/<timestamp>.jsonl` in the env of child processes.
   - Use Vitest's JSON reporter (`--reporter=default --reporter=json --outputFile=...` in the ledger dir) to count passed/failed/skipped tests. Summary at the end: per stage status + duration, test counts, **skipped count (must be 0 on a full run; non-zero skipped fails a full run)**, total model cost (sum of ledger `costUsd`), and the list of ledger generation IDs by kind. A filtered run prints `FILTERED RUN — nie jest weryfikacją (ADR-000 §10)` in the summary. Print a warning line if total cost > USD 5 (D-55).
   - Spawn child processes with `shell: true` so `npx` works on Windows.
4. **`src/server/telemetry/model-ledger.ts`:** `recordModelCall({ kind: 'vision' | 'agent' | 'jev' | 'analytics', requestId, model, costUsd?, durationMs? })` appends one JSON line to `process.env.MODEL_LEDGER_FILE` when set (create the directory), no-op otherwise. Pure Node `fs`, synchronous append is fine. T13/T14/T18 will call it.
5. **Preflight (`tests/preflight/preflight.ts`)**: export `runPreflight(): Promise<PreflightResult>`:
   - Check `OPENROUTER_API_KEY` is set (never print it).
   - Model IDs from env with ADR-000 §7 defaults (`LLM_MODEL` default `openai/gpt-6-luna`; `VISION_MODEL`/`AGENT_MODEL` default to `LLM_MODEL`; `JEV_MODEL` default `typesafe/jev-1.13`). (T11 will later move config into `src/server/config`; keep this self-contained for now.)
   - Three real calls with `createOpenRouter({ apiKey })` (no custom `fetch`):
     a. vision: `generateText` with a tiny JPEG made with sharp (64×64 solid grey) as `{ type: 'file', mediaType: 'image/jpeg', data }` and the prompt "Odpowiedz jednym słowem: jaki kolor ma obraz?"
     b. agent: `generateText` "Odpowiedz: OK".
     c. Jev: `experimental_decide` (ADR-005 D-56) with `openrouter.decisionModel(JEV_MODEL)`, state `'Klient prosi o zwrot pieniędzy za słuchawki.'`, one boolean question `{ requests_refund: { type: 'boolean', instructions: 'Czy klient prosi o zwrot pieniędzy?' } }`.
   - Each call has a 60 s abort signal. Record each in the ledger (`kind`, `response.id`, `response.modelId`, cost from `providerMetadata.openrouter.usage.cost` when present). Print the IDs and served model snapshots. Throw with a clear reason on any failure. If the vision call fails because the model has no image input, say so explicitly (plan C17).
   - `global-setup.ts`: Vitest globalSetup that runs `runPreflight()` only when `PREFLIGHT_OK` is not set, so `npx vitest` directly still enforces it.
6. **`vitest.config.ts`:** `environment: 'node'`, `globalSetup: ['./tests/preflight/global-setup.ts']`, `setupFiles: ['./tests/setup/jest-dom.ts']` (jest-dom import must be harmless in node env — use `@testing-library/jest-dom/vitest`), `include: ['tests/unit/**/*.test.ts?(x)', 'tests/integration/**/*.test.ts?(x)']`, path alias `@` → `src` (use `resolve.alias` or the tsconfig paths plugin if Context7 shows a built-in option), `testTimeout` 120000 for integration (real models), coverage provider v8 with `include: ['src/domain/**']` and thresholds lines/branches/functions/statements 95 (TAC-02). Component tests will use the `// @vitest-environment jsdom` pragma.
7. **`playwright.config.ts`:** `testDir: 'tests/e2e'`, baseURL `http://localhost:3100`, `webServer` running `npm run build && npm start -- -p 3100` with `reuseExistingServer: false`, timeout 180 s, chromium only, screenshots on. (T27 extends it.)
8. **ESLint:** flat config per T02b §7: Next core-web-vitals + typescript configs, `import-x` with rule `import-x/no-cycle: 'error'` on `src/**`, `no-restricted-imports` forbidding `@/server/*` and relative paths into `server/` from `src/components/**` and `src/lib/**`, and forbidding anything outside `domain/` except `zod` from `src/domain/**` (ADR-000 §4: domain imports nothing but Zod). Ignore `.next`, `coverage`, `playwright-report`, `test-results`, `tests/.ledger`.
9. **TAC-01a test (`tests/unit/meta/no-model-doubles.test.ts`)** scanning `src/**`, `tests/**`, `eval/**`, `scripts/**` and `package.json` text: fail on `vi.mock(`/`jest.mock(` whose path contains `server/openrouter`, `server/jev`, `server/image-analysis` or `server/agent`; on dependencies `msw`, `nock`; on `MockAgent`; on a `fetch:` option passed to `createOpenRouter(`; on folders named `__fixtures__`/`recordings` under `tests`. **Red evidence required:** create a temporary file `app/tests/unit/meta/__planted.test.ts` containing `vi.mock('@/server/openrouter')`, show the test failing, then move the planted file to the scratch dir and show it passing. The scanner must exclude its own file from matching.
10. **`tests/unit/meta/stages.test.ts`:** validates `stages.json` (phases known, `currentPhase` in `phaseOrder`, stage names unique).

## Verification you run and paste in the hand-off
- `npm run lint`, `npm run typecheck`, `npm run build` (each: exit code + last lines).
- `npm test` full run: paste the summary (preflight IDs and snapshots, stage list, test counts, skipped = 0, cost). Real calls cost cents; that is expected.
- `npm test -- meta` filtered run summary.
- Red→green evidence for item 9.
- `npm run dev` + HTTP 200 on `/`.

## Hand-off report (your final message)
1. Files created/changed (list). 2. Exact commands run with exit codes and the key output lines above. 3. Versions installed (`npm ls --depth=0`). 4. Contradictions or deviations from this brief and why. 5. Dependencies you wanted but did not add. Do not commit.
