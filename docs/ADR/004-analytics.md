# ADR-004: Analytics Chat (Phase 2) and Override Statistics (Phase 3)

**Date:** 2026-12-03
**Status:** Accepted (implementation starts only after Phase 1 passes verification)
**Relates to:** [`000-main-architecture.md`](000-main-architecture.md), [`002-data-persistence.md`](002-data-persistence.md), [PRD](../PRD.md) Sections 4.12, 4.13, AC-58…AC-65, 11.6

---

## 1. Scope

**Phase 2:** the support-manager analytics chat. The agent generates SQL and the system runs it under guardrails that are enforced in code: a read-only connection, a single SELECT only, a row limit, a timeout, an audit log, and at most 2 corrections. Relative periods are resolved in code.

**Phase 3:** the override statistics view.

Not covered: Phase 1 case handling (ADR-001), BI dashboards (out of scope).

---

## 2. Technology Documentation References

| Library | Context7 ID or official docs | Used for |
|---|---|---|
| Node.js `node:sqlite` | https://nodejs.org/api/sqlite.html | Read-only `DatabaseSync`, `setAuthorizer`, `prepare` / `columns` |
| SQLite authorizer action codes | https://sqlite.org/c3ref/c_alter_table.html | Allow-list of read actions |
| Node.js `worker_threads` | https://nodejs.org/api/worker_threads.html | Running a query off the main thread with a timeout |
| AI SDK | `/websites/ai-sdk_dev` | `streamText` with tools, custom data parts (`data-table`) |
| AI SDK UI | `/websites/ai-sdk_dev_ai-sdk-ui` | `useChat` for the analytics page |

The exact `DatabaseSync` constructor option for a read-only open, and the `setAuthorizer` callback signature, must be confirmed in the Node 24 documentation before implementation. `setAuthorizer` is present on `DatabaseSync.prototype` in the installed Node v24.22.1.

---

## 3. Component Design

### 3.1 Analytics agent (`server/analytics/agent`)

- **Model:** `ANALYTICS_MODEL` (defaults to `AGENT_MODEL`), with reasoning enabled.
- **System prompt** (`content/prompts/analytics.md`):
  - role (data analyst for the support manager; Polish answers);
  - the schema description (Section 3.4);
  - rules:
    - one SELECT per attempt;
    - never invent numbers;
    - ask one clarifying question when the period or the subject is ambiguous ("ostatnio", "niedawno", "ten produkt" without context) and do not query until it is answered;
    - always call `resolve_period` for relative periods and state the resolved dates;
    - show SQL only when asked, or use the UI toggle;
    - distinguish historical decisions from app decisions when the question is about AI vs human.
- **Answer format:** a summary of at most 5 sentences; the table is rendered from the data part, not written in Markdown.

| Tool | Input | Output | Enforcement in code |
|---|---|---|---|
| `get_schema` | — | the curated schema description (Section 3.4) | static |
| `resolve_period` | `kind` (last_quarter, current_quarter, last_month, current_month, last_n_days {n 1–730}, year {yyyy}, quarter {yyyy, q}, month {yyyy, mm}, between {from, to}) | `{from, to}` inclusive ISO dates computed from `BUSINESS_DATE` | pure `domain/dates`; the model never does date arithmetic |
| `run_sql` | `sql` (≤ 4000 chars), `purpose` (short Polish text) | `{columns, rows (first 100 to the model), rowCount, truncated}` or `{error}` | guard + executor (Sections 3.2, 3.3); attempt counter per user turn |

**Correction limit:** the server counts failed `run_sql` calls (`error`, `refused` or `timeout`) per user turn. After the third failure (1 initial attempt + 2 corrections), further `run_sql` calls are refused with `LIMIT_REACHED`, and the prompt instructs the agent to answer "Nie udało się odpowiedzieć na to pytanie" with the last error explained in plain language (AC-63). `stopWhen: isStepCount(8)` bounds the loop.

**Streaming to the UI:** each successful `run_sql` also emits a `data-table` part to the client: columns, rows (up to `ANALYTICS_ROW_LIMIT`), the executed SQL, and a truncated flag. The UI renders the table and a collapsed `Pokaż SQL` section.

### 3.2 SQL guard (`server/analytics/sql-guard`, pure)

The guard runs in this order on the raw text from the model. Any failure returns `refused` with the message "Dozwolone są tylko pojedyncze zapytania SELECT" (or a specific reason), and the attempt is logged.

