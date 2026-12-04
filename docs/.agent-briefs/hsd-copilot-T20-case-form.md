# Brief T20 — New case form

Plan row T20. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent worker:** T24 (`src/components/case-list`, `src/app/cases/page.tsx`). Do not touch their files, `src/server/**`, `src/domain/**`, `package.json`.

## Read first
PRD §4.1 steps 1–6, AC-01…AC-10, AC-55, §9.1 (**layout and texts**); ADR-003 §3.2 (**binding**), §5 table rows Load form metadata / Order lookup / Submit, §8 rows Form schema, Reason filter, Future date, Photo checks; ADR-000 §6 (`/api/meta`, `/api/orders/{id}`, `POST /api/cases` contracts and error shapes — read the real route code in `src/app/api/**` for exact JSON); `src/domain/types` (`buildCaseInputSchema`, enums — client may import domain), `src/lib/messages-pl.ts`, `src/components/ui/*`, `src/components/layout/*` (T19).

## Editable files
`app/src/components/case-form/{CaseForm,TypeToggle,OrderLookup,ProductPicker,PhotoUpload,FieldError,useCaseForm}.tsx|ts`, `app/src/app/page.tsx`, `app/tests/unit/components/case-form/*.test.tsx`.

## Requirements
- `page.tsx` (server component): reads meta via the same server function the `/api/meta` route uses (import from `src/server` is allowed in **pages**, not in components) or fetches it; renders `<CaseForm meta={...} />` (client component).
- Single-column card form in PRD §9.1 order with labels and `aria-describedby` errors: segmented `Reklamacja`/`Zwrot`; order number with inline `OrderLookup` area (states: hint `Podaj numer zamówienia, aby wczytać dane (opcjonalnie)`, spinner, summary card with date/status (Polish)/customer/products, `Nie znaleziono zamówienia <n>`), lookup on blur and Enter, previous request aborted (AbortController), ignore non-digit input (show field error from schema code); `ProductPicker` radio list only for multi-product orders (required); prefill **only empty** category/model/purchase date from the order; mismatch warnings list: `<pole>: formularz „X”, zamówienie „Y” — zostaną użyte dane z zamówienia`; reason select filtered by type (switching type clears an incompatible reason); category select (Polish labels); model text; date input `max` = business date; description textarea with counter `n/2000` and `wymagane` marker for complaints; photo drag-and-drop + file input `accept="image/jpeg,image/png,image/webp"`, client checks size ≤ 10 MB and MIME/extension (jpeg/jpg/png/webp — `laptop-1.png` passes), preview via object URL (revoked on remove/unmount), `Usuń zdjęcie` button; errors exact from messages-pl (`Dozwolone formaty: JPEG, PNG, WebP`, `Plik przekracza limit 10 MB`).
- Validation: run `buildCaseInputSchema(businessDate)` on submit (and on blur per field), map codes to Polish; photo required (`Dodaj zdjęcie urządzenia` — add to your hand-off list if missing from messages-pl). Submit `Przeanalizuj zgłoszenie` sends `multipart/form-data` to `POST /api/cases`, disabled while in flight (no double submit), success → `router.push('/cases/' + caseId)`; server field errors map back onto fields; other errors in an alert at the top; values always kept.
- Visual: tokens only (T19 primitives), pill buttons, 8 px input radius, 14px 18px padding.

## Tests (TDD, component tests with jsdom + Testing Library; `fetch` is the browser API — for component tests you may stub `global.fetch` for `/api/orders` and `/api/cases` responses because these are our own endpoints, **not** model calls; base the stub JSON on a real response you capture first from `npm run dev` with `curl` and paste in the hand-off, per AGENTS.md "mock from a real capture")
Reason cleared when switching Reklamacja → Zwrot with "battery issue" selected and 3 return options shown; complaint description 9 spaces + 1 char → `Opis jest wymagany dla reklamacji`; return without description valid; future date → AC-04 text with the business date; `.gif` → format error and no upload; 10 MB + 1 → size error; order found → empty fields prefilled, filled differing field → warning and not overwritten; multi-product → radio required; submit disabled while pending; server 400 field errors shown under fields.

## Manual QA (required)
`npm run dev`; Playwright CLI at 1440×900: screenshots `app/test-results/manual/T20-{empty,errors,order-found,mismatch,photo}.png`; real submit with `assets/example-images/laptop-2.webp` and order 1 → lands on `/cases/<id>` (that page may be a placeholder until T21). No console errors. Compare with `assets/homepage.png` (maroon primary, Poppins, pills, 16 px card radius).

## Verify and hand off
`npm test -- tests/unit/components/case-form`, lint, typecheck, build. Report files, commands, captured real responses used for stubs, screenshots, new message keys needed, deviations. Do not commit.
