// Image analysis step (ADR-001 section 3.3, D-10). The customer description is never sent.
import { generateText, Output } from 'ai';
import type { z } from 'zod';
import {
  ImageAnalysisComplaintSchema,
  ImageAnalysisReturnSchema,
  type CaseType,
  type EquipmentCategory,
  type ImageAnalysis,
  type ReasonCategory,
} from '@/domain/types';
import { EQUIPMENT_LABELS, REASON_LABELS } from '@/lib/messages-pl';
import { getConfig } from '@/server/config';
import { getOpenRouter, stepSignal } from '@/server/openrouter';
import { costOf } from '@/server/openrouter/cost';
import { StepError, toStepError } from '@/server/openrouter/errors';
import { loadPrompt } from '@/server/prompts';
import { recordModelCall } from '@/server/telemetry/model-ledger';

export interface AnalyzeImageInput {
  kind: 'complaint' | 'return';
  jpeg: Uint8Array;
  caseType: CaseType;
  category: EquipmentCategory;
  /** Product model name. */
  model: string;
  /** Reported problem category name only (never the customer description). */
  reason?: ReasonCategory;
}

export interface AnalyzeImageOptions {
  timeoutMs?: number;
  modelId?: string;
}

export interface AnalyzeImageResult {
  analysis: ImageAnalysis;
  modelId: string;
  requestId: string;
  costUsd: number | null;
  durationMs: number;
}

function userText(input: AnalyzeImageInput): string {
  const lines = [
    `Typ sprawy: ${input.caseType === 'complaint' ? 'reklamacja' : 'zwrot'}`,
    `Kategoria sprzętu: ${EQUIPMENT_LABELS[input.category] ?? input.category}`,
    `Model: ${input.model}`,
  ];
  if (input.reason) lines.push(`Kategoria zgłoszonego problemu: ${REASON_LABELS[input.reason] ?? input.reason}`);
  return lines.join('\n');
}

async function callOnce(input: AnalyzeImageInput, opts: AnalyzeImageOptions): Promise<AnalyzeImageResult> {
  const started = Date.now();
  const system = loadPrompt(input.kind === 'complaint' ? 'image-complaint' : 'image-return');
  const messages = [
    {
      role: 'user' as const,
      content: [
        { type: 'text' as const, text: userText(input) },
        { type: 'file' as const, mediaType: 'image/jpeg', data: input.jpeg },
      ],
    },
  ];
  const model = getOpenRouter().chat(opts.modelId ?? getConfig().visionModel);
  const run = <S extends z.ZodType>(schema: S) =>
    generateText({
      model,
      instructions: system,
      messages,
      output: Output.object({ schema }),
      abortSignal: stepSignal(opts.timeoutMs),
    });

  const result =
    input.kind === 'complaint'
      ? { kind: 'complaint' as const, r: await run(ImageAnalysisComplaintSchema) }
      : { kind: 'return' as const, r: await run(ImageAnalysisReturnSchema) };

  const durationMs = Date.now() - started;
  const requestId = result.r.response.id;
  if (!requestId) throw new StepError('UPSTREAM_ERROR', 'odpowiedź nie zawiera identyfikatora generacji');
  const costUsd = costOf(result.r.providerMetadata);
  const modelId = result.r.response.modelId;
  recordModelCall({ kind: 'vision', requestId, model: modelId, costUsd: costUsd ?? undefined, durationMs });
  const analysis = { kind: result.kind, result: result.r.output } as ImageAnalysis;
  return { analysis, modelId, requestId, costUsd, durationMs };
}

export async function analyzeImage(
  input: AnalyzeImageInput,
  opts: AnalyzeImageOptions = {},
): Promise<AnalyzeImageResult> {
  try {
    return await callOnce(input, opts);
  } catch (first) {
    const mapped = toStepError(first);
    if (mapped.code !== 'INVALID_MODEL_OUTPUT') throw mapped;
    try {
      return await callOnce(input, opts); // one silent retry (ADR-001 section 3.1)
    } catch (second) {
      throw toStepError(second);
    }
  }
}
