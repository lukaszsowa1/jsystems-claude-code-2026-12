# ADR-003: Frontend

**Date:** 2026-12-03
**Status:** Accepted
**Relates to:** [`000-main-architecture.md`](000-main-architecture.md), [PRD](../PRD.md) Section 9, [design guidelines](../design-guidelines.md)

---

## 1. Scope

Covers the Phase 1 UI:
- pages and routing;
- the form with client validation and order lookup;
- step orchestration and the processing view;
- the case view (chat + decision panel);
- confirm and override;
- the fact-correction dialog;
- the case list;
- the visual system (JSystems tokens), accessibility and Manual QA.

Does not cover: API semantics (ADR-000 Section 6, ADR-001), and the Phase 2/3 pages (ADR-004, which reuse the components here).

---

## 2. Technology Documentation References

| Library | Context7 ID or official docs | Used for |
|---|---|---|
| Next.js | `/vercel/next.js` | App Router pages, server components for initial data, `next/font` (Poppins) |
| AI SDK UI | `/websites/ai-sdk_dev_ai-sdk-ui` | `useChat` with `id`, initial `messages`, `DefaultChatTransport` with `prepareSendMessagesRequest`, data parts, `status`, `error`, `regenerate` |
| AI SDK | `/websites/ai-sdk_dev` | `UIMessage` typing with custom data parts (`data-proposal`, `data-panel`) and tool parts |
| Tailwind CSS 4 | https://tailwindcss.com/docs/theme | Theme variables generated from `assets/design-tokens.json` |
| react-markdown | https://github.com/remarkjs/react-markdown | Rendering agent Markdown without raw HTML |
| Playwright | https://playwright.dev/docs/input#upload-files | `setInputFiles` with `assets/example-images/*` |

---

## 3. Component Design

### 3.1 Pages and navigation

| Route | Rendering | Content |
|---|---|---|
| `/` | server component shell + client form | New case form (PRD 9.1); after a successful `POST /api/cases`, navigate to `/cases/{id}` |
| `/cases` | server component (reads the list through the repository) + client filter | Case list (PRD 9.4) |
| `/cases/{id}` | server component loads the case view model; client components for processing, chat and panel | Processing view while AI steps are incomplete, then the case view (PRD 9.2, 9.3) |
| `/analytics`, `/stats` | Phase 2/3 | ADR-004 |

- The **shared header** contains the logo (`assets/logo-white.svg` on a dark header bar), the navigation (`Nowe zgłoszenie`, `Zgłoszenia`; Phase 2/3 links hidden until built) and the business date chip `Data biznesowa: 2026-07-01` (from `GET /api/meta` or server config).
- Reloading `/cases/{id}` at any time restores the correct state from the server: steps, messages, panel.

### 3.2 New case form (`components/case-form`)

- A controlled form validated by the **same Zod schema** used by `POST /api/cases` (shared from `domain/types`). Client validation gives immediate messages; the server re-validates.
- **Case type:** a two-option segmented control (`Reklamacja` / `Zwrot`). Changing it filters the reason categories and clears an incompatible reason (AC-02), and toggles whether the description is required.
- **Reason categories:** a select with Polish labels, mapped to the 9 data values:

  | Polish label | Data value |
  |---|---|
  | Problem z baterią | battery issue |
  | Problemy z łącznością | connectivity issues |
  | Uszkodzenie w transporcie | damaged in transport |
  | Wada fabryczna | manufacturing defect |
  | Problemy z wydajnością | performance issues |
  | Wada ekranu | screen defect |
  | Zmiana decyzji | changed mind |
  | Nie spełnia oczekiwań | does not meet expectations |
  | Dostarczono niewłaściwy produkt | wrong item delivered |

