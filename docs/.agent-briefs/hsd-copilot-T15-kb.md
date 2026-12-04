# Brief T15 — Product-card knowledge base (loader + search)

Plan row T15. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent workers:** T13 (`src/server/openrouter`, `src/server/image-analysis`) or T14 (`src/server/jev`). Do not touch their files or `package.json`.

## Read first
PRD AC-37; ADR-001 §3.8 tools table (`search_product_cards`); ADR-000 §4 (`server/kb`); `app/src/server/config` (`KB_DIR`); `app/src/domain/known-issues` (`PRODUCT_CARDS`). Cards: `course-materials/exercise-data/kb/*.md` (Polish without diacritics; headings `#`, `##`).

## Editable files
`app/src/server/kb/index.ts`, `app/tests/unit/kb/*.test.ts`.

## Contract
```ts
export type CardSection = { file: string; productId: number | null; productName: string; heading: string; text: string };
export function loadCards(kbDir?: string): CardSection[];           // cached; splits each card by '## ' headings, keeps the title section too
export function searchProductCards(query: string, opts?: { kbDir?: string; limit?: number }): CardSection[];  // top 3 by default
```
Search: lower-case, strip Polish diacritics from the query (`ą→a, ć→c, ę→e, ł→l, ń→n, ó→o, ś→s, ź→z, ż→z`) because cards have none; tokenize on non-letters/digits; drop tokens shorter than 3 chars; score = Σ occurrences of each token in heading (×3) + text (×1) + product name (×2); ties → file name order; return only sections with score > 0. Query > 200 chars → throw `RangeError('QUERY_TOO_LONG')`; empty query → [].

## Tests (TDD)
`bateria` and `baterią` both return the Nexon X15 "Znane problemy" section first; `Pixelon P9 Pro szkło` finds the P9 Pro card; `xyz123` → []; 201-char query throws; every card has a section with heading containing "Znane problemy"; `productId` parsed from `ID w bazie`.

## Verify and hand off
`npm test -- tests/unit/kb`, lint, typecheck. Report files, commands with exit codes, deviations. Do not commit.
