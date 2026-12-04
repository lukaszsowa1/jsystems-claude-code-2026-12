import { describe, expect, it } from 'vitest';
import { isAbsolute, resolve } from 'node:path';
import { ConfigError, configSnapshot, loadConfig, thresholds } from '@/server/config';

const KEY = 'sk-or-test-0123456789abcdef';
const base = { OPENROUTER_API_KEY: KEY };
const APP_ROOT = resolve('/srv/hsd-app');

describe('loadConfig defaults (ADR-000 section 7)', () => {
  it('uses every documented default when only the key is set', () => {
    const c = loadConfig(base, APP_ROOT);
    expect(c.openrouterApiKey).toBe(KEY);
    expect(c.llmModel).toBe('openai/gpt-6-luna');
    expect(c.visionModel).toBe('openai/gpt-6-luna');
    expect(c.agentModel).toBe('openai/gpt-6-luna');
    expect(c.agentReasoningEffort).toBe('medium');
    expect(c.jevModel).toBe('typesafe/jev-1.13');
    expect(c.jevThresholdKnownIssue).toBe(0.8);
    expect(c.jevThresholdUserDamage).toBe(0.8);
    expect(c.jevThresholdDecision).toBe(0.8);
    expect(c.jevThresholdNextStep).toBe(0.8);
    expect(c.businessDate).toBe('2026-07-01');
    expect(c.stepTimeoutMs).toBe(60000);
    expect(c.imageMaxUploadBytes).toBe(10485760);
    expect(c.imageMaxDimension).toBe(1568);
    expect(c.imageJpegQuality).toBe(80);
    expect(c.chatMaxSteps).toBe(6);
    expect(c.analyticsModel).toBe('openai/gpt-6-luna');
    expect(c.analyticsRowLimit).toBe(500);
    expect(c.analyticsQueryTimeoutMs).toBe(5000);
  });

  it('resolves relative paths against the app root', () => {
    const c = loadConfig(base, APP_ROOT);
    expect(c.databasePath).toBe(resolve(APP_ROOT, './data/lab.db'));
    expect(c.kbDir).toBe(resolve(APP_ROOT, '../course-materials/exercise-data/kb'));
    expect(c.sampleDataLoader).toBe(resolve(APP_ROOT, '../course-materials/exercise-data/load-sqlite.mjs'));
    expect(isAbsolute(c.databasePath)).toBe(true);
    expect(isAbsolute(c.kbDir)).toBe(true);
    expect(isAbsolute(c.sampleDataLoader)).toBe(true);
  });

  it('keeps absolute path values unchanged', () => {
    const abs = resolve('/data/custom.db');
    const c = loadConfig({ ...base, DATABASE_PATH: abs }, APP_ROOT);
    expect(c.databasePath).toBe(abs);
  });

  it('treats empty variables as unset (as in .env.example)', () => {
    const c = loadConfig({ ...base, VISION_MODEL: '', AGENT_MODEL: '  ', BUSINESS_DATE: '' }, APP_ROOT);
    expect(c.visionModel).toBe('openai/gpt-6-luna');
    expect(c.agentModel).toBe('openai/gpt-6-luna');
    expect(c.businessDate).toBe('2026-07-01');
  });
});

describe('loadConfig model fallbacks', () => {
  it('VISION_MODEL falls back to LLM_MODEL', () => {
    const c = loadConfig({ ...base, LLM_MODEL: 'acme/llm-1' }, APP_ROOT);
    expect(c.visionModel).toBe('acme/llm-1');
    expect(c.agentModel).toBe('acme/llm-1');
  });

  it('an explicit VISION_MODEL wins over LLM_MODEL', () => {
    const c = loadConfig({ ...base, LLM_MODEL: 'acme/llm-1', VISION_MODEL: 'acme/vision-2' }, APP_ROOT);
    expect(c.visionModel).toBe('acme/vision-2');
    expect(c.agentModel).toBe('acme/llm-1');
  });

  it('ANALYTICS_MODEL falls back to AGENT_MODEL', () => {
    const c = loadConfig({ ...base, AGENT_MODEL: 'acme/agent-3' }, APP_ROOT);
    expect(c.analyticsModel).toBe('acme/agent-3');
  });
});