- **Equipment category:** a select of the 7 categories (`laptop`, `smartphone`, `tablet`, `monitor`, `headphones`, `smartwatch`, `router`) with Polish labels.
- **Order number:**
  - Lookup runs on blur, and on Enter in the field: `GET /api/orders/{id}`, debounced, with the previous request aborted.
  - States: empty hint / spinner / summary card / "Nie znaleziono zamówienia {n}".
  - For a multi-product order, a product radio list is shown (required).
  - Prefill only fills empty fields. Differences are listed as warnings and not overwritten (AC-09).
- **Purchase date:** a native `<input type="date">` with `max` = business date. A value after the business date shows the AC-04 message.
- **Description:** a textarea with a character counter `n/2000` and a `wymagane` marker for complaints. Minimum 10 characters after trimming for complaints.
- **Photo:**
  - Drag-and-drop zone + file input with `accept="image/jpeg,image/png,image/webp"`.
  - The client checks the size (≤ 10 MB) and the MIME type for instant feedback. The server's magic-byte check is authoritative: a mismatched extension such as `laptop-1.png` must pass.
  - The preview uses an object URL. A remove button clears it.
- **Submit:** `Przeanalizuj zgłoszenie`, which sends `multipart/form-data`. It is disabled while the request is in flight, which prevents double submit.
- **Errors:** server field errors map back onto the fields; other errors show in an alert at the top. Entered values are always kept (AC-06).

### 3.3 Step orchestration and processing view (`components/pipeline-runner`)

- **A client hook `usePipeline(caseId, initialSteps)` drives the AI steps.** For each step in order that is `pending`, it calls `POST /api/cases/{id}/steps/{step}`. After `jev` is done or skipped, it starts the first message through the chat hook (Section 3.4).
- **Progress list:** five rows, in this order:
  1. `Weryfikacja zamówienia` (done at creation)
  2. `Analiza zdjęcia`
  3. `Reguły` (done at creation)
  4. `Ocena Jev`
  5. `Propozycja decyzji`

  Each row shows an icon for its state: pending, spinner, check, error, or skipped.
- **On a failed step**, the row shows the Polish error and two buttons, `Ponów` and `Kontynuuj bez tego kroku`. The hook pauses until the user picks one. Nothing is auto-retried.
- **Switch to the case view:** the processing view switches as soon as the first-message stream starts (status `streaming`). While the first message streams, the panel already shows the rules, the image analysis and Jev.
- **On reload mid-pipeline**, the hook resumes from the stored step states. A step stored as `running` older than `STEP_TIMEOUT_MS` is treated as `failed`; the server marks it on read.

### 3.4 Chat (`components/case-chat`)

- **`useChat` setup:**
  - `id = caseId` and `messages` = the stored `UIMessage[]` from the case view model.
  - `DefaultChatTransport` to `/api/cases/{id}/chat`, with `prepareSendMessagesRequest` sending only the case ID and the last user message, or `{ trigger: "initial-proposal" }` (ADR-000 D-06).
  - The implementing agent confirms the exact API for a request without a user message in the installed AI SDK version (Context7 `/websites/ai-sdk_dev_ai-sdk-ui`). The trigger must not create a visible user bubble.
- **Rendering:**
  - Assistant text parts go through `react-markdown`, with raw HTML disabled and links opening in a new tab with `rel="noopener noreferrer"`.
  - Tool parts render as one muted line in Polish, for example `Sprawdzono historię klienta`, `Przeszukano karty produktów: „bateria”`.
  - A `data-proposal` part renders as a compact proposal card inside the message. A revision gets the label `Zmieniona propozycja`.
  - `system_event` messages render as centred notes (`Zmieniono dane sprawy…`, `Nowa ocena Jev…`).
- **Input:**
  - A textarea with a `Wyślij` pill button. Enter sends; Shift+Enter adds a new line.
  - Disabled while streaming. A `Zatrzymaj` (stop) button appears while streaming.
  - Disabled with the text `Sprawa zamknięta` when the case is closed.
