// Real OpenRouter calls with the real example photos. Tests never assert what a photo shows.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ImageAnalysisComplaintSchema, ImageAnalysisReturnSchema } from '@/domain/types';
import { compressImage } from '@/server/images';
import { analyzeImage } from '@/server/image-analysis';
import { StepError } from '@/server/openrouter/errors';

const examples = fileURLToPath(new URL('../../../../assets/example-images/', import.meta.url));
const photos = ['laptop-1.png', 'laptop-2.webp', 'phone-1.jpg', 'phone-2.jpeg', 'phone-3.jpeg'];
const compressOpts = { maxUploadBytes: 10_485_760, maxDimension: 1568, jpegQuality: 80 };
const jpegs = new Map<string, Uint8Array>();

function readLedger(file: string): Array<{ kind: string; requestId: string; model: string }> {
  try {
    return readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

beforeAll(async () => {
  for (const name of photos) {
    jpegs.set(name, (await compressImage(new Uint8Array(readFileSync(join(examples, name))), compressOpts)).jpeg);
  }
  process.env.MODEL_LEDGER_FILE ??= join(mkdtempSync(join(tmpdir(), 'hsd-ledger-')), 'ledger.jsonl');
});

describe('analyzeImage (real VISION_MODEL)', () => {
  for (const kind of ['complaint', 'return'] as const) {
    for (const name of photos) {
      it(`${name} as ${kind} parses against its schema and is recorded`, async () => {
        const category = name.startsWith('laptop') ? 'laptop' : 'smartphone';
        const out = await analyzeImage({
          kind,
          jpeg: jpegs.get(name)!,
          caseType: kind,
          category,
          model: 'Model testowy',
        });
        expect(out.analysis.kind).toBe(kind);
        const schema = kind === 'complaint' ? ImageAnalysisComplaintSchema : ImageAnalysisReturnSchema;
        expect(schema.safeParse(out.analysis.result).success).toBe(true);
        expect(out.analysis.result.observations.trim().length).toBeGreaterThan(0);
        expect(out.requestId.startsWith('gen-')).toBe(true);
        expect(out.modelId.length).toBeGreaterThan(0);
        expect(out.durationMs).toBeGreaterThan(0);
        const lines = readLedger(process.env.MODEL_LEDGER_FILE!);
        expect(lines.some((l) => l.kind === 'vision' && l.requestId === out.requestId)).toBe(true);
        console.log(`T13 ${name} ${kind}: ${out.durationMs} ms cost=${out.costUsd} model=${out.modelId}`);
      });
    }
  }

  it('real timeout: 50 ms maps to UPSTREAM_TIMEOUT within 50 ms + 1 s', async () => {
    const started = performance.now();
    const err = await analyzeImage(
      { kind: 'complaint', jpeg: jpegs.get('phone-2.jpeg')!, caseType: 'complaint', category: 'smartphone', model: 'Model testowy' },
      { timeoutMs: 50 },
    ).then(
      () => null,
      (e: unknown) => e,
    );
    const elapsed = performance.now() - started;
    expect(err).toBeInstanceOf(StepError);
    expect((err as StepError).code).toBe('UPSTREAM_TIMEOUT');
    expect((err as StepError).httpStatus).toBe(504);
    expect(elapsed).toBeLessThan(1050);
    console.log(`T13 real timeout elapsed ${elapsed.toFixed(0)} ms`);
  });

  it('real upstream error: a non-existent model maps to UPSTREAM_ERROR 502', async () => {
    const err = await analyzeImage(
      { kind: 'return', jpeg: jpegs.get('phone-2.jpeg')!, caseType: 'return', category: 'smartphone', model: 'Model testowy' },
      { modelId: 'openai/does-not-exist-hsd' },
    ).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(StepError);
    expect((err as StepError).code).toBe('UPSTREAM_ERROR');
    expect((err as StepError).httpStatus).toBe(502);
    console.log(`T13 real upstream error detail: ${(err as StepError).detail}`);
  });
});
