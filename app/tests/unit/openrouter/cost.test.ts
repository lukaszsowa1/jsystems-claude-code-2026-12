import { describe, expect, it } from 'vitest';
import { costOf } from '@/server/openrouter/cost';

describe('costOf', () => {
  it('reads usage.cost', () => {
    expect(costOf({ openrouter: { usage: { cost: 0.0123 } } })).toBe(0.0123);
  });
  it('falls back to costDetails.upstreamInferenceCost when cost is 0', () => {
    expect(costOf({ openrouter: { usage: { cost: 0, costDetails: { upstreamInferenceCost: 0.004 } } } })).toBe(0.004);
  });
  it('falls back to upstreamInferenceCost when cost is missing', () => {
    expect(costOf({ openrouter: { usage: { costDetails: { upstreamInferenceCost: 0.002 } } } })).toBe(0.002);
  });
  it('returns null when nothing is reported', () => {
    expect(costOf(undefined)).toBeNull();
    expect(costOf({ openrouter: {} })).toBeNull();
  });
  it('returns 0 when cost is 0 and no upstream cost', () => {
    expect(costOf({ openrouter: { usage: { cost: 0 } } })).toBe(0);
  });
});
