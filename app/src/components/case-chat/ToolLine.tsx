// One muted line per tool use (PRD AC-37, ADR-003 3.4). Only the three read-only tools and record_proposal are known.
type ToolPartLike = { type: string; state?: string; input?: unknown };

function queryOf(input: unknown): string {
  const query = typeof input === 'object' && input !== null ? (input as { query?: unknown }).query : undefined;
  return typeof query === 'string' ? query : '';
}

const DONE: Record<string, (input: unknown) => string> = {
  lookup_order: () => 'Sprawdzono zamówienie',
  lookup_customer_history: () => 'Sprawdzono historię klienta',
  search_product_cards: (input) => `Przeszukano karty produktów: „${queryOf(input)}”`,
  record_proposal: () => 'Zapisano propozycję',
};

const RUNNING: Record<string, (input: unknown) => string> = {
  lookup_order: () => 'Sprawdzam zamówienie…',
  lookup_customer_history: () => 'Sprawdzam historię klienta…',
  search_product_cards: (input) => `Przeszukuję karty produktów: „${queryOf(input)}”…`,
  record_proposal: () => 'Zapisuję propozycję…',
};

export function isKnownToolPart(type: string): boolean {
  return type.startsWith('tool-') && type.slice(5) in DONE;
}

export function ToolLine({ part }: { part: ToolPartLike }) {
  const name = part.type.slice(5);
  const text = part.state === 'output-available' ? DONE[name](part.input) : RUNNING[name](part.input);
  return <p className="my-1 text-sm text-text-muted">{text}</p>;
}
