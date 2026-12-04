import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KNOWN_ISSUES } from '@/domain/known-issues';
import { POLICY_RULE_IDS } from '@/domain/types';
import { loadPolicy } from '@/server/policies';

const dir = join(process.cwd(), 'content', 'policies');
const returnsFile = readFileSync(join(dir, 'returns-policy.md'), 'utf8');
const complaintsFile = readFileSync(join(dir, 'complaints-policy.md'), 'utf8');

function headingCount(text: string, id: string): number {
  return text.split(/\r?\n/).filter((l) => l.startsWith(`### ${id} — `)).length;
}

describe('policy documents', () => {
  it.each(POLICY_RULE_IDS)('rule %s has exactly one heading, in the matching file', (id) => {
    const inReturns = headingCount(returnsFile, id);
    const inComplaints = headingCount(complaintsFile, id);
    expect(inReturns + inComplaints).toBe(1);
    expect(id.startsWith('R') ? inReturns : inComplaints).toBe(1);
  });

  it('every heading carries a Polish label', () => {
    for (const line of [...returnsFile.split(/\r?\n/), ...complaintsFile.split(/\r?\n/)]) {
      if (/^### [RC]\d /.test(line)) expect(line).toMatch(/\(PL: .+\)$/);
    }
  });

  it.each(KNOWN_ISSUES.map((i) => [i.issueId, i] as const))('known issue %s is cited verbatim', (_id, issue) => {
    expect(complaintsFile).toContain(issue.issueId);
    expect(complaintsFile).toContain(issue.cardQuote);
  });

  it('both files start with the purpose and the date-computation header', () => {
    for (const text of [returnsFile, complaintsFile]) {
      const [first, second] = text.split(/\r?\n/);
      expect(first).toMatch(/not legal advice/i);
      expect(second).toBe('Dates and day counts are computed by the system; never compute them yourself.');
    }
  });

  it('loadPolicy returns the matching file', () => {
    expect(loadPolicy('return')).toBe(returnsFile);
    expect(loadPolicy('complaint')).toBe(complaintsFile);
    expect(loadPolicy('return')).toBe(loadPolicy('return'));
  });

  it('does not use historical decisions as a source', () => {
    for (const text of [returnsFile, complaintsFile]) {
      expect(text.toLowerCase()).not.toContain('historical');
    }
  });
});