- **Errors:** on a stream or request error, show `Nie udało się uzyskać odpowiedzi. Spróbuj ponownie.` with a `Ponów` button. The user's text is kept in the input (AC-46).
- **When the agent step was skipped or failed and was skipped:** the chat area shows `Asystent jest niedostępny — podejmij decyzję ręcznie`, and only Override is enabled (AC-45).

### 3.5 Decision panel (`components/decision-panel`)

- A **right-hand column**, about one third of the width, with its own scroll. It updates from:
  1. the case view model at load;
  2. step responses (rules, image analysis, Jev);
  3. `data-proposal` parts during streaming;
  4. a refetch of `GET /api/cases/{id}` after each stream finishes.
- **Sections**, top to bottom (PRD 9.3, AC-35):
  1. **Routing badge:**
     - `Gotowe do zatwierdzenia` (success colours)
     - `Wymaga weryfikacji przez człowieka` (warning)
     - `Potrzebne informacje od klienta` (info)

     The reasons are listed under the badge.
  2. **Current proposal:** decision + outcome, with `Zatwierdź` (primary) and `Zmień decyzję` (small outline).
  3. **Rule results:** one row per rule, with a status icon, a Polish label and the computed value, for example `Dni od zakupu: 14 — w terminie zwrotu`. Known issues show the card name, a classification chip and the date-condition text.
  4. **Ocena Jev:** four rows. Each row has the value, a probability bar with a percentage, a threshold marker, a `niska pewność` chip when below the threshold, and Jev confidence in muted text. Below them, the `Ponów ocenę Jev` button and a history toggle for earlier runs.
  5. **Zdjęcie:** a thumbnail (`GET /api/cases/{id}/image`) that opens an enlarged dialog, plus the image-analysis fields as a definition list.
  6. **Ostrzeżenia:** order-data mismatches, hard rule vs Jev conflicts (`Reguła nadrzędna: … ; Jev rekomendował: …`), and photo issues.
  7. **Historia propozycji:** collapsed by default.
  8. **Dane sprawy:** form data, effective facts and the `Popraw dane` button, which opens the fact-correction dialog (purchase date, order number, product) and calls `PATCH /api/cases/{id}/facts`.
- **Confirm:** a single click calls `POST /decision {confirm}`. The button shows a spinner and the case switches to the closed state (AC-41).
- **Override dialog:**
  - Radio buttons for the three decisions, with the current proposal disabled, and a reason textarea with a 10-character minimum and a live counter.
  - `Zapisz decyzję` is disabled until the input is valid.
  - Escape or `Anuluj` closes the dialog without changes.
- **Closed state:** a banner at the top of the case view, `Decyzja ostateczna: … · Źródło: AI / pracownik · {timestamp} · Powód: …`. All mutating controls are disabled (AC-43).

### 3.6 Case list (`components/case-list`)

- A table with these columns: Nr, Utworzono, Typ, Produkt, Propozycja, Routing, Status, Decyzja ostateczna. Newest first, 50 per page, a status filter (Wszystkie / Otwarte / Zamknięte) kept in the URL query.
- A row click opens `/cases/{id}`.
- Empty state: `Brak zgłoszeń. Utwórz pierwsze zgłoszenie.` with a link to `/`.

### 3.7 Visual system

- **Tokens:** `assets/design-tokens.json` is the source of truth. A small build step (`scripts/tokens-to-css.ts`) generates Tailwind 4 `@theme` CSS variables (`--color-brand-primary: #800000`, etc.) into `src/app/tokens.css`. Hex values are never hard-coded in components.
- **Typography:** Poppins via `next/font/google`, weights 400/500/600/700/800, with the automatic fallback metrics. Body 16 px, inputs 14–16 px, headings following the size tokens.
- **Layout:**
  - A dark header bar (`background.darker`) with the white logo. Content on white or `background.light` panels.
  - Cards: 16 px radius, 1 px maroon border, card shadow.
  - All text buttons are pills (radius 50 px).
  - Primary button: maroon background with white text. Secondary: small outline.
