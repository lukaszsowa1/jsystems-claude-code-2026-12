# T02a research — AI SDK, OpenRouter provider, Jev Decisions API

Verified 2026-12-04. Package versions were queried with `npm view <pkg> version`; docs were resolved/queried with Context7 before package metadata checks. “Current” below means latest npm version observed on that date, not the ADR’s 2026-12-03 version snapshot.

## Package/version baseline

| Package | Latest npm version | Context7 library ID used |
|---|---:|---|
| `ai` | `7.1.0` | `/vercel/ai` |
| `@ai-sdk/react` | `4.0.195` | `/vercel/ai` (AI SDK docs include the React UI API) |
| `@openrouter/ai-sdk-provider` | `3.1.0` | `/openrouterteam/ai-sdk-provider` |
| OpenRouter Decisions API | n/a | `/websites/openrouter_ai` |
| TypeSafe Jev | model `typesafe/jev-1.13` | `/typesafe-docs/typesafeai` |

The ADR references `/websites/ai-sdk_dev` and `/websites/ai-sdk_dev_ai-sdk-ui`; the resolved current docs ID used for AI SDK queries was `/vercel/ai`. OpenRouter endpoint docs were queried at `/websites/openrouter_ai`.

## 1. `experimental_evaluate` and AI SDK version

**VERIFIED:** `ai@7.0.103` exists (`npm view ai@7.0.103 version` returned `7.0.103`) and its official tagged source exports `experimental_evaluate` from the `ai` package:

```ts
import { experimental_evaluate } from 'ai';
```

At that tag, `packages/ai/src/index.ts` re-exports `./evaluate`; `packages/ai/src/evaluate/index.ts` exports `evaluate as experimental_evaluate`.

**Current latest differs:** `ai@7.1.0` exports the Decisions API as `experimental_decide`, not `experimental_evaluate` in its root barrel (`./decide` replaces `./evaluate`). Current Context7 `/vercel/ai` docs likewise document `experimental_decide`.

```ts
import { experimental_decide } from 'ai';
```

**DIFFERS FROM ADR:** ADR-001 §2–3.6 and D-13 say `experimental_evaluate` and require `ai >= 7.0.103`. That is true for the named 7.0.103 minimum, but not for current latest `ai@7.1.0`; the call/import name changed. Pinning 7.0.103 retains the old name; selecting latest requires the current name/API. This is a versioned API contradiction, not a silent correction.

## 2. Structured image analysis: `generateText`, `Output.object`, abort

**VERIFIED for `ai@7.1.0`** (`/vercel/ai`): import `generateText` and `Output` from `ai`; Zod 4 schemas are supported. In SDK 7, user image content should use the `file` part (`image` is deprecated). `data` accepts `Uint8Array` or a string including a base64 data URL; set `mediaType` to the image MIME type. `abortSignal` is a request option.

```ts
import { generateText, Output } from 'ai';
import * as z from 'zod/v4';

const { output } = await generateText({
  model: openrouter.chat(modelId),
  output: Output.object({ schema: z.object({ damageVisible: z.boolean() }) }),
  messages: [{
    role: 'user',
    content: [
      { type: 'text', text: 'Assess the photo.' },
      { type: 'file', mediaType: 'image/jpeg', data: jpegBytes }, // Uint8Array
      // Or data: `data:image/jpeg;base64,${base64}`
    ],
  }],
  abortSignal,
});
```

The validated result is `output`. A top-level `FilePart` has `type: 'file'`, `data`, and `mediaType`; the old `{ type: 'image', image }` prompt part is deprecated in the v7 migration guide.

## 3. Tool loop, step count, and reasoning

**VERIFIED for `ai@7.1.0` + provider `3.1.0`** (`/vercel/ai`, `/openrouterteam/ai-sdk-provider`): imports are `streamText`, `tool`, and `isStepCount` from `ai`. `stopWhen` accepts `isStepCount(n)`; the exact helper is `isStepCount`, not `stepCountIs`. A tool uses `description`, `inputSchema`, and `execute`.

```ts
import { isStepCount, streamText, tool } from 'ai';
import * as z from 'zod/v4';

const result = streamText({
  model: openrouter.chat(modelId),
  messages,
  tools: {
    lookup: tool({
      description: 'Look up a record',
      inputSchema: z.object({ id: z.string() }),
      execute: async ({ id }) => lookup(id),
    }),
  },
  stopWhen: isStepCount(6),
  providerOptions: {
    openrouter: { reasoning: { effort: 'medium', exclude: true } },
  },
});
```

Provider reasoning supports `effort` (`max`, `xhigh`, `high`, `medium`, `low`, `minimal`, `none`) or `max_tokens`; `exclude: true` removes reasoning from the response. `providerOptions.openrouter.reasoning` is the documented namespace/shape.

**DIFFERS FROM ADR:** No mismatch for `isStepCount`, `stopWhen`, tools, or reasoning shape in ADR-001 §3.8 / ADR-000 §7.

