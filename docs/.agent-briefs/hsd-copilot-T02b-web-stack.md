# Brief T02b — Next.js 16, Tailwind 4, react-markdown, Vitest, Playwright, ESLint
## Rules
- You are a research worker for plan docs/plans/hsd-copilot-implementation-plan.md (task T02). Two other OpenCode workers run in parallel on other libraries; do not cover their topics.
- Look up facts with the context7 MCP tools first (resolve-library-id, then query-docs, one concept per query), then `npm view <pkg> version` / tool --help. Web search only as a last resort, official vendor pages only.
- Do not edit any file except the single output file named below. Do not run git, npm install or rm.
- For each item report: VERIFIED fact (exact import path, function/option names, minimal TypeScript snippet), the Context7 library ID and the npm version it applies to, and DIFFERS FROM ADR if the ADR wording is wrong. Report contradictions; do not resolve them. Keep the output under 400 lines.

Output file: docs/.agent-briefs/research/hsd-copilot-T02b-web-stack.md

Context: docs/ADR/000-main-architecture.md §2-§4, §10; docs/ADR/003-frontend.md. Windows Server 2025, PowerShell 7, npm 11, Node 24.22.

Verify (latest npm versions via npm view):
1. `create-next-app` latest: non-interactive flags for TypeScript, App Router, src dir, Tailwind, ESLint, npm, import alias, no turbopack prompt; does it refuse a directory containing README.md?
2. Next.js 16: route handler `export const runtime = 'nodejs'`, dynamic route params signature (params is a Promise?), `serverExternalPackages` needed for sharp / node:sqlite, `next/font/google` Poppins weights, `next build` + `next start`, ESLint integration status in Next 16 (is `next lint` removed?).
3. Tailwind CSS 4 with Next: `@import "tailwindcss"`, `@theme` variables, postcss plugin package name.
4. react-markdown latest: raw HTML disabled by default? link component override.
5. Vitest latest major: config for node environment + jsdom/happy-dom for components, globalSetup, `--coverage` provider package, filtering CLI args.
6. @playwright/test latest: webServer config with env and multiple servers, setInputFiles.
7. ESLint flat config with Next 16: plugin for import/no-cycle compatible with flat config (eslint-plugin-import-x?), no-restricted-imports pattern to forbid `@/server/*` in client components.
8. `tsx` latest version; OR whether Node 24.22 native type stripping can run a .ts script that imports other .ts files with path aliases (no).
9. @testing-library/react + jest-dom setup for Vitest.
