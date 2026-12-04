// Server configuration from environment variables (ADR-000 section 7, D-07).
//
// Rules:
// - Every variable has the default listed in ADR-000 section 7 and in app/.env.example.
// - An empty or whitespace-only variable counts as unset (.env.example leaves some empty).
// - Invalid values throw ConfigError naming the variable; messages never echo values,
//   so secrets cannot leak through them.
// - Relative paths (DATABASE_PATH, KB_DIR, SAMPLE_DATA_LOADER) resolve against the app root:
//   process.cwd() when its package.json is named "hsd-app"; otherwise the nearest ancestor
//   directory with that package.json; otherwise /* turbopackIgnore: true */ process.cwd().
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { isIsoDate } from '@/domain/dates';
import { JEV_KEYS, type JevKey, type Thresholds } from '@/domain/types';

const APP_PACKAGE_NAME = 'hsd-app';

export type Env = Record<string, string | undefined>;
export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export interface Config {
  openrouterApiKey: string;
  llmModel: string;
  visionModel: string;
  agentModel: string;
  agentReasoningEffort: ReasoningEffort;
  jevModel: string;
  jevThresholdKnownIssue: number;
  jevThresholdUserDamage: number;
  jevThresholdDecision: number;
  jevThresholdNextStep: number;
  businessDate: string;
  databasePath: string;
  kbDir: string;
  sampleDataLoader: string;
  stepTimeoutMs: number;
  imageMaxUploadBytes: number;
  imageMaxDimension: number;
  imageJpegQuality: number;
  chatMaxSteps: number;
  analyticsModel: string;
  analyticsRowLimit: number;
  analyticsQueryTimeoutMs: number;
}

/** Non-secret values stored with each case (ADR-000 D-07). Never contains the API key. */
export interface ConfigSnapshot {
  businessDate: string;
  visionModel: string;
  agentModel: string;
  jevModel: string;
  thresholds: Thresholds;
  image: { maxUploadBytes: number; maxDimension: number; jpegQuality: number };
}

const nonEmptyString = z.string().min(1);
const isoDate = z.string().refine(isIsoDate);
const unitInterval = z.coerce.number().min(0).max(1);
const positiveInt = z.coerce.number().int().positive();
const nonNegativeInt = z.coerce.number().int().min(0);
const reasoningEffort = z.enum(['none', 'minimal', 'low', 'medium', 'high', 'xhigh']);

