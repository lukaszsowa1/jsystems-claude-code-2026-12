// System prompt assembly (ADR-001 section 3.8): common + scenario + policy (+ registry rows) + case context.
import { issuesForProduct } from '@/domain/known-issues';
import type { CaseType } from '@/domain/types';
import { loadPolicy } from '@/server/policies';
import { loadPrompt } from '@/server/prompts';

export function registryTable(productId: number | null): string {
  const issues = productId === null ? [] : issuesForProduct(productId);
  const heading = '## Known-issue registry rows for this product';
  if (issues.length === 0) return `${heading}\n\nbrak znanych problemów dla tego produktu (brak karty produktu lub brak wpisów).`;
  const rows = issues.map((i) =>
    [
      i.issueId,
      i.productName,
      i.cardFile,
      i.classification,
      i.remedy,
      i.dateCondition ? `${i.dateCondition.kind} ${i.dateCondition.date}` : 'none',
      i.cardQuote,
    ].join(' | '),
  );
  return [heading, '', 'issueId | product | card file | classification | remedy | date condition | card quote', ...rows].join('\n');
}

export function buildSystemPrompt(input: { type: CaseType; productId: number | null; contextBlock: string }): string {
  const parts = [
    loadPrompt('agent-common').trim(),
    loadPrompt(input.type === 'complaint' ? 'agent-complaint' : 'agent-return').trim(),
    `# Company policy\n\n${loadPolicy(input.type).trim()}`,
  ];
  if (input.type === 'complaint') parts.push(registryTable(input.productId));
  parts.push(input.contextBlock);
  return parts.join('\n\n');
}
