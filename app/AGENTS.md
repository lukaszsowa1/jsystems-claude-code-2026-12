# App Guidelines (Hardware Service Decision Copilot)

Scope: everything under `app/`. Repository-wide rules are in the root `AGENTS.md`; product in `../docs/PRD.md`, architecture in `../docs/ADR/` (000 main, 005 delivery and verification).

## Stack
Next.js 16 App Router (Turbopack), TypeScript strict, React 19, Tailwind CSS 4, Vercel AI SDK 7 + `@openrouter/ai-sdk-provider`, sharp, `node:sqlite`, Zod 4, Vitest 5, Playwright. npm only (no pnpm). Node 24.

## Layout (ADR-000 section 3)
- `src/app/` pages and route handlers only (thin). Route handlers using DB, sharp or OpenRouter export `runtime = 'nodejs'`.
- `src/domain/` pure TypeScript, no I/O; imports nothing but `zod` and relative modules inside `domain/`.
- `src/server/` I/O services (db, images, openrouter, jev, agent, pipeline, telemetry, config).
- `src/components/`, `src/lib/` UI and shared helpers; client components never import `@/server/*` (lint enforces it).
- `content/` policies and prompts, `eval/` evaluation set and runner, `tests/` (unit, integration, e2e, preflight), `scripts/`, `data/` (gitignored).

## Commands (verified)
- `npm run dev` / `npm run build` / `npm start` (Next.js).
- `npm run lint` (`eslint .`), `npm run typecheck` (`tsc --noEmit`).
- `npm test` is the ONE test command: real-endpoint preflight, lint, typecheck, vitest, then e2e and eval once their phase is reached (`tests/stages.json`).
- `npm test -- <filter>` runs preflight, lint, typecheck and only the matching vitest files; the summary says FILTERED RUN and it is not verification.
- Never add `test:unit`, `test:e2e`, `eval` or similar scripts (ADR-000 D-09).

## Rules
- No LLM/Jev test doubles of any kind (ADR-000 D-09, TAC-01a; `tests/unit/meta/no-model-doubles.test.ts` enforces it). Tests call the real OpenRouter and Jev endpoints.
- Scoped real runs per task, a full `npm test` at each delivery-phase gate (ADR-005 D-50). Cost is printed per run; stop and ask above USD 5 (D-55).
- Every real model call is recorded with `recordModelCall` (`src/server/telemetry/model-ledger.ts`).
- TypeScript scripts run with `tsx` (path aliases), not plain `node`.
- Never print or commit `OPENROUTER_API_KEY`; secrets live only in `.env.local` (gitignored). `.env.example` lists every variable.
- Next.js 16: `params` are async Promises; no `next lint`; Cache Components stay disabled.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
