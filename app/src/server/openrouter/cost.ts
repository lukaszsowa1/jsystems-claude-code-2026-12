/** Cost in USD from the OpenRouter provider metadata: usage.cost, fallback costDetails.upstreamInferenceCost. */
export function costOf(providerMetadata: unknown): number | null {
  const usage = (
    providerMetadata as
      | { openrouter?: { usage?: { cost?: unknown; costDetails?: { upstreamInferenceCost?: unknown } } } }
      | undefined
  )?.openrouter?.usage;
  const cost = typeof usage?.cost === 'number' ? usage.cost : undefined;
  const upstream = usage?.costDetails?.upstreamInferenceCost;
  // OpenRouter reports cost 0 for some routes (e.g. BYOK); fall back to the upstream inference cost.
  if (!cost && typeof upstream === 'number') return upstream;
  return cost ?? null;
}