1. Strip SQL comments (`--`, `/* */`) and surrounding whitespace, and one optional trailing semicolon.
2. Reject if any `;` remains outside string literals: one statement only.
3. Require the first keyword to be `SELECT` or `WITH`.
4. Reject the keywords `ATTACH`, `DETACH`, `PRAGMA`, `VACUUM`, `INSERT`, `UPDATE`, `DELETE`, `REPLACE`, `CREATE`, `DROP`, `ALTER`, `REINDEX` and `ANALYZE` outside string literals (defence in depth; the authorizer is the real barrier).
5. Wrap the query as `SELECT * FROM (<query>) LIMIT <ANALYTICS_ROW_LIMIT + 1>` to enforce the row cap and detect truncation.

### 3.3 Read-only executor (`server/analytics/executor`)

- **A dedicated worker thread** owns a **separate connection** opened read-only on `DATABASE_PATH`. At open it runs `PRAGMA query_only = ON` and installs an **authorizer** that allows only `SQLITE_SELECT`, `SQLITE_READ`, `SQLITE_FUNCTION` and `SQLITE_RECURSIVE`, and denies everything else.
- **The authorizer also denies reading `app_cases.image_jpeg`**, so the BLOBs never reach the model, along with `app_analytics_query_log`, so the agent cannot read its own audit trail.
- **Timeout:** the main thread sends `{sql, params: none}` and waits `ANALYTICS_QUERY_TIMEOUT_MS`.
  - On timeout it responds `timeout`, terminates the worker and starts a fresh one for the next query.
  - Known limitation: a native SQLite step that is already running may finish in the terminated worker's thread before it exits, but the main thread and the HTTP response are never blocked by it.
- **Results:** column names and rows are converted to JSON-safe values. BigInt becomes a number or a string; Buffer becomes `"<blob>"`.

### 3.4 Schema description and views

Migration `002-analytics.sql` adds read-only views (`app_v_*`) for analytics. Sample tables are untouched:

| View | Content |
|---|---|
| `app_v_decisions` | One row per decided case from both sources: `source` (`historical` / `app`), `case_ref`, `type`, `reason_category`, `product_id`, `product_name`, `category`, `supplier`, `customer_id`, `created_at`, `resolved_at`, `decision` normalised to `accept` / `reject` / `partial_refund` (historical `accepted` / `rejected` / `partial refund` mapped), `decision_source` (`ai` / `human`) |
| `app_v_current_proposal` | Latest proposal per app case |
| `app_v_overrides` | Closed app cases with proposal decision, final decision, decision source, override reason, type, reason category, product, category |

`content/prompts/analytics-schema.md` describes:
- every sample table and its columns, including the enum values found in the data (order status: completed / cancelled / pending; the 9 reason categories);
- these views;
- that dates are ISO text and that SQLite date functions apply;
- that the sample data covers 2024-07-01…2026-06-30;
- that historical decisions are inconsistent and are not a quality benchmark.

A unit test checks that every table and view named in the description exists in the database.

### 3.5 Audit log

Table `app_analytics_query_log`:

| Column | Content |
|---|---|
| `id` | PK |
| `session_id` | FK → `app_analytics_sessions` |
| `message_id` | the assistant message |
| `attempt` | 1–3 |
| `sql_text` | the model's SQL as received |
| `executed_sql` | the wrapped SQL actually run, or null |
| `status` | `ok` / `error` / `refused` / `timeout` / `limit_reached` |
| `row_count` | — |
| `error_message` | — |
| `duration_ms` | — |
| `created_at` | — |

Every attempt is written by the main thread **before** the response goes back to the model, including refused attempts (AC-62). It is written over the app's read-write connection; the analytics connection cannot write.

Sessions and messages: `app_analytics_sessions` (`id` UUID, `created_at`) and `app_analytics_messages` (same shape as `app_messages`). The page `/analytics` creates a session on the first message. A `Nowa rozmowa` button starts a new session.

### 3.6 Override statistics (Phase 3)

- `GET /api/stats` returns aggregates computed with fixed, code-owned SQL over `app_v_overrides`:
  - totals: closed cases, AI-confirmed, overridden, and their percentages;
  - breakdowns by type, reason category, product category and product (count, overridden, %);
  - the top 10 (proposal → final) pairs.
- The `/stats` page renders the summary numbers and tables. Empty state: `Brak zamkniętych zgłoszeń`.
- The analytics chat can also answer override questions through `app_v_overrides`.
- Historical decisions are not included in the override statistics (PRD 12 open question). Adding them later is a view change only.

---

## 4. Data Structures