- **Chat:** user bubbles in `brand.primary` with white text, assistant bubbles on `background.light`, bubble radius 16 px. The composer is styled like the brand search bar (white, 14 px radius, strong shadow, maroon pill `Wyślij`). The streaming indicator is maroon dots.
- **Status colours:** success `#2E7D32` on `#E8F5E9`, warning `#F57F17` on `#FFF8E1`, info `#006EE9` on its 10% tint, error `#C23B3B`. `brand.logoRed` is never used in the UI.
- **Desktop only:** minimum width 1280 px (PRD AC-56). Below 1280 px the two columns stack, which is not optimised but stays usable.
- **Accessibility:**
  - All inputs have labels, and errors are linked with `aria-describedby`.
  - The progress list and chat use `aria-live="polite"`.
  - Dialogs trap focus.
  - Colour is never the only status signal: icons and text accompany it.
  - Contrast ≥ 4.5:1 for body text, which the tokens meet on white.

---

## 4. Data Structures

| Structure | Fields |
|---|---|
| `MetaResponse` | businessDate, categories [{value, label}], reasonCategories {complaint: [...], return: [...]}, maxUploadBytes, acceptedTypes |
| `OrderSummary` | orderId, orderDate, status, customer {id, name}, items [{productId, name, category, quantity}] |
| `CaseViewModel` | case (form, facts, status, caseNumber), steps [{step, status, attempts, error?}], ruleResults (latest + versions), imageAnalysis?, jevRuns [...], policyOutcome (latest), proposals [...], messages (UIMessage[]), finalDecision? |
| `ChatUIMessage` | AI SDK `UIMessage` with data parts `proposal` (ProposalRecord + isRevision) and `panel` (signal to refetch), plus tool parts of the 4 tools |
| `CaseListRow` | id, caseNumber, createdAt, type, productLabel, proposalDecision?, routing?, status, finalDecision? |

---

## 5. Interface Contracts

The UI consumes only the endpoints in ADR-000 Section 6. It never calls OpenRouter directly and never receives the API key. Client components import nothing from `server/` (enforced by a lint rule).

| UI action | Endpoint | Success UI | Error UI |
|---|---|---|---|
| Load form metadata | `GET /api/meta` | selects populated | full-page error with retry |
| Order lookup | `GET /api/orders/{id}` | summary card + warnings | `Nie znaleziono zamówienia {n}` |
| Submit | `POST /api/cases` | navigate to `/cases/{id}` | field errors / alert |
| Run step | `POST /api/cases/{id}/steps/{step}` | row done, panel updated | row failed + Ponów / Kontynuuj |
| Skip step | `POST /api/cases/{id}/steps/{step}/skip` | row skipped, routing updated | alert |
| Chat turn / first message | `POST /api/cases/{id}/chat` | streamed message | AC-46 message + Ponów |
| Correct facts | `PATCH /api/cases/{id}/facts` | panel refresh + system note | dialog field errors |
| Confirm / override | `POST /api/cases/{id}/decision` | closed banner | alert, case stays open |

---

## 6. Technical Decisions

### D-30 `useChat` with a server-owned history
**Status:** Accepted
**Date:** 2026-12-03
**Context:** The streamed chat must survive reloads and must not let the client rewrite the context (ADR-000 D-06).
**Decision:** `useChat` keyed by the case ID, initialised with the stored messages; the transport sends only the new message or the trigger.
**Rejected alternatives:**
- A custom SSE reader: re-implements streaming, tool parts and status handling that the AI SDK provides.
**Consequences:**
- (+) Standard streaming UX, tool and data parts for free.
- (-) Needs `prepareSendMessagesRequest` and care that the trigger creates no user bubble.
**Review trigger:** On an AI SDK major upgrade.

