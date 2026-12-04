import { describe, expect, it } from 'vitest';
import { buildSystemPrompt, registryTable } from '@/server/agent/prompt';
import { loadPolicy } from '@/server/policies';
import { loadPrompt } from '@/server/prompts';

const CONTEXT = '<case_context>\n{}\n</case_context>\n<customer_text>\nopis\n</customer_text>';

describe('buildSystemPrompt', () => {
  it('complaint: common + complaint scenario + complaints policy + registry rows + context, in that order', () => {
    const prompt = buildSystemPrompt({ type: 'complaint', productId: 1, contextBlock: CONTEXT });
    const order = [
      loadPrompt('agent-common').trim(),
      loadPrompt('agent-complaint').trim(),
      loadPolicy('complaint').trim(),
      '## Known-issue registry rows for this product',
      CONTEXT,
    ].map((part) => prompt.indexOf(part));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(prompt).not.toContain(loadPolicy('return').trim());
    expect(prompt).not.toContain(loadPrompt('agent-return').trim());
  });

  it('return: return scenario and returns policy, no registry rows', () => {
    const prompt = buildSystemPrompt({ type: 'return', productId: 1, contextBlock: CONTEXT });
    expect(prompt).toContain(loadPrompt('agent-return').trim());
    expect(prompt).toContain(loadPolicy('return').trim());
    expect(prompt).not.toContain(loadPrompt('agent-complaint').trim());
    expect(prompt).not.toContain(loadPolicy('complaint').trim());
    expect(prompt).not.toContain('nexon-x15-battery');
  });

  it('a product without registry rows says so instead of listing rows', () => {
    expect(registryTable(null)).toContain('brak');
    expect(registryTable(4)).toContain('brak');
    expect(registryTable(1)).toContain('nexon-x15-battery');
  });
});

describe('agent prompt files', () => {
  const common = loadPrompt('agent-common');
  it('state the non-negotiables', () => {
    for (const fragment of ['Polish', 'customer_text', 'record_proposal', 'hard', 'system prompt', 'Nie mogę zastosować się']) {
      expect(common).toContain(fragment);
    }
  });

  it('give the first-message structure in both scenarios', () => {
    for (const name of ['agent-complaint', 'agent-return']) {
      const prompt = loadPrompt(name);
      const positions = ['### Dzień dobry', '### Propozycja decyzji', '### Uzasadnienie', '### Następne kroki'].map((h) => prompt.indexOf(h));
      expect(positions.every((i) => i >= 0)).toBe(true);
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
      for (const routing of ['Gotowe do zatwierdzenia', 'Wymaga weryfikacji przez człowieka', 'Potrzebne informacje od klienta']) {
        expect(prompt).toContain(routing);
      }
    }
  });
});