function readRaw(env: Env, name: string): string | undefined {
  const value = env[name];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** Reads a variable with a fallback; invalid values throw ConfigError naming the variable. */
function optional<T>(env: Env, name: string, schema: z.ZodType<T>, hint: string, fallback: T): T {
  const raw = readRaw(env, name);
  if (raw === undefined) return fallback;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ConfigError(`Nieprawidłowa wartość zmiennej ${name}: ${hint}`);
  return parsed.data;
}

function required(env: Env, name: string, schema: z.ZodType<string>): string {
  const raw = readRaw(env, name);
  if (raw === undefined) throw new ConfigError(`Brak wymaganej zmiennej ${name}`);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ConfigError(`Nieprawidłowa wartość zmiennej ${name}: oczekiwano niepustego tekstu`);
  return parsed.data;
}

function findAppRoot(startDir: string): string {
  const start = resolve(startDir);
  let dir = start;
  for (;;) {
    const pkgPath = join(dir, 'package.json');
    if (existsSync(pkgPath) && packageName(pkgPath) === APP_PACKAGE_NAME) return dir;
    const parent = dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

function packageName(pkgPath: string): unknown {
  try {
    return (JSON.parse(readFileSync(pkgPath, 'utf8')) as { name?: unknown }).name;
  } catch {
    return undefined;
  }
}

/** Pure: builds the config from an env map. `appRoot` defaults to the app root rule above. */
export function loadConfig(env: Env, appRoot: string = findAppRoot(/* turbopackIgnore: true */ process.cwd())): Config {
  const openrouterApiKey = required(env, 'OPENROUTER_API_KEY', nonEmptyString);

  const llmModel = optional(env, 'LLM_MODEL', nonEmptyString, 'oczekiwano niepustego identyfikatora modelu', 'openai/gpt-6-luna');
  const visionModel = optional(env, 'VISION_MODEL', nonEmptyString, 'oczekiwano niepustego identyfikatora modelu', llmModel);
  const agentModel = optional(env, 'AGENT_MODEL', nonEmptyString, 'oczekiwano niepustego identyfikatora modelu', llmModel);
  const analyticsModel = optional(env, 'ANALYTICS_MODEL', nonEmptyString, 'oczekiwano niepustego identyfikatora modelu', agentModel);

  const threshold = 'oczekiwano liczby z zakresu 0–1';
  const businessDate = optional(env, 'BUSINESS_DATE', isoDate, 'oczekiwano daty ISO RRRR-MM-DD', '2026-07-01');
  const pathValue = (name: string, fallback: string) => resolve(appRoot, optional(env, name, nonEmptyString, 'oczekiwano niepustej ścieżki', fallback));

  return {
    openrouterApiKey,
    llmModel,
    visionModel,
    agentModel,
    agentReasoningEffort: optional(env, 'AGENT_REASONING_EFFORT', reasoningEffort, 'dozwolone: none, minimal, low, medium, high, xhigh', 'medium'),
    jevModel: optional(env, 'JEV_MODEL', nonEmptyString, 'oczekiwano niepustego identyfikatora modelu', 'typesafe/jev-1.13'),
    jevThresholdKnownIssue: optional(env, 'JEV_THRESHOLD_KNOWN_ISSUE', unitInterval, threshold, 0.8),
    jevThresholdUserDamage: optional(env, 'JEV_THRESHOLD_USER_DAMAGE', unitInterval, threshold, 0.8),
    jevThresholdDecision: optional(env, 'JEV_THRESHOLD_DECISION', unitInterval, threshold, 0.8),
    jevThresholdNextStep: optional(env, 'JEV_THRESHOLD_NEXT_STEP', unitInterval, threshold, 0.8),
    businessDate,
    databasePath: pathValue('DATABASE_PATH', './data/lab.db'),
    kbDir: pathValue('KB_DIR', '../course-materials/exercise-data/kb'),
    sampleDataLoader: pathValue('SAMPLE_DATA_LOADER', '../course-materials/exercise-data/load-sqlite.mjs'),
    stepTimeoutMs: optional(env, 'STEP_TIMEOUT_MS', positiveInt, 'oczekiwano dodatniej liczby całkowitej', 60000),
    imageMaxUploadBytes: optional(env, 'IMAGE_MAX_UPLOAD_BYTES', positiveInt, 'oczekiwano dodatniej liczby całkowitej', 10485760),
    imageMaxDimension: optional(env, 'IMAGE_MAX_DIMENSION', positiveInt, 'oczekiwano dodatniej liczby całkowitej', 1568),
    imageJpegQuality: optional(env, 'IMAGE_JPEG_QUALITY', z.coerce.number().int().min(1).max(100), 'oczekiwano liczby całkowitej 1–100', 80),
    chatMaxSteps: optional(env, 'CHAT_MAX_STEPS', positiveInt, 'oczekiwano dodatniej liczby całkowitej', 6),
    analyticsModel,
    analyticsRowLimit: optional(env, 'ANALYTICS_ROW_LIMIT', positiveInt, 'oczekiwano dodatniej liczby całkowitej', 500),
    analyticsQueryTimeoutMs: optional(env, 'ANALYTICS_QUERY_TIMEOUT_MS', nonNegativeInt, 'oczekiwano liczby całkowitej nieujemnej', 5000),
  };
}

let cached: Config | undefined;

/** Memoised config from process.env. The first call validates everything. */
export function getConfig(): Config {
  cached ??= loadConfig(process.env);
  return cached;
}

/** Drops the memoised config so the next getConfig() re-reads process.env (tests that change env vars). */
export function resetConfigForTests(): void {
  cached = undefined;
}

/** Maps the four JEV_THRESHOLD_* values to JevKeys. */
export function thresholds(config: Config): Thresholds {
  const byKey: Record<JevKey, number> = {
    known_issue_match: config.jevThresholdKnownIssue,
    user_caused_damage: config.jevThresholdUserDamage,
    recommended_decision: config.jevThresholdDecision,
    next_step: config.jevThresholdNextStep,
  };
  return Object.fromEntries(JEV_KEYS.map((key) => [key, byKey[key]])) as Thresholds;
}

export function configSnapshot(config: Config): ConfigSnapshot {
  return {
    businessDate: config.businessDate,
    visionModel: config.visionModel,
    agentModel: config.agentModel,
    jevModel: config.jevModel,
    thresholds: thresholds(config),
    image: {
      maxUploadBytes: config.imageMaxUploadBytes,
      maxDimension: config.imageMaxDimension,
      jpegQuality: config.imageJpegQuality,
    },
  };
}
