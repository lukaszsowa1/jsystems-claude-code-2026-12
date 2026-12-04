// Real Jev calls (no model doubles). Never asserts what the model decides, only structure.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { issuesForProduct } from '@/domain/known-issues';
import { evaluateRules } from '@/domain/rules';
import { compressImage } from '@/server/images';
import { jevClient, type JevCaseContext } from '@/server/jev';
import { StepError } from '@/server/openrouter/errors';

const example = fileURLToPath(new URL('../../../../assets/example-images/laptop-2.webp', import.meta.url));
let jpeg: Uint8Array;

function readLedger(file: string): Array<{ kind: string; requestId: string; model: string }> {
  try {
    return readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

function ctxFor(productId: number, description: string, withPhoto: boolean): JevCaseContext {
  return {
    caseType: 'complaint',
    reasonCategory: 'battery issue',
    description,
    imageAnalysis: null,
    rules: evaluateRules(
      {
        orderState: 'verified_completed',
        orderStatus: 'completed',
        productId,
        effectivePurchaseDate: '2025-11-15',
        caseType: 'complaint',
        reasonCategory: 'battery issue',
        productKnown: true,
      },
      '2026-07-01',
    ),
    knownIssues: issuesForProduct(productId),
    history: { count: 0, last: [] },
    jpeg: withPhoto ? jpeg : null,
  };
}

beforeAll(async () => {
  process.env.MODEL_LEDGER_FILE ??= join(mkdtempSync(join(tmpdir(), 'hsd-ledger-')), 'ledger.jsonl');
  const compressed = await compressImage(new Uint8Array(readFileSync(example)), {
    maxUploadBytes: 10_485_760,
    maxDimension: 1568,
    jpegQuality: 80,
  });
  jpeg = compressed.jpeg;
});

describe('jevClient.run (real Jev)', () => {
  it('Nexon X15 battery complaint with photo returns 4 judgments and is recorded', async () => {
    const out = await jevClient.run(
      ctxFor(1, 'Bateria laptopa rozładowuje się do 20% w kilka minut, a urządzenie nagle się wyłącza.', true),
    );
    expect(out.judgments).toHaveLength(4);
    expect(out.judgments.map((j) => j.key)).toEqual(['known_issue_match', 'user_caused_damage', 'recommended_decision', 'next_step']);
    for (const j of out.judgments) {
      expect(j.asked).toBe(true);
      expect(j.probability).toBeGreaterThanOrEqual(0);
      expect(j.probability).toBeLessThanOrEqual(1);
      expect(j.distribution).not.toBeNull();
    }
    expect(out.requestId.startsWith('gen-dec-')).toBe(true);
    expect(out.modelSnapshot).not.toBe('');
    expect(out.modelRequested).not.toBe('');
    expect(out.durationMs).toBeGreaterThan(0);
    expect(out.rawAnswers).toBeTruthy();
    expect(JSON.stringify(out.stateForStorage)).not.toContain('/9j/');
    const entry = readLedger(process.env.MODEL_LEDGER_FILE!).find((l) => l.requestId === out.requestId);
    expect(entry?.kind).toBe('jev');
  });

  it('ProBook complaint asks known_issue_match', async () => {
    const out = await jevClient.run(ctxFor(3, 'Ekran OLED migocze od czasu ostatniej aktualizacji sterownika.', false));
    expect(out.judgments).toHaveLength(4);
    expect(out.judgments[0].asked).toBe(true);
    expect(typeof out.judgments[0].value).toBe('boolean');
  });

  it('P9 Lite complaint does not ask known_issue_match', async () => {
    const out = await jevClient.run(ctxFor(6, 'Telefon szybko traci ładunek baterii, po południu jest na wyczerpaniu.', false));
    expect(out.judgments).toHaveLength(4);
    expect(out.judgments[0]).toMatchObject({ key: 'known_issue_match', asked: false, value: null, probability: null, belowThreshold: false });
    expect(out.judgments.slice(1).every((j) => j.asked)).toBe(true);
  });

  it('maps a real timeout to UPSTREAM_TIMEOUT', async () => {
    const err = await jevClient
      .run(ctxFor(6, 'Telefon szybko traci ładunek baterii.', false), { timeoutMs: 50 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StepError);
    expect((err as StepError).code).toBe('UPSTREAM_TIMEOUT');
  });
});