describe('loadConfig validation', () => {
  it('names BUSINESS_DATE when it is not a valid ISO date', () => {
    expect(() => loadConfig({ ...base, BUSINESS_DATE: '2026-13-01' }, APP_ROOT)).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, BUSINESS_DATE: '2026-13-01' }, APP_ROOT)).toThrow(/BUSINESS_DATE/);
    expect(() => loadConfig({ ...base, BUSINESS_DATE: '2026-02-30' }, APP_ROOT)).toThrow(/BUSINESS_DATE/);
  });

  it('error message is in Polish and names the variable', () => {
    expect(() => loadConfig({ ...base, BUSINESS_DATE: 'yesterday' }, APP_ROOT)).toThrow(
      /^Nieprawidłowa wartość zmiennej BUSINESS_DATE: /,
    );
  });

  it('rejects a threshold above 1 and names the variable', () => {
    expect(() => loadConfig({ ...base, JEV_THRESHOLD_DECISION: '1.5' }, APP_ROOT)).toThrow(
      /JEV_THRESHOLD_DECISION/,
    );
  });

  it('rejects a threshold below 0 and a non-numeric threshold', () => {
    expect(() => loadConfig({ ...base, JEV_THRESHOLD_NEXT_STEP: '-0.1' }, APP_ROOT)).toThrow(
      /JEV_THRESHOLD_NEXT_STEP/,
    );
    expect(() => loadConfig({ ...base, JEV_THRESHOLD_NEXT_STEP: 'high' }, APP_ROOT)).toThrow(
      /JEV_THRESHOLD_NEXT_STEP/,
    );
  });

  it('coerces numeric strings to numbers', () => {
    const c = loadConfig(
      { ...base, JEV_THRESHOLD_KNOWN_ISSUE: '0.75', STEP_TIMEOUT_MS: '50', IMAGE_JPEG_QUALITY: '90' },
      APP_ROOT,
    );
    expect(c.jevThresholdKnownIssue).toBe(0.75);
    expect(c.stepTimeoutMs).toBe(50);
    expect(c.imageJpegQuality).toBe(90);
  });

  it('rejects a non-integer step timeout and names the variable', () => {
    expect(() => loadConfig({ ...base, STEP_TIMEOUT_MS: '1.5' }, APP_ROOT)).toThrow(/STEP_TIMEOUT_MS/);
  });

  it('throws ConfigError naming OPENROUTER_API_KEY when the key is missing', () => {
    expect(() => loadConfig({}, APP_ROOT)).toThrow(ConfigError);
    expect(() => loadConfig({}, APP_ROOT)).toThrow(/OPENROUTER_API_KEY/);
    expect(() => loadConfig({ OPENROUTER_API_KEY: '   ' }, APP_ROOT)).toThrow(/OPENROUTER_API_KEY/);
  });

  it('error messages never contain the API key value', () => {
    try {
      loadConfig({ OPENROUTER_API_KEY: KEY, BUSINESS_DATE: 'bad' }, APP_ROOT);
      expect.unreachable('loadConfig should have thrown');
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(KEY);
    }
  });
});

describe('thresholds(config)', () => {
  it('maps the four JEV_THRESHOLD_* variables to JevKeys', () => {
    const c = loadConfig(
      {
        ...base,
        JEV_THRESHOLD_KNOWN_ISSUE: '0.1',
        JEV_THRESHOLD_USER_DAMAGE: '0.2',
        JEV_THRESHOLD_DECISION: '0.3',
        JEV_THRESHOLD_NEXT_STEP: '0.4',
      },
      APP_ROOT,
    );
    expect(thresholds(c)).toEqual({
      known_issue_match: 0.1,
      user_caused_damage: 0.2,
      recommended_decision: 0.3,
      next_step: 0.4,
    });
  });
});

describe('configSnapshot(config)', () => {
  it('contains the per-case values (models, thresholds, image settings, business date)', () => {
    const c = loadConfig({ ...base, LLM_MODEL: 'acme/llm-1', BUSINESS_DATE: '2026-08-15' }, APP_ROOT);
    const snap = configSnapshot(c);
    expect(snap).toMatchObject({
      businessDate: '2026-08-15',
      visionModel: 'acme/llm-1',
      agentModel: 'acme/llm-1',
      jevModel: 'typesafe/jev-1.13',
      thresholds: {
        known_issue_match: 0.8,
        user_caused_damage: 0.8,
        recommended_decision: 0.8,
        next_step: 0.8,
      },
      image: { maxUploadBytes: 10485760, maxDimension: 1568, jpegQuality: 80 },
    });
  });

  it('never contains the API key', () => {
    const c = loadConfig(base, APP_ROOT);
    const serialised = JSON.stringify(configSnapshot(c));
    expect(serialised).not.toContain(KEY);
    expect(serialised).not.toContain('openrouterApiKey');
    expect(serialised).not.toContain('OPENROUTER_API_KEY');
  });
});
