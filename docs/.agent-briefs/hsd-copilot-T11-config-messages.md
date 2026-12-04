# Brief T11 — Server config and Polish messages

Plan row T11. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent workers:** T06 (`src/domain/known-issues`) and T12 (`src/server/images`). Do not touch their files or `package.json`.

## Read first
`app/AGENTS.md`; ADR-000 §7 (all env vars, defaults), D-07, D-08; ADR-005; PRD AC-03, AC-04, AC-05, AC-10, AC-16, AC-17, AC-26, AC-33, AC-43…AC-46, §9 texts; ADR-003 §3 (Polish labels: reason table §3.2, buttons, panel texts, empty states); `app/src/domain/types` (from T05: `CASE_INPUT_ERROR_CODES`, enums).

## Editable files
`app/src/server/config/index.ts`, `app/src/lib/messages-pl.ts`, `app/tests/unit/config/*.test.ts`, `app/tests/unit/messages/*.test.ts`, and `app/tests/preflight/preflight.ts` **only** to replace its private env reading with `getConfig()` if that is a clean drop-in (otherwise leave it and say so).

## `server/config`
- Zod schema over `process.env` for every ADR-000 §7 variable with its default; numbers coerced; thresholds in [0,1]; `BUSINESS_DATE` must be a valid ISO date (`isIsoDate` from domain); `VISION_MODEL`/`AGENT_MODEL` default to `LLM_MODEL`, `ANALYTICS_MODEL` to `AGENT_MODEL`; paths (`DATABASE_PATH`, `KB_DIR`, `SAMPLE_DATA_LOADER`) resolved to absolute paths relative to the app root (`process.cwd()` when it contains `package.json` named for the app; document the rule).
- `getConfig(): Config` memoised; `loadConfig(env: Record<string,string|undefined>): Config` pure (used by tests). Invalid value → throws `ConfigError` whose message names the variable, e.g. `Nieprawidłowa wartość zmiennej BUSINESS_DATE: …`.
- `thresholds(config): Thresholds` helper mapping the four `JEV_THRESHOLD_*` vars to `JevKey`s. `configSnapshot(config)` returning the non-secret values stored with each case (model IDs, thresholds, image settings, business date) — **never the API key**.
- `OPENROUTER_API_KEY` required: missing → ConfigError naming it (message must not contain any key value).

## `lib/messages-pl`
- One module, keyed by code. Must contain **exact** PRD strings:
  - `DESCRIPTION_REQUIRED`: `Opis jest wymagany dla reklamacji`
  - `PURCHASE_DATE_IN_FUTURE`: function of business date → `Data zakupu nie może być późniejsza niż data bieżąca (2026-07-01)`
  - `UNSUPPORTED_IMAGE` / client format: `Dozwolone formaty: JPEG, PNG, WebP`; `FILE_TOO_LARGE`: `Plik przekracza limit 10 MB`
  - `ORDER_NOT_FOUND`: fn(n) → `Nie znaleziono zamówienia <n>`; `ORDER_NOT_FOUND_PANEL`: `Nie znaleziono zamówienia — decyzja na podstawie danych z formularza`
  - step failure: fn(stepPl) → `Krok <step> nie powiódł się`; `STEP_SKIPPED_REASON`: fn(stepPl) → `brak wyniku kroku <step>`; Polish step names: `Weryfikacja zamówienia`, `Analiza zdjęcia`, `Reguły`, `Ocena Jev`, `Propozycja decyzji`
  - `AGENT_UNAVAILABLE`: `Asystent jest niedostępny — podejmij decyzję ręcznie`; `CHAT_FAILED`: `Nie udało się uzyskać odpowiedzi. Spróbuj ponownie.`
  - routing labels: `Gotowe do zatwierdzenia`, `Wymaga weryfikacji przez człowieka`, `Potrzebne informacje od klienta`; `LOW_CONFIDENCE`: `niska pewność`; `REVISED_PROPOSAL`: `Zmieniona propozycja`; `HARD_RULE_CONFLICT`: fn(rule, jevDecision) → `Reguła nadrzędna: <rule>; Jev rekomendował: <decision>`; `NO_CARD`: `brak karty produktu — brak danych o znanych problemach`; `ORDER_UNVERIFIED`: `zamówienie niezweryfikowane`; `ORDER_NOT_COMPLETED`: fn(status) → `zamówienie nie zostało zrealizowane (status: <status>)`; `MANDATORY_NOTICE`: `To jest propozycja decyzji przygotowana przez AI. Ostateczną decyzję podejmuje pracownik.`; `CASE_LIST_EMPTY`: `Brak zgłoszeń. Utwórz pierwsze zgłoszenie.`; `ORDER_HINT`: `Podaj numer zamówienia, aby wczytać dane (opcjonalnie)`; `BUSINESS_DATE_CHIP`: fn(d) → `Data biznesowa: <d>`; `SQL_ONLY_SELECT`: `Dozwolone są tylko pojedyncze zapytania SELECT`; `ANALYTICS_FAILED`: `Nie udało się odpowiedzieć na to pytanie`; `STATS_EMPTY`: `Brak zamkniętych zgłoszeń`.
  - Every `CASE_INPUT_ERROR_CODES` code from T05 has a Polish message (write sensible Polish for those the PRD does not quote, e.g. `MODEL_REQUIRED`: `Podaj nazwę modelu`; `OVERRIDE_REASON_TOO_SHORT`: `Powód musi mieć co najmniej 10 znaków`).
  - Labels: reason categories (ADR-003 §3.2 table), equipment categories (laptop→Laptop, smartphone→Smartfon, tablet→Tablet, monitor→Monitor, headphones→Słuchawki, smartwatch→Smartwatch, router→Router), case types (`Reklamacja`, `Zwrot`), decisions (`Uznanie`/accept, `Odrzucenie`/reject, `Częściowy zwrot`/partial_refund), outcomes (Polish), order statuses (completed→zrealizowane, cancelled→anulowane, pending→oczekujące), decision source (`AI`, `pracownik`).
  - Export a `t` object or named constants; keep it framework-free (no React), importable by server and client.

## Tests (TDD)
- Config: defaults with only the key set; `VISION_MODEL` falls back to `LLM_MODEL`; `BUSINESS_DATE=2026-13-01` → error naming the variable; threshold 1.5 → error; missing key → error naming `OPENROUTER_API_KEY`; `configSnapshot` contains no key.
- Messages: exact-string assertions for each PRD-quoted string above (TAC-003-02); every `CASE_INPUT_ERROR_CODES` code mapped; all 9 reasons and 7 categories labelled.

## Verify and hand off
`npm test -- tests/unit/config tests/unit/messages`, `npm run lint`, `npm run typecheck` (Red then Green evidence). Report files, commands with exit codes, deviations. Do not commit.