| Structure | Fields |
|---|---|
| `SqlGuardResult` | ok, normalizedSql?, wrappedSql?, refusalReason? |
| `QueryResult` | status, columns[], rows[][], rowCount, truncated, durationMs, error? |
| `TableDataPart` | columns, rows (≤ `ANALYTICS_ROW_LIMIT`), displayedRows (≤ 50 initially, "Pokaż więcej" adds 50), rowCount, truncated, executedSql |
| `ResolvedPeriod` | kind, from, to, label_pl (e.g. "II kwartał 2026: 2026-04-01 – 2026-06-30") |
| `StatsResponse` | totals {closed, aiConfirmed, overridden, overriddenPct}, byType[], byReason[], byCategory[], byProduct[], topPairs[] |

---

## 5. Interface Contracts

| Endpoint | Input | Output | Errors |
|---|---|---|---|
| `POST /api/analytics/chat` | session ID (or none → new), last user message | UI message stream: text, tool parts, `data-table` parts | stream error part on model failure |
| `GET /api/analytics/sessions/{id}` | — | stored messages | 404 |
| `GET /api/stats` (Phase 3) | — | `StatsResponse` | — |

---

## 6. Technical Decisions

### D-40 Guardrails in code: authorizer + read-only + query_only
**Status:** Accepted
**Date:** 2026-12-03
**Context:** PRD AC-61 requires the guardrails to be enforced by the system, not the prompt.
**Decision:** Three independent layers:
1. a read-only connection with `query_only`;
2. a SQLite authorizer allow-list;
3. a single-SELECT text guard with row-limit wrapping.

**Rejected alternatives:**
- Prompt rules only: violates the PRD.
- A text guard only: regex-based SQL parsing can be bypassed.
- A full SQL parser library: an extra dependency, given that the authorizer already enforces it at the engine level.
**Consequences:**
- (+) Writes are impossible even if the guard has a bug.
- (-) The authorizer callback API must be verified on Node 24.
**Review trigger:** If the database moves off SQLite.

### D-41 Query timeout via a worker thread
**Status:** Accepted
**Date:** 2026-12-03
**Context:** `node:sqlite` is synchronous and exposes no interrupt or progress handler on the installed version, so a slow query would block the server.
**Decision:** Run analytics queries in a worker with its own read-only connection; time out in the main thread; terminate and recreate the worker.
**Rejected alternatives:**
- Running on the main thread: blocks every request.
- A separate process per query: higher overhead with no added benefit.
**Consequences:**
- (+) The server stays responsive; AC-61 is met at the response level.
- (-) A runaway native query may keep a worker thread busy until it finishes.
**Review trigger:** If Node adds an interrupt or progress handler to `node:sqlite`, use it.

### D-42 Relative periods resolved by a tool in code
**Status:** Accepted
**Date:** 2026-12-03
**Context:** Questions like "ostatni kwartał" need date arithmetic; the project rule is that no model does date arithmetic.
**Decision:** A `resolve_period` tool backed by `domain/dates` and `BUSINESS_DATE`.
**Rejected alternatives:**
- Letting the model write `date('now', ...)`: uses the real clock instead of the business date, and the model would do the arithmetic.
**Consequences:**
- (+) Consistent periods; testable.
- (-) The model must call the tool; covered by the prompt and by tests.
**Review trigger:** None.

### D-43 Tables as structured data parts
**Status:** Accepted
**Date:** 2026-12-03
**Context:** Tables written by the model in Markdown can contain numbers that differ from the query result.
**Decision:** The rows come from the executor through a `data-table` part; the model writes only the summary.
**Rejected alternatives:**
- A Markdown table written by the model: risks numbers that are not in the query result.
**Consequences:**
- (+) The numbers shown always equal the query result.
- (-) The summary may still misstate a number; mitigated by the prompt and by spot checks in the eval.
**Review trigger:** If summary errors are found in Manual QA.

---

## 7. Diagrams

### Component diagram

```mermaid
flowchart LR
    UI["/analytics useChat"] --> R[POST /api/analytics/chat]
    R --> AG[analytics agent]
    AG --> T1[get_schema]
    AG --> T2[resolve_period → domain/dates]
    AG --> T3[run_sql]
    T3 --> G[sql-guard]
    G -->|ok| EX[executor main thread]
    G -->|refused| LOG
    EX -->|postMessage| W[worker: read-only conn + query_only + authorizer]
    W --> DB[(lab.db)]
    EX --> LOG[(app_analytics_query_log via RW conn)]
    T3 -->|data-table| UI
    ST["/stats"] --> SR[GET /api/stats] --> V[(app_v_overrides)]
```

### Sequence: question with correction