### D-31 Client-side step orchestration hook
**Status:** Accepted
**Date:** 2026-12-03
**Context:** Retry or skip per step needs a user decision in the middle of the pipeline (ADR-000 D-05).
**Decision:** `usePipeline` calls the step endpoints sequentially and pauses on failure; the server enforces the order.
**Rejected alternatives:**
- Server-side background orchestration with polling: adds a job runner.
**Consequences:**
- (+) Simple, resumable after a reload.
- (-) Closing the tab mid-pipeline leaves the case partially processed; it resumes on the next open.
**Review trigger:** If cases must be processed without an open browser.

### D-32 Tokens generated into Tailwind theme variables
**Status:** Accepted
**Date:** 2026-12-03
**Context:** Manual QA compares against the JSystems reference; hand-copied colours drift.
**Decision:** Generate `tokens.css` from `assets/design-tokens.json`; components use only token-based utilities.
**Rejected alternatives:**
- Copying hex values into components: inconsistent and hard to review.
**Consequences:**
- (+) One source of truth; a token change propagates.
- (-) A small generation script to maintain.
**Review trigger:** If the brand reference changes to a different design system.

### D-33 Markdown rendering without raw HTML
**Status:** Accepted
**Date:** 2026-12-03
**Context:** Agent output can echo customer text, including possible HTML or script injection.
**Decision:** `react-markdown` with raw HTML disabled; no `dangerouslySetInnerHTML` anywhere.
**Rejected alternatives:**
- An HTML renderer with sanitisation: more attack surface for no benefit.
**Consequences:**
- (+) XSS-safe rendering of headings, lists and bold text (the formats AC-30 needs).
- (-) No tables or HTML in chat messages (not needed in Phase 1; Phase 2 tables are rendered from structured data, see ADR-004).
**Review trigger:** None.

---

## 7. Diagrams

### Component diagram

```mermaid
flowchart TB
    subgraph Layout
        HDR[Header: logo, nav, business date]
    end
    subgraph NewCase["/"]
        FORM[CaseForm]
        OL[OrderLookup]
        PU[PhotoUpload]
        FORM --> OL & PU
    end
    subgraph CasePage["/cases/[id]"]
        PR[usePipeline + ProcessingView]
        CH[CaseChat - useChat]
        DP[DecisionPanel]
        OV[OverrideDialog]
        FC[FactsDialog]
        DP --> OV & FC
        PR --> CH
    end
    subgraph List["/cases"]
        CL[CaseList]
    end
    FORM -->|POST /api/cases| PR
    PR -->|steps| API[(Route handlers)]
    CH -->|chat stream| API
    DP -->|decision, facts, jev re-run| API
    CL -->|GET| API
```

### Sequence: submit to first message (UI view)

```mermaid
sequenceDiagram
    actor SA as Support agent
    participant F as CaseForm
    participant P as usePipeline
    participant C as CaseChat (useChat)
    participant D as DecisionPanel
    participant API as /api
    SA->>F: submit
    F->>API: POST /cases
    API-->>F: caseId, rules
    F->>P: navigate /cases/{id}
    P->>API: steps/image_analysis
    API-->>P: analysis
    P->>D: show analysis + rules
    P->>API: steps/jev
    API-->>P: judgments + policy
    P->>D: show Jev + routing
    P->>C: start initial-proposal
    C->>API: POST /chat {trigger}
    API-->>C: stream text + data-proposal + notice
    C->>D: proposal card / badge
    C-->>D: on finish refetch case
```

### Sequence: step failure handling in the UI

```mermaid
sequenceDiagram
    actor SA as Support agent
    participant P as usePipeline
    participant API as /api
    P->>API: steps/image_analysis
    API-->>P: 504 UPSTREAM_TIMEOUT
    P-->>SA: row failed + Ponów / Kontynuuj bez tego kroku
    SA->>P: Kontynuuj bez tego kroku
    P->>API: steps/image_analysis/skip
    API-->>P: skipped, routing human
    P->>API: steps/jev
    API-->>P: judgments
    P->>P: start first message
```

---

## 8. Testing Strategy

### Test scenarios for this area

