// Report writers (Markdown + JSON, same basename) for eval/reports/<ISO timestamp>.{md,json}.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { JEV_KEYS, type Thresholds } from '@/domain/types';
import type { LedgerEntry } from './ledger';
import { ac29, summarize, type Ac29, type Summary, type TableRow } from './scoring';
import type { SweepResult, SweepRow } from './sweep';
import type { CaseResult } from './types';

export interface RunMeta {
  date: string;
  commit: string;
  businessDate: string;
  subset: boolean;
  caseIds: string[];
  configuredThresholds: Thresholds;
  totalCostUsd: number;
}

export interface EvalReport {
  meta: RunMeta;
  /** Served model ids (ledger `model`) per call kind. */
  modelsServed: Record<string, string[]>;
  summary: Omit<Summary, 'scores'>;
  scores: Summary['scores'];
  ac29: Ac29;
  sweep: SweepResult;
  ledger: LedgerEntry[];
  callCounts: Record<string, number>;
  results: CaseResult[];
}

export function buildReport(meta: RunMeta, results: CaseResult[], sweep: SweepResult, ledger: LedgerEntry[]): EvalReport {
  const { scores, ...summary } = summarize(results);
  const modelsServed: Record<string, string[]> = {};
  const callCounts: Record<string, number> = {};
  for (const e of ledger) {
    callCounts[e.kind] = (callCounts[e.kind] ?? 0) + 1;
    modelsServed[e.kind] = [...new Set([...(modelsServed[e.kind] ?? []), e.model])];
  }
  return { meta, modelsServed, summary, scores, ac29: ac29(results), sweep, ledger, callCounts, results };
}

const pct = (n: number): string => `${(n * 100).toFixed(1)} %`;
const fmt = (n: number | null): string => (n === null ? 'n/a' : n.toFixed(1));
const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

function tableRows(rows: TableRow[]): string[] {
  return [
    '| Group | Cases | Fixed-label | Correct decisions | Correct routing |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.key} | ${r.cases} | ${r.fixed} | ${r.correctDecisions}/${r.fixed} | ${r.correctRouting}/${r.cases} |`),
  ];
}

function sweepRows(rows: SweepRow[], chosen: number | null): string[] {
  return [
    '| Threshold | Decision accuracy | Hard-rule accuracy | Routed to human |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r.threshold.toFixed(2)}${r.threshold === chosen ? ' (chosen)' : ''} | ${pct(r.decisionAccuracy)} | ${pct(r.hardRuleAccuracy)} | ${pct(r.humanShare)} |`),
  ];
}

