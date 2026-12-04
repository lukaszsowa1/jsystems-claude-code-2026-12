# Brief T24 — Case list

Plan row T24. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent worker:** T20 (`src/components/case-form`, `src/app/page.tsx`) or the case-view worker (`src/app/cases/[id]`, `src/components/{case-view,pipeline-runner,case-chat,decision-panel}`). Do not touch their files, `src/server/**`, `src/domain/**`, `package.json`.

## Read first
PRD §4.11, AC-49, §9.4; ADR-003 §3.6, §4 `CaseListRow`; the real `GET /api/cases` route and `src/server/db/repositories/cases.ts` (`listCases`); `src/lib/messages-pl.ts`; `src/components/ui/*`.

## Editable files
`app/src/app/cases/page.tsx`, `app/src/components/case-list/{CaseList,StatusFilter,Pagination}.tsx`, `app/tests/unit/components/case-list/*.test.tsx`.

## Requirements
Server page reads `searchParams` (`status` all/open/closed, `page`) — in Next 16 `searchParams` is a Promise — and calls `listCases` directly (pages may import server code; components may not). Table columns: Nr, Utworzono (date + time, Polish format), Typ, Produkt, Propozycja, Routing (badge), Status (`Otwarta`/`Zamknięta`), Decyzja ostateczna. Newest first, 50 per page, filter pills `Wszystkie / Otwarte / Zamknięte` as links keeping the query; whole row clickable to `/cases/{id}` (use a link in the first cell + row click handler, keyboard accessible). Empty state `Brak zgłoszeń. Utwórz pierwsze zgłoszenie.` with a link to `/`. Tokens only.

## Tests (TDD, jsdom)
`CaseList` with rows renders all 8 headers and Polish values; empty → exact text + link; filter links have the right `href`; pagination shows page X of Y.

## Manual QA
`npm run dev`, Playwright CLI screenshot `app/test-results/manual/T24-list.png` with a few cases (create them through the UI or API) and `T24-empty.png` (filter `closed` on a fresh DB if empty). Open/closed rows navigate correctly.

## Verify and hand off
`npm test -- tests/unit/components/case-list`, lint, typecheck. Report files, commands with exit codes, screenshots, deviations. Do not commit.
