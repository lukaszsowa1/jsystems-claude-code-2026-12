// Evaluation runner (ADR-001 section 3.10, ADR-005 D-52, D-55). Stage 5 of `npm test`; run alone with `npx tsx eval/run-eval.ts`.
// Real models end to end, sequentially, against a temporary COPY of data/lab.db. Optional EVAL_CASES=E01,E21 runs a subset.
import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig, thresholds } from '@/server/config';
import { migrate, openDb } from '@/server/db';
import { loadCases, selectCases } from './lib/cases';
import { runCase } from './lib/driver';
import { readLedger, totalCost } from './lib/ledger';
import { buildReport, writeReport } from './lib/report';
import { runSweep } from './lib/sweep';
import type { CaseResult } from './lib/types';

const COST_LIMIT_USD = 5;
const APP_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MISSING_DB = 'Brak danych przykładowych — uruchom npm run db:setup';

function gitCommit(): string {
  const r = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: APP_ROOT, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : 'unknown';
}

async function main(): Promise<number> {
  const source = join(APP_ROOT, 'data', 'lab.db');
  if (!existsSync(source)) {
    console.error(MISSING_DB);
    return 1;
  }
  const { cases, subset } = selectCases(loadCases(), process.env.EVAL_CASES);

  const workDir = mkdtempSync(join(tmpdir(), 'hsd-eval-'));
  const outerLedger = process.env.MODEL_LEDGER_FILE; // set by `npm test`: keep its totals complete
  const ledgerFile = join(workDir, 'ledger.jsonl');
  process.env.MODEL_LEDGER_FILE = ledgerFile;
  const dbCopy = join(workDir, 'eval.db');
  copyFileSync(source, dbCopy);

  const config = getConfig();
  const db = openDb(dbCopy);
  migrate(db);
  globalThis.__hsdDb = db;

  const results: CaseResult[] = [];
  let aborted = false;
  try {
    for (const [i, c] of cases.entries()) {
      console.log(`[${i + 1}/${cases.length}] ${c.id} ${c.title}`);
      const result = await runCase(db, c, config);
      results.push(result);
      const sc = result.proposal ? `${result.proposal.decision ?? 'null'}/${result.proposal.routing}` : 'brak propozycji';
      console.log(`    -> ${sc} (oczekiwano ${c.expected.decision ?? 'null'}), pierwszy token ${result.timings.firstTokenSec ?? 'n/a'} s, błędy kroków: ${result.stepFailures.length}`);
      const cost = totalCost(readLedger(ledgerFile));
      if (cost > COST_LIMIT_USD) {
        console.error(`PRZERWANO: koszt przebiegu przekroczył USD ${COST_LIMIT_USD} (ADR-005 D-55) — obecnie USD ${cost.toFixed(2)}. Zapytaj właściciela produktu przed dalszym przebiegiem.`);
        aborted = true;
        break;
      }
    }
  } finally {
    globalThis.__hsdDb = undefined;
    db.close();
  }

  const ledger = readLedger(ledgerFile);
  if (outerLedger && ledger.length > 0) appendFileSync(outerLedger, readFileSync(ledgerFile, 'utf8'));
  rmSync(workDir, { recursive: true, force: true });
  if (aborted) return 1;

  const meta = {
    date: new Date().toISOString(),
    commit: gitCommit(),
    businessDate: config.businessDate,
    subset,
    caseIds: cases.map((c) => c.id),
    configuredThresholds: thresholds(config),
    totalCostUsd: totalCost(ledger),
  };
  const report = buildReport(meta, results, runSweep(results, meta.configuredThresholds), ledger);
  const paths = writeReport(join(APP_ROOT, 'eval', 'reports'), report);
  const s = report.summary;
  console.log(`\n${subset ? 'SUBSET — not an MVP result\n' : ''}Decyzje: ${s.decisionCorrect}/${s.fixedCount}, reguły twarde: ${s.hard.correct}/${s.hard.count}, bucket zdjęć: ${s.photoSensitive.pass}/${s.photoSensitive.count}`);
  console.log(`AC-29 p95 pierwszy token: ${report.ac29.firstToken.p95 ?? 'n/a'} s (${report.ac29.pass ? 'PASS' : 'FAIL'}), koszt USD ${meta.totalCostUsd.toFixed(4)}`);
  console.log(`Raport: ${paths.md}\n        ${paths.json}`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`Błąd runnera ewaluacji: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  },
);
