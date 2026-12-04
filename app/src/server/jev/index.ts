// Jev client: hides experimental_decide behind JevClient (ADR-001 section 3.6, ADR-005 D-56).
import sharp from 'sharp';
import { experimental_decide, type Experimental_DecisionModel as DecisionModel } from 'ai';
import { JEV_KEYS, type JevKey, type JevRunResult } from '@/domain/types';
import { getConfig, thresholds } from '@/server/config';
import { costOf, getOpenRouter, jevModel, stepSignal, toStepError } from '@/server/openrouter';
import { recordModelCall } from '@/server/telemetry/model-ledger';
import { buildQuestions } from './questions';
import { buildJevState, type JevCaseContext } from './state';
import { validateAndMap } from './validate';

export type { JevCaseContext } from './state';
export { buildJevState } from './state';
export { buildQuestions } from './questions';
export { validateAndMap } from './validate';

export type JevRunOutput = Omit<JevRunResult, 'version'> & {
  rawAnswers: unknown;
  stateForStorage: object;
  durationMs: number;
};

export interface JevClient {
  run(ctx: JevCaseContext, opts?: { timeoutMs?: number; modelId?: string }): Promise<JevRunOutput>;
}

function confidencesOf(providerMetadata: unknown): Record<string, number | undefined> {
  const answers = (providerMetadata as { openrouter?: { answers?: Record<string, { confidence?: unknown }> } } | undefined)
    ?.openrouter?.answers;
  const out: Record<string, number | undefined> = {};
  for (const key of JEV_KEYS) {
    const c = answers?.[key]?.confidence;
    out[key] = typeof c === 'number' ? c : undefined;
  }
  return out;
}

/**
 * Real finding (2026-12-04): Jev answers HTTP 400 max_tokens_exceeded for photos of 600 px and more on the long
 * side (the limit is a total token budget shared with the text: 384 px failed with the real Nexon case, 256 px works), so the photo sent to Jev is downscaled here. The stored/vision JPEG stays untouched.
 */
export const JEV_IMAGE_MAX_DIMENSION = 256;

async function forJev(jpeg: Uint8Array | null): Promise<Uint8Array | null> {
  if (!jpeg) return null;
  const out = await sharp(Buffer.from(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength))
    .resize({ width: JEV_IMAGE_MAX_DIMENSION, height: JEV_IMAGE_MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return new Uint8Array(out);
}

export const jevClient: JevClient = {
  async run(ctx, opts) {
    const config = getConfig();
    const modelRequested = opts?.modelId ?? config.jevModel;
    const model: DecisionModel = opts?.modelId
      ? (getOpenRouter().evaluationModel(opts.modelId) as unknown as DecisionModel)
      : jevModel();
    const questions = buildQuestions(ctx);
    const asked = Object.keys(questions) as JevKey[];
    let jpeg: Uint8Array | null;
    try {
      jpeg = await forJev(ctx.jpeg);
    } catch (err) {
      throw toStepError(err);
    }
    const { parts, stateForStorage } = buildJevState({ ...ctx, jpeg });

    const started = Date.now();
    let result;
    try {
      result = await experimental_decide({
        model,
        state: parts,
        questions,
        abortSignal: stepSignal(opts?.timeoutMs),
      });
    } catch (err) {
      throw toStepError(err);
    }
    const durationMs = Date.now() - started;
    const requestId = result.response.id;
    if (!requestId) throw toStepError(new Error('Odpowiedź Jev nie zawiera identyfikatora generacji'));
    const costUsd = costOf(result.providerMetadata);
    recordModelCall({
      kind: 'jev',
      requestId,
      model: result.response.modelId,
      ...(costUsd !== null ? { costUsd } : {}),
      durationMs,
    });

    const rawAnswers: unknown = result.answers;
    const judgments = validateAndMap(
      { answers: rawAnswers as Record<string, unknown>, asked },
      thresholds(config),
      confidencesOf(result.providerMetadata),
    );
    return {
      modelRequested,
      modelSnapshot: result.response.modelId,
      requestId,
      costUsd,
      judgments,
      rawAnswers,
      stateForStorage,
      durationMs,
    };
  },
};