| Scenario | Type | Input | Expected output | Edge cases |
|---|---|---|---|---|
| Form schema | unit | complaint without description | `Opis jest wymagany dla reklamacji` | 9 spaces + 1 char → still invalid; return without description → valid |
| Reason filter | unit (component) | switch Reklamacja → Zwrot with "battery issue" selected | reason cleared, 3 return options | — |
| Future date | unit | business date + 1 day | AC-04 message containing the business date | business date itself → valid |
| Photo checks | unit (component) | 10 MB + 1 byte; `.gif` | AC-05 messages, nothing uploaded | `laptop-1.png` passes the client check (image/jpeg MIME or extension) |
| Order prefill + warnings | E2E (real server, real DB) | order 1, form model "Velar Slim 17" vs order product | warning lists model difference, field not overwritten | multi-product order → radio required |
| Pipeline failure + skip | E2E (real endpoints) | app started with `STEP_TIMEOUT_MS=50` for this scenario → Jev times out for real → user clicks Kontynuuj bez tego kroku | skip endpoint called, routing human, first message streamed by the real agent | reload with a step `running` |
| Chat rendering | component | message with `data-proposal` isRevision | label `Zmieniona propozycja` | Markdown with `<script>` → rendered as text |
| Override dialog | component | 9-character reason | save disabled | current proposal option disabled |
| Closed state | component | case with final decision | banner, input and buttons disabled | — |
| E2E happy path | E2E (real stack) | complaint, order with a completed Nexon X15 order ≥ 2025-10-01, battery description, `laptop-2.webp` | progress rows complete, first message with the 4 headings and the notice, panel with rule values and 4 Jev rows, Zatwierdź closes the case | — |
| E2E return boundary | E2E | return with purchase date 15 days before the business date, no order, `phone-1.jpg` | panel shows `15 dni — po terminie`, proposal reject (R5), routing human (no order) | — |
| E2E override | E2E | any case → Zmień decyzję → partial refund + reason | closed banner with source pracownik | — |
| E2E form errors | E2E | invalid inputs | exact PRD messages, values kept | — |
| E2E upload variety | E2E | each of the 5 example images | case created for each; stored image ≤ 1568 px | `laptop-1.png` (JPEG content) |

E2E tests never assert what the model says about a photo; they assert structure, rule values and state transitions.

### Manual QA (per repository `AGENTS.md`)

Manual QA always runs against the real endpoints (ADR-000 D-09). The app is started with a valid `OPENROUTER_API_KEY`, and the panel's Jev section must show a real request ID and model snapshot. A QA run where any AI step was skipped because of a missing key does not count.

After each UI task:
1. Start the app with `npm run dev`.
2. Use the Playwright CLI to walk the affected flow, taking a screenshot of every touched screen (form, processing view, case view, override dialog, case list).
3. Upload each photo in `assets/example-images/` at least once across sessions and read the image analysis.
4. Check that there are no console errors and that all UI text is Polish.
5. Compare the screenshots with `assets/homepage.png` and `docs/design-guidelines.md`: maroon primary, Poppins, pill buttons, 16 px card radius, logo placement.
6. Report the steps and screenshots in the task summary.

### Technical acceptance criteria

- TAC-003-01: No client component imports from `src/server/**`. The production build output contains no `OPENROUTER_API_KEY` string.
- TAC-003-02: All UI strings come from `lib/messages-pl`; a test asserts the exact PRD strings for AC-03, AC-04, AC-05, AC-44, AC-45 and AC-46.
- TAC-003-03: Reloading `/cases/{id}` at every pipeline stage (after creation, after the image analysis, during the first message, after closing) renders the same state as before the reload.
- TAC-003-04: No component uses a hex colour literal; colours come from token variables (lint/grep check in CI).
- TAC-003-05: Lighthouse accessibility score ≥ 90 on `/` and `/cases/{id}` (desktop).
- TAC-003-06: Agent messages never render raw HTML (component test with `<img onerror>` content).