## 4. Server UI message streams, custom data, and persistence

**VERIFIED for `ai@7.1.0`** (`/vercel/ai`): the standalone imports are `createUIMessageStream`, `createUIMessageStreamResponse`, `toUIMessageStream`, and `convertToModelMessages` from `ai`. Custom data chunks are written with `type: 'data-proposal'`; merge a `streamText` output with `writer.merge(toUIMessageStream(...))` and set `sendStart: false` because the outer stream already emitted `start`.

```ts
import {
  convertToModelMessages, createUIMessageStream,
  createUIMessageStreamResponse, streamText, toUIMessageStream,
} from 'ai';

const stream = createUIMessageStream<ChatUIMessage>({
  originalMessages: messages,
  execute: async ({ writer }) => {
    writer.write({ type: 'start' });
    writer.write({ type: 'data-proposal', data: proposal });
    const result = streamText({ model, messages: await convertToModelMessages(messages) });
    writer.merge(toUIMessageStream({ stream: result.stream, sendStart: false }));
  },
  onEnd: async ({ messages }) => saveMessages(messages), // final UIMessage[]
});
return createUIMessageStreamResponse({ stream });
```

Persist the final `UIMessage[]` via the UI-stream `onEnd` callback (or its deprecated `onFinish` alias), using `originalMessages` so the callback sees the server-owned conversation plus the response. `convertToModelMessages(messages)` converts UI messages for model input; data parts are omitted by default unless handled by `convertDataPart`.

`onFinish` is now deprecated/renamed to `onEnd` for UI stream lifecycle callbacks. Do not confuse it with `streamText` generation callbacks: to persist final UI messages, use the UI conversion/composition callback which receives `{ messages, responseMessage, ... }`.

**DIFFERS FROM ADR:** ADR-001 §2 lists `createUIMessageStream`/data parts accurately, but if it implies the stream-text result method `result.toUIMessageStreamResponse()` use that only as legacy. In SDK 7, result methods including `toUIMessageStreamResponse()` are deprecated; use `toUIMessageStream({ stream: result.stream, ... })` plus `createUIMessageStreamResponse({ stream })`.

## 5. React `useChat`, transport, typing, and initial assistant turn

**VERIFIED for `@ai-sdk/react@4.0.195`** (`/vercel/ai`): `useChat` is imported from `@ai-sdk/react`; `DefaultChatTransport` is imported from `ai`. Its initial history option is named `messages` (not `initialMessages`). `id`, `status` (`submitted | streaming | ready | error`), `error`, `regenerate()`, and `stop()` are supported. `DefaultChatTransport` accepts `prepareSendMessagesRequest`; it can build a custom body from `{ id, messages, trigger, messageId }`.

```tsx
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';

type ChatMessage = UIMessage<unknown, {
  proposal: ProposalRecord;
  panel: { refresh: true };
}>;

const chat = useChat<ChatMessage>({
  id: caseId,
  messages: storedMessages,
  transport: new DefaultChatTransport({
    api: `/api/cases/${caseId}/chat`,
    prepareSendMessagesRequest: ({ id, messages, trigger, messageId }) => ({
      body: { id, trigger, messageId, message: messages.at(-1) },
    }),
  }),
});
```

The data type map keys omit the `data-` prefix (`proposal` maps to chunk type `data-proposal`; `panel` to `data-panel`). Current `sendMessage` with no/undefined argument does **not** add a new user message, but the implementation routes it to tool-approval continuation and cannot start a fresh assistant response when the chat has no prior message. `regenerate()` is for regenerating an assistant response, not a documented initial-turn trigger. Per-call/custom request `body` fields let the server recognize a trigger, but do not themselves change the client’s message-creation behavior.

**DIFFERS / unresolved by ADR:** ADR-003 §3.4 / D-30 explicitly leaves “request without a user message” for implementation confirmation and requires a trigger with no visible bubble. There is no documented fresh-response `sendMessage()` call that does this directly in current `useChat`; the stated initial trigger needs a separately designed/tested transport/UI strategy. Do not treat `sendMessage(undefined)` or `regenerate()` as a verified solution. An empty-text user message would be a user message and needs explicit non-rendering/removal semantics if considered.

## 6. OpenRouter provider and Jev decisions

**VERIFIED for `@openrouter/ai-sdk-provider@3.1.0`** (`/openrouterteam/ai-sdk-provider`):

```ts
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { experimental_decide } from 'ai';

const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY });
const chatModel = openrouter.chat('provider/model-id');
const jevModel = openrouter.decisionModel('typesafe/jev-1.13');

const result = await experimental_decide({
  model: jevModel,
  state: [
    { type: 'text', text: 'Case summary...' },
    { type: 'file', mediaType: 'image/jpeg', data: jpegBytes },
  ],
  questions: {
    user_caused_damage: { type: 'boolean', instructions: 'Was damage user-caused?' },
    recommended_decision: {
      type: 'choice', instructions: 'Which decision is supported?',
      criteria: { accept: 'Accept', reject: 'Reject', partial_refund: 'Partial refund' },
    },
  },
});

const pTrue = result.answers.user_caused_damage.probability;
const choice = result.answers.recommended_decision.choice;
const distribution = result.answers.recommended_decision.probabilities;
const confidence = result.providerMetadata?.openrouter?.answers?.recommended_decision?.confidence;
const requestId = result.response.id;       // OpenRouter generation/request id
const servedSnapshot = result.response.modelId;
const costUsd = result.providerMetadata?.openrouter?.usage?.cost;
```