```mermaid
sequenceDiagram
    actor M as Support manager
    participant UI as /analytics
    participant AG as analytics agent
    participant T as run_sql
    participant G as guard
    participant W as worker
    participant L as audit log
    M->>UI: "Ile zwrotów Nexon X15 w ostatnim kwartale i ile uznano?"
    UI->>AG: message
    AG->>AG: resolve_period(last_quarter) → 2026-04-01..2026-06-30
    AG->>T: run_sql(SQL with wrong column)
    T->>G: check
    G-->>T: ok, wrapped
    T->>W: execute (timeout 5 s)
    W-->>T: error "no such column"
    T->>L: attempt 1 error
    T-->>AG: error
    AG->>T: run_sql(corrected SQL)
    T->>W: execute
    W-->>T: rows
    T->>L: attempt 2 ok
    T-->>UI: data-table (rows, executed SQL)
    T-->>AG: first 100 rows + count
    AG-->>UI: summary with resolved dates
```

### Sequence: ambiguous period

```mermaid
sequenceDiagram
    actor M as Support manager
    participant AG as analytics agent
    M->>AG: "Który dostawca ma ostatnio najwięcej reklamacji?"
    AG-->>M: "Jaki okres mam przyjąć? Np. ostatni miesiąc, ostatni kwartał…"
    Note over AG: no run_sql call in this turn
    M->>AG: "Ostatni kwartał"
    AG->>AG: resolve_period → run_sql → summary + table
```

---

## 8. Testing Strategy

### Test scenarios for this area

| Scenario | Type | Input | Expected output | Edge cases |
|---|---|---|---|---|
| Guard accepts SELECT / WITH | unit | `SELECT 1;`, `WITH x AS (...) SELECT ...` | ok, wrapped with LIMIT 501 | trailing comment |
| Guard rejects multi-statement | unit | `SELECT 1; DELETE FROM orders` | refused | `;` inside a string literal is allowed |
| Guard rejects non-SELECT | unit | `PRAGMA table_info(orders)`, `ATTACH ...`, `UPDATE ...` | refused | lowercase, comments hiding keywords |
| Authorizer blocks writes | integration | bypass the guard and run `DELETE FROM orders` on the analytics connection | error; counts unchanged | `CREATE TEMP TABLE` denied |
| Authorizer hides BLOB and audit | integration | `SELECT image_jpeg FROM app_cases` / `SELECT * FROM app_analytics_query_log` | denied | — |
| Row limit | integration | `SELECT * FROM order_items` | 500 rows, truncated = true | exactly 500 rows → not truncated |
| Timeout | integration | recursive CTE generating 10^9 rows | `timeout` after 5 s ± 0.5 s; next query works | — |
| Audit completeness | integration | ok + error + refused + timeout attempts | 4 log rows with session ID and status | — |
| Correction limit (counter) | unit (pure attempt counter of the `run_sql` tool) | 4 failing attempts in one turn | attempts 1–3 executed or refused, 4th `limit_reached` | — |
| Correction limit live | E2E (real model) | question about a non-existent metric, e.g. "średni czas naprawy w serwisie" (no such column) | at most 3 audit rows for the turn; answer contains "Nie udało się odpowiedzieć na to pytanie" or a valid clarification | — |
| Period resolution | unit | last_quarter at 2026-07-01 | 2026-04-01..2026-06-30 | last_month at 2026-03-31; last_n_days 0 → invalid |
| Views | integration | `app_v_decisions` | 435 historical rows + closed app cases; decisions normalised | — |
| Stats | integration | 3 closed cases (2 ai, 1 human) | totals 3/2/1, 33.3% overridden, correct pair | no closed cases → empty state |
| Clarifying question | E2E (real model) | "ostatnio" question | agent asks for the period; no audit rows for that turn | — |
| PRD example questions | E2E (real model) | both PRD questions | summary + table; on "pokaż SQL" the SQL matches the audit log | — |

### Technical acceptance criteria

- TAC-004-01: No statement executed through the analytics path can change the database. After the full analytics test suite, the sample row counts and the `app_*` row counts (except the audit log and analytics messages) are unchanged.
- TAC-004-02: 100% of `run_sql` calls produce exactly one audit row, including refused and timed-out ones.
- TAC-004-03: A query exceeding `ANALYTICS_QUERY_TIMEOUT_MS` returns `timeout` within the timeout + 500 ms, and the server answers a parallel `GET /api/meta` within 200 ms during it.
- TAC-004-04: The table numbers shown in the UI equal the executed query result (component test on the data part).
- TAC-004-05: Every relative period stated in an answer comes from a `resolve_period` call in the same turn (checked in E2E transcripts).
