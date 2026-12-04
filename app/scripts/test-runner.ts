// The one test command (ADR-000 section 10, D-09, ADR-005 D-50/D-51/D-55).
// Order: preflight (real calls) -> lint -> typecheck -> vitest -> e2e -> eval.
// Stops at the first failure. `npm test -- <filter>` runs only the vitest filter.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PREFLIGHT_FAILURE_MESSAGE, runPreflight } from '../tests/preflight/preflight';

interface StageDef {
  name: string;
  requiredFrom: string;
}
interface Manifest {
  currentPhase: string;
  phaseOrder: string[];
  stages: StageDef[];
}
interface StageResult {
  name: string;
  status: 'passed' | 'failed' | 'not built';
  durationMs: number;
  note?: string;
}

const COST_WARNING_USD = 5;
const root = process.cwd();
const filter = process.argv.slice(2);
const isFullRun = filter.length === 0;

const manifest: Manifest = JSON.parse(readFileSync(join(root, 'tests', 'stages.json'), 'utf8'));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const ledgerDir = join(root, 'tests', '.ledger');
mkdirSync(ledgerDir, { recursive: true });
const ledgerFile = join('tests', '.ledger', `${stamp}.jsonl`);
const vitestJson = join(ledgerDir, `${stamp}.vitest.json`);

process.env.MODEL_LEDGER_FILE = ledgerFile;
process.env.PREFLIGHT_OK = '1';

const results: StageResult[] = [];
let tests = { passed: 0, failed: 0, skipped: 0, total: 0 };

function isRequired(stage: StageDef): boolean {
  const required = manifest.phaseOrder.indexOf(stage.requiredFrom);
  const current = manifest.phaseOrder.indexOf(manifest.currentPhase);
  return required !== -1 && current !== -1 && required <= current;
}

function quote(arg: string): string {
  return /^[\w./:=@-]+$/.test(arg) ? arg : JSON.stringify(arg);
}

function runCommand(name: string, command: string): boolean {
  console.log(`\n=== ${name}: ${command}`);
  const started = Date.now();
  const child = spawnSync(command, { shell: true, stdio: 'inherit', cwd: root, env: process.env });
  const ok = child.status === 0;
  results.push({ name, status: ok ? 'passed' : 'failed', durationMs: Date.now() - started });
  return ok;
}

function readVitestCounts(): void {
  if (!existsSync(vitestJson)) return;
  const report = JSON.parse(readFileSync(vitestJson, 'utf8')) as {
    numPassedTests?: number;
    numFailedTests?: number;
    numPendingTests?: number;
    numTodoTests?: number;
    numTotalTests?: number;
  };
  tests = {
    passed: report.numPassedTests ?? 0,
    failed: report.numFailedTests ?? 0,
    skipped: (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0),
    total: report.numTotalTests ?? 0,
  };
}

interface LedgerLine {
  kind: string;
  requestId: string;
  model: string;
  costUsd?: number;
}

function readLedger(): LedgerLine[] {
  const file = join(root, ledgerFile);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as LedgerLine);
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function printSummary(): number {
  readVitestCounts();
  const ledger = readLedger();
  const totalCost = ledger.reduce((sum, entry) => sum + (entry.costUsd ?? 0), 0);
  const failed = results.some((r) => r.status === 'failed');
  const skippedViolation = isFullRun && tests.skipped > 0;

  console.log('\n================ PODSUMOWANIE ================');
  if (!isFullRun) {
    console.log('FILTERED RUN — nie jest weryfikacją (ADR-000 §10)');
  }
  console.log(`Faza: ${manifest.currentPhase}`);
  for (const r of results) {
    console.log(`  ${r.name.padEnd(10)} ${r.status.padEnd(10)} ${seconds(r.durationMs)}${r.note ? `  ${r.note}` : ''}`);
  }
  console.log(
    `Testy (vitest): passed=${tests.passed} failed=${tests.failed} skipped=${tests.skipped} total=${tests.total}`,
  );
  if (skippedViolation) {
    console.log('BŁĄD: pełny przebieg wymaga skipped = 0');
  }
  console.log(`Koszt modeli: $${totalCost.toFixed(6)} (${ledger.length} wywołań w ${ledgerFile})`);
  if (totalCost > COST_WARNING_USD) {
    console.log(`OSTRZEŻENIE: koszt przebiegu przekracza USD ${COST_WARNING_USD} (ADR-005 D-55) — zapytaj właściciela produktu`);
  }
  const kinds = [...new Set(ledger.map((e) => e.kind))];
  console.log('Identyfikatory generacji (ledger):');
  if (ledger.length === 0) console.log('  (brak)');
  for (const kind of kinds) {
    const ids = ledger.filter((e) => e.kind === kind).map((e) => `${e.requestId} [${e.model}]`);
    console.log(`  ${kind}: ${ids.join(', ')}`);
  }
  const ok = !failed && !skippedViolation && tests.failed === 0;
  console.log(`WYNIK: ${ok ? 'OK' : 'BŁĄD'}${isFullRun ? '' : ' (przebieg filtrowany)'}`);
  return ok ? 0 : 1;
}

async function main(): Promise<number> {
  // Stage 1: preflight (real calls, always).
  console.log('=== preflight: prawdziwe wywołania vision, agent i Jev');
  const preflightStart = Date.now();
  try {
    await runPreflight();
    results.push({ name: 'preflight', status: 'passed', durationMs: Date.now() - preflightStart });
  } catch (error) {
    results.push({ name: 'preflight', status: 'failed', durationMs: Date.now() - preflightStart });
    console.error(`\n${PREFLIGHT_FAILURE_MESSAGE}`);
    console.error(`Powód: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  if (!runCommand('lint', 'npm run lint')) return printSummary();
  if (!runCommand('typecheck', 'npm run typecheck')) return printSummary();

  const vitestArgs = [
    'vitest',
    'run',
    ...(isFullRun ? ['--coverage'] : []),
    '--reporter=default',
    '--reporter=json',
    `--outputFile.json=${vitestJson}`,
    ...filter.map(quote),
  ];
  if (!runCommand('vitest', `npx ${vitestArgs.join(' ')}`)) return printSummary();

  if (isFullRun) {
    const optional: Array<{ stage: string; command: string }> = [
      { stage: 'e2e', command: 'npx playwright test' },
      { stage: 'eval', command: 'npx tsx eval/run-eval.ts' },
    ];
    for (const { stage, command } of optional) {
      const def = manifest.stages.find((s) => s.name === stage);
      if (!def) continue;
      if (!isRequired(def)) {
        results.push({
          name: stage,
          status: 'not built',
          durationMs: 0,
          note: `not built (required from ${def.requiredFrom})`,
        });
        console.log(`\n=== ${stage}: not built (required from ${def.requiredFrom})`);
        continue;
      }
      if (!runCommand(stage, command)) return printSummary();
    }
  }
  return printSummary();
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
