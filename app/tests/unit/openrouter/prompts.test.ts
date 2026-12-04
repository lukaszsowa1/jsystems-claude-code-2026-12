import { describe, expect, it } from 'vitest';
import { loadPrompt } from '@/server/prompts';

describe('loadPrompt', () => {
  it.each(['image-complaint', 'image-return'])('loads %s from content/prompts', (name) => {
    const text = loadPrompt(name);
    expect(text.length).toBeGreaterThan(200);
    expect(text).toMatch(/not_visible/);
    expect(text).toMatch(/600/);
  });
  it('caches the loaded text', () => {
    expect(loadPrompt('image-return')).toBe(loadPrompt('image-return'));
  });
  it('rejects path traversal and unknown names', () => {
    expect(() => loadPrompt('../package')).toThrow();
    expect(() => loadPrompt('does-not-exist')).toThrow();
  });
});
