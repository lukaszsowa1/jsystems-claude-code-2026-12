# Brief T02a — AI SDK 7, OpenRouter provider, Jev Decisions API
## Rules
- You are a research worker for plan docs/plans/hsd-copilot-implementation-plan.md (task T02). Two other OpenCode workers run in parallel on other libraries; do not cover their topics.
- Look up facts with the context7 MCP tools first (resolve-library-id, then query-docs, one concept per query), then `npm view <pkg> version` / tool --help. Web search only as a last resort, official vendor pages only.
- Do not edit any file except the single output file named below. Do not run git, npm install or rm.
- For each item report: VERIFIED fact (exact import path, function/option names, minimal TypeScript snippet), the Context7 library ID and the npm version it applies to, and DIFFERS FROM ADR if the ADR wording is wrong. Report contradictions; do not resolve them. Keep the output under 400 lines.

Output file: docs/.agent-briefs/research/hsd-copilot-T02a-ai-sdk.md

Context: Next.js 16 app, npm, Node 24. ADRs: docs/ADR/000-main-architecture.md §2, docs/ADR/001-decision-pipeline.md §2-3.8, docs/ADR/003-frontend.md §3.4.

Verify for the latest npm versions of `ai`, `@ai-sdk/react`, `@openrouter/ai-sdk-provider`:
1. Latest versions (npm view). Does `ai` >= 7.0.103 exist and export `experimental_evaluate`?
2. `generateText` with `Output.object({ schema })` (Zod 4) incl. image input part (data URL / Uint8Array, mediaType) and `abortSignal`.
3. `streamText` with `tools` (`tool({ description, inputSchema, execute })`), `stopWhen` and the step-count helper name (isStepCount vs stepCountIs), `providerOptions.openrouter.reasoning` ({effort, exclude}).
4. UI message streams on the server: `createUIMessageStream`, `createUIMessageStreamResponse`, writing custom data parts (`data-proposal`), merging a streamText result, `onFinish` with the final UIMessage list, `toUIMessageStreamResponse`; how to persist messages; `convertToModelMessages` name.
5. Client `useChat` (@ai-sdk/react): `DefaultChatTransport` with `prepareSendMessagesRequest`, initial messages option name, `id`, `status`, `error`, `regenerate`, `stop`, typed data parts; HOW to trigger an assistant response with NO user message bubble (e.g. sendMessage with no text? regenerate? custom body).
6. OpenRouter provider: `createOpenRouter({ apiKey })`, `.chat(modelId)`, `decisionModel()` exact API; `experimental_evaluate` call signature for Jev with boolean and choice questions, how state + image are passed, the result shape (probability, choice, probabilities), `providerMetadata.openrouter.answers[id].confidence`, request id / generation id, cost, served model snapshot. Also the raw HTTP `POST https://openrouter.ai/api/alpha/decisions` request/response as fallback.
7. Error classes for HTTP status (APICallError.statusCode), how timeouts surface.
