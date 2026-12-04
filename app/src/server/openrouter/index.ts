// OpenRouter provider and model factories (ADR-001 section 3.1, ADR-005 D-56).
// No custom fetch: tests hit the real endpoint (TAC-01a).
import { createOpenRouter, type OpenRouterProvider } from '@openrouter/ai-sdk-provider';
import type { Experimental_DecisionModel, LanguageModel } from 'ai';
import { getConfig } from '@/server/config';

let provider: OpenRouterProvider | undefined;

export function getOpenRouter(): OpenRouterProvider {
  provider ??= createOpenRouter({ apiKey: getConfig().openrouterApiKey });
  return provider;
}

export function visionModel(): LanguageModel {
  return getOpenRouter().chat(getConfig().visionModel);
}

export function agentModel(): LanguageModel {
  return getOpenRouter().chat(getConfig().agentModel);
}

export function jevModel(): Experimental_DecisionModel {
  // provider 3.1.0 only exposes evaluationModel(); ai 7.1.0 adapts it at runtime but its type is the legacy one.
  return getOpenRouter().evaluationModel(getConfig().jevModel) as unknown as Experimental_DecisionModel;
}

export function stepSignal(timeoutMs: number = getConfig().stepTimeoutMs): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

export { StepError, toStepError, type StepErrorCode } from './errors';
export { costOf } from './cost';
