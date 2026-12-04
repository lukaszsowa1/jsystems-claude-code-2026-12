# Brief T06 — Known-issue registry

Plan row T06. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent workers:** T11 (`src/server/config`, `src/lib/messages-pl.ts`) and T12 (`src/server/images`). Do not touch their files or `package.json`.

## Read first
`app/AGENTS.md`; PRD §8.3 "Known issues from product cards" table; ADR-001 §3.4 (`PRODUCT_CARD`, `KNOWN_ISSUES`), §3.5 (registry); the types in `app/src/domain/types` (from T05: `KnownIssueClassification`, `REMEDIES`, `KnownIssueResult`). Product cards: `course-materials/exercise-data/kb/*.md` (12 files; each has `- **ID w bazie:** <n>` and a `## Znane problemy (dla agenta obslugi reklamacji)` section). Cards are written without Polish diacritics — quote them **verbatim**.

## Editable files
`app/src/domain/known-issues/index.ts` (+ `registry.ts` if you split), `app/tests/unit/domain/known-issues/*.test.ts`.

## Contract
```ts
export type KnownIssue = { issueId: string; productId: number; productName: string; cardFile: string;
  classification: KnownIssueClassification; remedy: Remedy;
  dateCondition: { kind: 'purchasedOnOrAfter' | 'purchasedOnOrBefore'; date: string } | null;
  cardQuote: string };
export type ProductCard = { productId: number; productName: string; cardFile: string };
export const PRODUCT_CARDS: readonly ProductCard[];       // all 12 cards
export const KNOWN_ISSUES: readonly KnownIssue[];
export function cardForProduct(productId: number): ProductCard | null;
export function issuesForProduct(productId: number): KnownIssue[];
export function evaluateDateCondition(issue: KnownIssue, purchaseDateIso: string): boolean | 'not_applicable';
```
Rows (PRD 8.3 + ADR-001 §3.5):
| issueId | product | classification | remedy | dateCondition |
|---|---|---|---|---|
| `nexon-x15-battery` | Nexon X15 | qualifying | battery_or_device_replacement | purchasedOnOrAfter 2025-10-01 |
| `nexon-x15-creator-battery-not-affected` | Nexon X15 Creator | informational | none | — |
| `aurix-probook-14-oled-flicker` | Aurix ProBook 14 | not_qualifying | firmware_update | — |
| `aurix-view-27q-dead-subpixels` | Aurix View 27Q | not_qualifying | within_norm | — |
| `pixelon-p9-pro-back-glass` | Pixelon P9 Pro | user_damage | paid_repair_offer | — |
| `velar-watch-2-diving` | Velar Watch 2 | user_damage | none | — |
| `sonicwave-anc-700-earcup-crackle` | SonicWave ANC 700 | qualifying | unit_replacement | purchasedOnOrBefore 2024-10-31 |
| `nexon-x13-air-hinges` | Nexon X13 Air | informational | none | — |
| `nexon-tab-s8-stylus-separate` | Nexon Tab S8 | informational | none | — |
Pixelon P9 Lite, Velar Slim 17, PrimeLink AX6 Router: card present, no issue. Product IDs and `cardFile` names come from the cards themselves — read them; do not guess. `cardQuote` = the exact sentence(s) from the "Znane problemy" section relevant to the issue (the whole paragraph is fine).
`evaluateDateCondition`: no condition → `'not_applicable'`; compare ISO strings (use `compareIso` from `@/domain/dates` — relative import inside `domain/` is fine).

## Tests (TDD: Red first)
1. **Registry ↔ cards (TAC-001-09):** the test reads the card files from `process.env.KB_DIR ?? path.resolve(__dirname, '<relative path to>/course-materials/exercise-data/kb')` with `node:fs` (tests may do I/O; the domain module may not). For every issue: `cardQuote` is a substring of that card's "Znane problemy" section; card's `ID w bazie` equals `productId`; every card file has exactly one `PRODUCT_CARDS` entry and vice versa. Show the mutation check in your report: change one character of one quote → test fails → revert.
2. Date conditions: X15 2025-09-30 → false, 2025-10-01 → true; SonicWave 2024-10-31 → true, 2024-11-01 → false; no condition → 'not_applicable'.
3. `issuesForProduct` for Pixelon P9 Lite → []; `cardForProduct(999)` → null.

## Verify and hand off
`npm test -- tests/unit/domain/known-issues`, `npm run lint`, `npm run typecheck`. Report files, commands with exit codes (Red and Green), product IDs found, deviations. Do not commit.