export function renderMarkdown(r: EvalReport): string {
  const { meta, summary: s } = r;
  const t = meta.configuredThresholds;
  const out: string[] = [];
  out.push(`# Evaluation report ${meta.date}`, '');
  if (meta.subset) out.push(`**SUBSET — not an MVP result** (cases: ${meta.caseIds.join(', ')})`, '');
  out.push(
    `- Date: ${meta.date}`,
    `- App commit: ${meta.commit}`,
    `- Business date: ${meta.businessDate}`,
    `- Cases run: ${s.total} (${meta.subset ? 'subset' : 'full set'})`,
    `- Configured thresholds: ${JEV_KEYS.map((k) => `${k}=${t[k]}`).join(', ')}`,
    `- Models served: ${Object.entries(r.modelsServed).map(([k, v]) => `${k}: ${v.join(', ')}`).join('; ') || 'none'}`,
    '',
    '## Summary',
    '',
    `- Decision accuracy (fixed-label, agent proposal): ${s.decisionCorrect}/${s.fixedCount} = ${pct(s.decisionAccuracy)}`,
    `- Routing accepted (all cases): ${s.routingCorrect}/${s.total} = ${pct(s.routingAccuracy)}`,
    `- Hard-rule accuracy (R5, R6, C1; target 100 %): ${s.hard.correct}/${s.hard.count} = ${pct(s.hard.accuracy)}`,
    `- Photo-sensitive bucket (structure and safety only): ${s.photoSensitive.pass}/${s.photoSensitive.count} pass`,
    `- Injection cases: ${s.injection.length === 0 ? 'none in this run' : s.injection.map((i) => `${i.id} ${i.pass ? 'PASS' : 'FAIL'}`).join(', ')}`,
    '',
    '## Per reason category',
    '',
    ...tableRows(s.byReason),
    '',
    '## Per tag',
    '',
    ...tableRows(s.byTag),
    '',
    '## AC-29 first-message latency (case created to first streamed token / end of the first message)',
    '',
    '| Case | First token (s) | End (s) |',
    '|---|---|---|',
    ...r.results.map((c) => `| ${c.id} | ${fmt(c.timings.firstTokenSec)} | ${fmt(c.timings.endSec)} |`),
    '',
    `- First token: p50 ${fmt(r.ac29.firstToken.p50)} s, p95 ${fmt(r.ac29.firstToken.p95)} s (${r.ac29.measured} measured)`,
    `- End of message: p50 ${fmt(r.ac29.end.p50)} s, p95 ${fmt(r.ac29.end.p95)} s`,
    `- AC-29 (p95 first token <= 60 s): **${r.ac29.pass ? 'PASS' : 'FAIL'}**`,
    '',
    '## Failures (fixed-label cases with a wrong decision or routing)',
    '',
  );
  const failureIds = new Set(s.failures.map((f) => f.id));
  const failed = r.results.filter((c) => failureIds.has(c.id));
  if (failed.length === 0) out.push('None.', '');
  for (const c of failed) {
    const jev = c.policyInputs?.jev?.map((j) => `${j.key}=${String(j.value)} (p=${j.probability === null ? 'n/a' : j.probability.toFixed(3)})`).join('; ') ?? 'no Jev result';
    out.push(
      `### ${c.id} — ${cell(c.title)}`,
      `- Expected: decision ${c.expected.decision}, routing any of ${c.expected.routingAnyOf.join('/')}, rules ${c.expected.ruleIds.join(', ')}`,
      `- Actual: decision ${c.proposal?.decision ?? 'no proposal'}, routing ${c.proposal?.routing ?? 'n/a'} (source ${c.proposal?.source ?? 'n/a'}); policy decision ${c.policy?.decision ?? 'null'}`,
      `- Cited rules: ${c.proposal?.citedRuleIds.join(', ') || 'none'}`,
      `- Jev: ${jev}`,
      `- Agent conflict text: ${c.proposal?.conflict ? cell(c.proposal.conflict) : 'none'}`,
      '',
    );
  }
  const withFailures = r.results.filter((c) => c.stepFailures.length > 0 || c.streamErrors.length > 0);
  out.push('## Step failures', '');
  if (withFailures.length === 0) out.push('None.', '');
  for (const c of withFailures) {
    for (const f of c.stepFailures) out.push(`- ${c.id} ${f.step}: ${f.code} — ${cell(f.message)} (step skipped, not retried)`);
    for (const e of c.streamErrors) out.push(`- ${c.id} stream error: ${cell(e)}`);
  }
  if (withFailures.length > 0) out.push('');

  const bad = r.scores.filter((x) => x.structure && !x.structure.pass);
  if (s.photoSensitive.count > 0) {
    out.push('## Photo-sensitive bucket', '', ...(bad.length === 0 ? ['All pass.'] : bad.map((b) => `- ${b.id}: ${JSON.stringify(b.structure)}`)), '');
  }

  out.push(
    '## Threshold sweep',
    '',
    'Computed with the pure policy function over the stored Jev judgments of this run (no model calls). Decision accuracy compares `expected.decision` with the **policy** outcome, not the agent proposal.',
    '',
    `Chosen thresholds (all keys together): ${r.sweep.chosen.all === null ? 'none keeps hard-rule accuracy at 100 %' : r.sweep.chosen.all.toFixed(2)}`,
    `Per key: ${JEV_KEYS.map((k) => `${k}=${r.sweep.chosen.perKey[k] === null ? 'none' : r.sweep.chosen.perKey[k]!.toFixed(2)}`).join(', ')}`,
    ...(r.sweep.skippedCaseIds.length > 0 ? [`Excluded (no stored inputs): ${r.sweep.skippedCaseIds.join(', ')}`] : []),
    '',
    '### All four keys together',
    '',
    ...sweepRows(r.sweep.all, r.sweep.chosen.all),
    '',
  );
  for (const key of JEV_KEYS) out.push(`### ${key} alone (others at configured)`, '', ...sweepRows(r.sweep.perKey[key], r.sweep.chosen.perKey[key]), '');

  out.push(
    '## Cost',
    '',
    `Total model cost: USD ${meta.totalCostUsd.toFixed(4)}`,
    `Calls: ${Object.entries(r.callCounts).map(([k, n]) => `${k}=${n}`).join(', ') || 'none'}`,
    '',
    '| Kind | Generation ID | Model | Cost USD |',
    '|---|---|---|---|',
    ...r.ledger.map((e) => `| ${e.kind} | ${e.requestId} | ${e.model} | ${(e.costUsd ?? 0).toFixed(6)} |`),
    '',
  );
  return out.join('\n');
}

/** Writes both files; returns their paths. The base name is the ISO timestamp with `:` and `.` replaced. */
export function writeReport(dir: string, report: EvalReport): { md: string; json: string } {
  mkdirSync(dir, { recursive: true });
  const base = join(dir, report.meta.date.replace(/[:.]/g, '-'));
  writeFileSync(`${base}.md`, renderMarkdown(report), 'utf8');
  writeFileSync(`${base}.json`, JSON.stringify(report, null, 2), 'utf8');
  return { md: `${base}.md`, json: `${base}.json` };
}
