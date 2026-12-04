# Brief T02c — node:sqlite, sharp, worker_threads
## Rules
- You are a research worker for plan docs/plans/hsd-copilot-implementation-plan.md (task T02). Two other OpenCode workers run in parallel on other libraries; do not cover their topics.
- Look up facts with the context7 MCP tools first (resolve-library-id, then query-docs, one concept per query), then `npm view <pkg> version` / tool --help. Web search only as a last resort, official vendor pages only.
- Do not edit any file except the single output file named below. Do not run git, npm install or rm.
- For each item report: VERIFIED fact (exact import path, function/option names, minimal TypeScript snippet), the Context7 library ID and the npm version it applies to, and DIFFERS FROM ADR if the ADR wording is wrong. Report contradictions; do not resolve them. Keep the output under 400 lines.

Output file: docs/.agent-briefs/research/hsd-copilot-T02c-node.md

Context: docs/ADR/002-data-persistence.md, docs/ADR/004-analytics.md §3.3, docs/ADR/001-decision-pipeline.md §3.2. Node v24.22.1 is installed — you MAY run `node -e` snippets to verify behaviour live against a temporary in-memory database (`:memory:`) only.

Verify:
1. `node:sqlite` DatabaseSync constructor options (readOnly / open / enableForeignKeyConstraints names), `prepare().run/get/all` return types (BigInt? lastInsertRowid), named vs positional params, `exec`, BLOB binding with Buffer/Uint8Array, `setAuthorizer` callback signature and the action-code constants (where exported: `sqlite.constants`?) and return values (SQLITE_OK / DENY / IGNORE). Run a node -e test of setAuthorizer denying a DELETE and denying READ of one column.
2. Whether node:sqlite prints an ExperimentalWarning in Node 24.22 and how to suppress it for tests (we require zero warnings).
3. sharp latest: `sharp(buf).rotate()` vs `.autoOrient()`, `resize({ width, height, fit: 'inside', withoutEnlargement: true })`, `.jpeg({ quality })`, metadata stripping default, `.metadata()`, `toBuffer({ resolveWithObject: true })`. Does sharp install prebuilt binaries on Windows x64 with npm 11 without build tools?
4. worker_threads: running a DatabaseSync inside a Worker, `worker.terminate()` while a synchronous query runs.
