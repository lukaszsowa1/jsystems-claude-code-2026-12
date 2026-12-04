import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { experimental_decide, generateText, type Experimental_DecisionModel as DecisionModel } from 'ai';
import sharp from 'sharp';
import { recordModelCall, type ModelCallKind } from '../../src/server/telemetry/model-ledger';

export const PREFLIGHT_FAILURE_MESSAGE =
  'Testy wymagają działających prawdziwych endpointów OpenRouter i Jev';

export interface PreflightCall {
  kind: ModelCallKind;
  requestId: string;
  requestedModel: string;
  servedModel: string;
  costUsd?: number;
  durationMs: number;
}

export interface PreflightResult {
  calls: PreflightCall[];
}

const TIMEOUT_MS = 60_000;

function envOrDefault(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.trim() !== '' ? value.trim() : fallback;
}

function costOf(providerMetadata: unknown): number | undefined {
  const usage = (
    providerMetadata as
      | { openrouter?: { usage?: { cost?: unknown; costDetails?: { upstreamInferenceCost?: unknown } } } }
      | undefined
  )?.openrouter?.usage;
  const cost = typeof usage?.cost === 'number' ? usage.cost : undefined;
  const upstream = usage?.costDetails?.upstreamInferenceCost;
  // OpenRouter reports cost 0 for some routes (e.g. BYOK); fall back to the upstream inference cost.
  if (!cost && typeof upstream === 'number') return upstream;
  return cost;
}

async function timed(
  kind: ModelCallKind,
  model: string,
  run: (signal: AbortSignal) => Promise<{
    response: { id?: string; modelId: string };
    providerMetadata?: unknown;
  }>,
): Promise<PreflightCall> {
  const started = Date.now();
  let out;
  try {
    out = await run(AbortSignal.timeout(TIMEOUT_MS));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const hint =
      kind === 'vision' && /image|modalit|multimodal|vision/i.test(reason)
        ? ' (model nie przyjmuje obrazów: VISION_MODEL musi mieć wejście obrazowe, plan C17)'
        : '';
    throw new Error(`Preflight ${kind} (${model}) nie powiódł się: ${reason}${hint}`);
  }
  const durationMs = Date.now() - started;
  const requestId = out.response.id;
  if (!requestId) {
    throw new Error(`Preflight ${kind} (${model}): odpowiedź nie zawiera identyfikatora generacji`);
  }
  const costUsd = costOf(out.providerMetadata);
  recordModelCall({ kind, requestId, model: out.response.modelId, costUsd, durationMs });
  return {
    kind,
    requestId,
    requestedModel: model,
    servedModel: out.response.modelId,
    costUsd,
    durationMs,
  };
}

export async function runPreflight(): Promise<PreflightResult> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('Preflight: brak zmiennej OPENROUTER_API_KEY');
  }
  const llmModel = envOrDefault('LLM_MODEL', 'openai/gpt-6-luna');
  const visionModel = envOrDefault('VISION_MODEL', llmModel);
  const agentModel = envOrDefault('AGENT_MODEL', llmModel);
  const jevModel = envOrDefault('JEV_MODEL', 'typesafe/jev-1.13');

  const openrouter = createOpenRouter({ apiKey });
  const grey = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 128, g: 128, b: 128 } },
  })
    .jpeg()
    .toBuffer();

  const calls: PreflightCall[] = [];

  calls.push(
    await timed('vision', visionModel, (abortSignal) =>
      generateText({
        model: openrouter.chat(visionModel),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Odpowiedz jednym słowem: jaki kolor ma obraz?' },
              { type: 'file', mediaType: 'image/jpeg', data: new Uint8Array(grey) },
            ],
          },
        ],
        abortSignal,
      }),
    ),
  );

  calls.push(
    await timed('agent', agentModel, (abortSignal) =>
      generateText({
        model: openrouter.chat(agentModel),
        prompt: 'Odpowiedz: OK',
        abortSignal,
      }),
    ),
  );

  calls.push(
    await timed('jev', jevModel, (abortSignal) =>
      experimental_decide({
        // provider 3.1.0 only exposes evaluationModel(); ai 7.1.0 adapts it at runtime but its type is the legacy one.
        model: openrouter.evaluationModel(jevModel) as unknown as DecisionModel,
        state: [{ type: 'text', text: 'Klient prosi o zwrot pieniędzy za słuchawki.' }],
        questions: {
          requests_refund: {
            type: 'boolean',
            instructions: 'Czy klient prosi o zwrot pieniędzy?',
          },
        },
        abortSignal,
      }),
    ),
  );

  for (const c of calls) {
    console.log(
      `[preflight] ${c.kind}: id=${c.requestId} model=${c.requestedModel} served=${c.servedModel}` +
        (c.costUsd !== undefined ? ` cost=$${c.costUsd}` : '') +
        ` ${c.durationMs}ms`,
    );
  }
  return { calls };
}