AI SDK question `boolean` maps to Jev/OpenRouter `noul`; AI SDK exposes the `noul` value as probability of true. `choice` exposes selected `choice` and `probabilities`. OpenRouter per-answer `confidence` is in `providerMetadata.openrouter.answers[questionId].confidence`; cost is `providerMetadata.openrouter.usage.cost`. The decision result has `response.id` and `response.modelId`, corresponding to request/generation ID and served model ID/snapshot. Probability/score rounding is declared by the provider as two decimal places. Images in SDK decisions use an ordered state `file` part with image media type; the endpoint/model must support the media (Jev 1.13 accepts JPEG/PNG per OpenRouter docs).

The provider exposes both `.decisionModel(modelId)` and `.evaluationModel(modelId)`; current provider docs identify `evaluationModel` as the AI SDK naming alias. ADR’s `.decisionModel()` is valid.

### Raw HTTP fallback

**VERIFIED** (`/websites/openrouter_ai`): `POST https://openrouter.ai/api/alpha/decisions`, bearer auth, JSON. For raw HTTP the boolean type is `noul` (not AI SDK `boolean`); image data is a top-level `state` item of type `image_url` with a base64 data URL.

```json
{
  "model": "typesafe/jev-1.13",
  "state": [
    "Case summary...",
    { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,/9j/..." } }
  ],
  "questions": {
    "damage": { "type": "noul", "instructions": "Was damage user-caused?" },
    "decision": {
      "type": "choice", "instructions": "Which decision is supported?",
      "criteria": { "accept": "Accept", "reject": "Reject", "partial_refund": "Partial refund" }
    }
  }
}
```

Raw 200 response shape (values illustrative, fields documented):

```json
{
  "id": "gen-dec-...",
  "model": "typesafe/jev-1.13-20260917",
  "provider": "TypeSafe",
  "answers": {
    "damage": { "type": "noul", "noul": 0.96 },
    "decision": { "type": "choice", "choice": "reject", "probabilities": { "accept": 0.1, "reject": 0.9 }, "confidence": 0.8 }
  },
  "usage": { "input_tokens": 476, "output_tokens": 70, "cost": 0.000019992 }
}
```

The raw response uses `answers.damage.noul`; the AI SDK adapter normalizes that to `.probability`. Raw ID is the generation/request ID; raw `model` is the served snapshot; usage includes cost. Error body example: `{ "error": { "code": 524, "message": "Request timed out. Please try again later." } }` (also documented status families include 400/401/402/403/404/413/429/500/502/503/529).

## 7. HTTP errors and timeouts

**VERIFIED for `ai@7.1.0`** (`/vercel/ai`): use `APICallError` from `ai`; `statusCode` is optional (present for HTTP responses, absent for some network/abort errors). `APICallError.isInstance(error)` is the documented type guard.

```ts
import { APICallError } from 'ai';

if (APICallError.isInstance(error)) {
  const status: number | undefined = error.statusCode;
}
```

Provider HTTP statuses such as 402/429/502/503/524 surface as API-call errors when the provider returns an HTTP failure. An abort/timeout is different: SDK timeout handling aborts with a `DOMException` named `TimeoutError` (message includes the timeout); caller cancellation commonly yields `AbortError`. Thus an abort can have no `APICallError.statusCode`. With streaming, failures after the server has committed its response may arrive as a stream error chunk rather than a new HTTP status.

## ADR discrepancy summary

1. **AI SDK decision API is version-sensitive:** `experimental_evaluate` exists in 7.0.103 but current `ai@7.1.0` uses `experimental_decide` (ADR-000 §2; ADR-001 §2, §3.6, D-13).
2. **Fresh assistant response without a user message is not a built-in `useChat` call:** empty `sendMessage()` cannot initiate from an empty history; `regenerate()` is not the initial trigger. ADR-003 §3.4/D-30 leaves this unresolved and needs a deliberate implementation strategy.
3. **SDK 7 streaming result response helpers are deprecated:** use stateless `toUIMessageStream` + `createUIMessageStreamResponse`, and UI stream `onEnd` (with `onFinish` as deprecated alias) for final UI messages (ADR-001 UI-stream wording).
4. `isStepCount`, `Output.object`, `.decisionModel()`, `providerOptions.openrouter.reasoning`, `data-proposal`, and the described Jev result metadata are supported by the current docs; no discrepancy found for these names/shapes.
