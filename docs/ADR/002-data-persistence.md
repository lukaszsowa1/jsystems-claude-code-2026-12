# ADR-002: Data and Persistence

**Date:** 2026-12-03
**Status:** Accepted
**Relates to:** [`000-main-architecture.md`](000-main-architecture.md), [`001-decision-pipeline.md`](001-decision-pipeline.md)

---

## 1. Scope

Covers the SQLite database: creating it from the course sample data, the application tables for Phase 1, migrations, connections, repositories, and the data rules (what may and may not be written). Phase 2/3 tables and the read-only analytics connection are in [ADR-004](004-analytics.md). Domain logic and prompts are in ADR-001.

---

## 2. Technology Documentation References

| Library | Context7 ID or official docs | Used for |
|---|---|---|
| Node.js `node:sqlite` | https://nodejs.org/api/sqlite.html | `DatabaseSync`, prepared statements, transactions via `exec`, `setAuthorizer`, read-only open |
| SQLite | https://sqlite.org/lang.html, https://sqlite.org/pragma.html | SQL dialect, `foreign_keys`, `journal_mode=WAL`, `busy_timeout`, `query_only` |
| Course data | `course-materials/exercise-data/README.md`, `schema.sql`, `load-sqlite.mjs` | Sample schema and loader |

Verified on the course VM: Node v24.22.1, and `node:sqlite` loads without flags. `DatabaseSync.prototype` exposes `open`, `close`, `prepare`, `exec`, `function`, `aggregate`, `setAuthorizer`, `serialize`, `deserialize`, `createSession` and others. The course loader **deletes an existing `lab.db` in the current working directory** before creating it.

---

## 3. Component Design

### 3.1 Database file and setup

- **One file:** `DATABASE_PATH` (default `app/data/lab.db`). `app/data/` is gitignored.
- **`npm run db:setup`** (`scripts/db-setup.ts`):
  1. If `DATABASE_PATH` does not exist: create a temporary directory, run `SAMPLE_DATA_LOADER` with `node` and that directory as the working directory, then move the resulting `lab.db` to `DATABASE_PATH`. This way the loader can never delete the app's database.
  2. Run all pending migrations (Section 3.3).
  3. Print the row counts of the 5 sample tables and the migration version.
- If the file exists, only step 2 runs, so re-running is safe and keeps the cases.
- **`npm run db:reset -- --yes`**: deletes `DATABASE_PATH` (including all app cases) and runs `db:setup`. Without `--yes` it prints what would be deleted and exits with code 1.
- The server runs pending migrations at startup. If the sample tables are missing it stops with "Brak danych przykładowych — uruchom npm run db:setup".

### 3.2 Connection management (`server/db/connection`)

- **One read-write `DatabaseSync` per process**, cached on `globalThis` so that Next.js dev hot reload does not open a new handle on every change.
- **Pragmas at open:** `foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout = 5000`, `synchronous = NORMAL`.
- **Multi-statement writes** (case creation, proposal + message, final decision) run inside one transaction (`BEGIN IMMEDIATE` … `COMMIT`, `ROLLBACK` on error), through a `withTransaction` helper.
- **All SQL is parameterised.** Identifiers are never interpolated from input.
- **Synchronous calls:** `node:sqlite` blocks the event loop. That is acceptable for a single-user PoC with queries in the millisecond range. Long work (model calls) never happens inside a transaction.

### 3.3 Migrations (`server/db/migrations`)

- Plain SQL files `NNN-description.sql`, applied in order and recorded in `app_schema_migrations`. Each file runs in its own transaction.
- Migrations may **create and alter only `app_*` objects**. A unit test scans the migration files and fails if any statement targets `products`, `customers`, `orders`, `order_items` or `complaints` (CREATE INDEX included). The sample tables deliberately have no indexes, because indexing them is a separate course exercise.
- Phase 1 needs one migration (`001-app-core.sql`) with the tables in Section 4. Phase 2 and 3 add their own (ADR-004).

### 3.4 Repositories (`server/db/repositories`)

One module per aggregate. The functions take and return domain types (validated with Zod on read for JSON columns):

| Repository | Reads | Writes |
|---|---|---|
| `sampleData` | order by ID with items, products and customer; product by exact name within a category; distinct categories; customer history (sample complaints joined through orders, plus closed app cases) | **none** |
| `cases` | case by ID, the full view model, list with filters and pagination | insert case (with image), update status / facts |
| `steps` | step states | upsert step state |
| `analyses`, `ruleEvaluations`, `jevRuns`, `policyOutcomes`, `proposals` | latest and all versions | append-only inserts (new version numbers per case) |
| `messages` | ordered messages for a case | append messages; never update or delete |
| `decisions` | final decision | insert once (the `case_id` primary key enforces this) |

Versioned records (rule evaluations, Jev runs, policy outcomes, proposals) are **append-only**. History is never overwritten, so the panel can show earlier versions and the evaluation can audit them.

---

## 4. Data Structures

Conventions:
- Dates are ISO `YYYY-MM-DD` text. Timestamps are ISO-8601 UTC text.
- Booleans are `INTEGER` 0/1.
- JSON is stored as `TEXT` and validated with the Zod schemas from ADR-001 Section 4.
- Enumerations use `CHECK` constraints.
- App decision values are `accept`, `reject` and `partial_refund`. The sample `complaints` table uses `accepted`, `rejected` and `partial refund`. Mapping between them happens only in queries and views (ADR-004), never by changing the data.

### Imported sample tables (read-only for the app)
`products`, `customers`, `orders`, `order_items`, `complaints`, exactly as in `course-materials/exercise-data/schema.sql`. The rows are 60 / 800 / 5042 / 6880 / 435. Order statuses are `completed` (4639), `cancelled` (386) and `pending` (17).

### Application tables (Phase 1)

| Table | Columns (type, constraint) | Notes |
|---|---|---|
| `app_schema_migrations` | `version` INTEGER PK, `name` TEXT, `applied_at` TEXT | — |
| `app_cases` | `id` INTEGER PK AUTOINCREMENT; `case_number` TEXT UNIQUE (`HSD-` + 6-digit zero-padded id); `created_at`, `updated_at` TEXT; `business_date` TEXT; `type` CHECK in (complaint, return); `reason_category` TEXT CHECK in the 9 categories; `order_number_input` TEXT NULL (as typed); `order_state` CHECK in (verified_completed, verified_not_completed, not_found, not_provided); `order_id` INTEGER NULL FK → orders; `product_id` INTEGER NULL FK → products; `customer_id` INTEGER NULL FK → customers; `form_category`, `form_model`, `form_purchase_date` TEXT; `effective_purchase_date` TEXT; `description` TEXT (≤ 2000); `image_jpeg` BLOB NOT NULL; `image_original_type` CHECK in (jpeg, png, webp); `image_original_bytes`, `image_width`, `image_height`, `image_bytes` INTEGER; `status` CHECK in (open, closed) default open; `config_snapshot` TEXT JSON (model IDs, thresholds, image settings) | `order_id` is stored only when the order exists |
| `app_case_steps` | `case_id` FK, `step` CHECK in (image_analysis, jev, agent), `status` CHECK in (pending, running, done, failed, skipped), `attempts` INTEGER, `last_error_code` TEXT NULL, `last_error_message` TEXT NULL, `updated_at`; PK (`case_id`, `step`) | Three rows are created with the case |
| `app_image_analyses` | `id` PK, `case_id` FK, `kind` CHECK in (complaint, return), `model_id` TEXT, `result` TEXT JSON, `created_at` | Several rows only after Retry |
| `app_rule_evaluations` | `id` PK, `case_id` FK, `version` INTEGER, `facts` TEXT JSON, `results` TEXT JSON, `trigger` CHECK in (created, facts_changed), `created_at`; UNIQUE (`case_id`, `version`) | — |
| `app_jev_runs` | `id` PK, `case_id` FK, `version`, `model_requested`, `model_snapshot`, `request_id` TEXT, `state` TEXT JSON (image replaced by its SHA-256), `raw_answers` TEXT JSON, `judgments` TEXT JSON, `thresholds` TEXT JSON, `cost_usd` REAL NULL, `created_at`; UNIQUE (`case_id`, `version`) | — |
| `app_policy_outcomes` | `id` PK, `case_id` FK, `version`, `rule_evaluation_id` FK, `jev_run_id` FK NULL, `outcome` TEXT JSON, `created_at` | A new row after each rules or Jev change |
| `app_messages` | `id` TEXT PK (AI SDK UIMessage id), `case_id` FK, `seq` INTEGER, `role` CHECK in (user, assistant, system_event), `parts` TEXT JSON, `created_at`; UNIQUE (`case_id`, `seq`) | `system_event` = fact changes / Jev re-runs shown as notes and given to the agent |
| `app_proposals` | `id` PK, `case_id` FK, `version`, `policy_outcome_id` FK, `decision` CHECK in (accept, reject, partial_refund) NULL, `outcome` TEXT, `cited_rule_ids` TEXT JSON, `known_issue_id` TEXT NULL, `routing` CHECK in (ready, human, customer_info), `routing_reasons` TEXT JSON, `conflict` TEXT NULL, `customer_info_needed` TEXT JSON NULL, `source` CHECK in (agent, policy_fallback), `message_id` TEXT NULL FK → app_messages, `created_at`; UNIQUE (`case_id`, `version`) | The latest version is the "current proposal" |
| `app_final_decisions` | `case_id` PK FK, `decision` CHECK in (accept, reject, partial_refund), `decision_source` CHECK in (ai, human), `proposal_id` FK NULL, `override_reason` TEXT NULL (required when the source is human; CHECK), `decided_at` | Insert-once |

**Indexes (app tables only):** `app_cases(created_at)`, `app_cases(status)`, `app_cases(customer_id)`, `app_messages(case_id, seq)`, and `(case_id, version)` on the versioned tables (implied by their UNIQUE constraints).

**Retention:** indefinite. The PoC has no deletion of cases (PRD Out of Scope: editing closed cases).

### Entity-relationship diagram

```mermaid
erDiagram
    customers ||--o{ orders : places
    orders ||--o{ order_items : contains
    products ||--o{ order_items : in
    orders ||--o{ complaints : has
    products ||--o{ complaints : about
    orders |o--o{ app_cases : "verified by"
    products |o--o{ app_cases : "concerns"
    customers |o--o{ app_cases : "belongs to"
    app_cases ||--|{ app_case_steps : has
    app_cases ||--o{ app_image_analyses : has
    app_cases ||--|{ app_rule_evaluations : has
    app_cases ||--o{ app_jev_runs : has
    app_cases ||--|{ app_policy_outcomes : has
    app_rule_evaluations ||--o{ app_policy_outcomes : input
    app_jev_runs |o--o{ app_policy_outcomes : input
    app_cases ||--o{ app_messages : has
    app_cases ||--o{ app_proposals : has
    app_policy_outcomes ||--o{ app_proposals : basis
    app_messages |o--o| app_proposals : "announced in"
    app_cases ||--o| app_final_decisions : "closed by"
    app_proposals |o--o{ app_final_decisions : confirmed
```

---

## 5. Interface Contracts

| Interface | Input | Output | Errors |
|---|---|---|---|
| `getOrder(orderId)` | integer | order + items + customer, or null | — |
| `findProductByName(category, model)` | strings | product or null (case-insensitive exact match, trimmed) | — |
| `getCustomerHistory(customerId, limit)` | integer, 5 or 20 | {count, entries[]} merged from sample complaints and closed app cases, newest first | — |
| `createCase(caseRecord, ruleEvaluation, policyOutcome)` | validated records + JPEG | case id, case number | constraint violation → 500 with code `DB_CONSTRAINT` (should not happen after validation) |
| `appendMessages(caseId, messages)` | UIMessage[] | — | duplicate id → ignored (idempotent re-save on stream end) |
| `insertProposal`, `insertJevRun`, `insertRuleEvaluation`, `insertPolicyOutcome` | records | new version number | — |
| `closeCase(caseId, finalDecision)` | decision record | — | already closed → `CASE_CLOSED` |
| `listCases(filter, page)` | status, page ≥ 1 | rows + total | — |

---

## 6. Technical Decisions

### D-20 App tables in the sample database file, prefixed `app_`
**Status:** Accepted
**Date:** 2026-12-03
**Context:** The user chose one SQLite file. Analytics (Phase 2) must join sample and app data.
**Decision:** The same file, with every app object prefixed `app_`. The sample tables are never written to.
**Rejected alternatives:**
- A separate `app.db` with ATTACH: more connection setup, and the analytics SQL becomes harder.
**Consequences:**
- (+) Simple joins; one file to back up.
- (-) A full reset also deletes cases; guarded by `db:reset --yes`.
**Review trigger:** If the sample data must be refreshed independently of the app data.

### D-21 Loader isolation in `db:setup`
**Status:** Accepted
**Date:** 2026-12-03
**Context:** `load-sqlite.mjs` deletes `lab.db` in its working directory before loading.
**Decision:** Run the loader only when `DATABASE_PATH` does not exist, in a temporary directory, then move the file into place.
**Rejected alternatives:**
- Copying or modifying the loader: duplicates course material.
- Running it in `app/data`: one accidental re-run would delete all cases.
**Consequences:**
- (+) Re-running setup is always safe.
- (-) Refreshing the sample data requires `db:reset`.
**Review trigger:** If the course loader changes its behaviour.

### D-22 Plain SQL repositories and migrations, no ORM
**Status:** Accepted
**Date:** 2026-12-03
**Context:** About 10 tables, a built-in driver, and SQL is part of the course.
**Decision:** Hand-written parameterised SQL in repositories, SQL migration files, and Zod validation of JSON columns.
**Rejected alternatives:**
- Drizzle: an extra dependency and its driver support for `node:sqlite` would have to be verified.
- Prisma: needs a query engine binary, and is heavy for a PoC.
**Consequences:**
- (+) No dependencies; the SQL is visible to learners.
- (-) No compile-time typing of SQL results; repository tests cover it.
**Review trigger:** If the number of tables grows beyond about 20 or the database moves to Postgres.

### D-23 Compressed image as BLOB
**Status:** Accepted
**Date:** 2026-12-03
**Context:** Each case has one compressed JPEG (typically 100–400 KB at 1568 px).
**Decision:** Store it in `app_cases.image_jpeg`; serve it via `GET /api/cases/{id}/image`.
**Rejected alternatives:**
- Files on disk: two stores to keep consistent; path traversal concerns.
**Consequences:**
- (+) Atomic case creation; a single backup file.
- (-) Grows the DB file (about 1 GB per 3 000 cases), which is acceptable for a PoC.
**Review trigger:** If the DB file exceeds 2 GB or several photos per case are allowed.

### D-24 Append-only versioned records
**Status:** Accepted
**Date:** 2026-12-03
**Context:** Proposals, Jev runs and rule results change during the chat. The PRD requires a proposal history and storage of everything used.
**Decision:** Insert a new version instead of updating; "current" = the highest version.
**Rejected alternatives:**
- Updating in place: loses the audit trail and breaks the proposal history.
**Consequences:**
- (+) Full audit trail per case; evaluation and Phase 3 statistics can use the history.
- (-) Queries need a "latest version" subquery or view (`app_v_current_proposal`).
**Review trigger:** None for the PoC.

---

## 7. Diagrams

### Component diagram

```mermaid
flowchart LR
    SETUP[scripts/db-setup] -->|first run only| LOADER[course load-sqlite.mjs in temp dir]
    LOADER --> FILE[(data/lab.db)]
    SETUP --> MIG[migrations runner]
    MIG --> FILE
    SERVER[Next.js server start] --> MIG
    subgraph server/db
        CONN[connection singleton - RW, WAL, FK on]
        REPOS[repositories]
        TX[withTransaction]
    end
    REPOS --> CONN --> FILE
    REPOS --> TX
```

### Sequence: case creation transaction

```mermaid
sequenceDiagram
    participant R as POST /api/cases
    participant S as sampleData repo
    participant D as domain/rules + policy
    participant C as cases repo
    participant DB as SQLite
    R->>S: getOrder / findProductByName / getCustomerHistory
    S->>DB: SELECT (read-only queries)
    R->>D: evaluateRules(facts, BUSINESS_DATE), decide(rules, no Jev yet)
    R->>C: createCase(record, ruleEvaluation, policyOutcome)
    C->>DB: BEGIN IMMEDIATE
    C->>DB: INSERT app_cases (with image BLOB)
    C->>DB: INSERT app_case_steps ×3 (pending)
    C->>DB: INSERT app_rule_evaluations v1
    C->>DB: INSERT app_policy_outcomes v1
    C->>DB: COMMIT
    C-->>R: id, case_number
```

### Sequence: first-time setup

```mermaid
sequenceDiagram
    actor Dev
    participant S as npm run db:setup
    participant T as temp dir
    participant L as load-sqlite.mjs
    participant F as data/lab.db
    Dev->>S: run
    S->>F: exists?
    alt missing
        S->>L: node loader (cwd = temp dir)
        L->>T: create lab.db with sample data
        S->>F: move temp lab.db → DATABASE_PATH
    end
    S->>F: apply pending migrations
    S-->>Dev: row counts + migration version
```

---

## 8. Testing Strategy

Integration tests use a **template database** built once per test run (Vitest global setup: the loader runs in a temp dir, then the migrations). Each test file copies the template to its own temporary file. No test touches `app/data/lab.db`.

### Test scenarios for this area

| Scenario | Type | Input | Expected output | Edge cases |
|---|---|---|---|---|
| Fresh setup | integration | empty temp path | sample row counts 60/800/5042/6880/435; all `app_*` tables exist | — |
| Setup re-run keeps data | integration | DB with 1 case, run setup again | case still present, no loader run | loader script path missing → clear error |
| Reset guard | integration | `db:reset` without `--yes` | exit code 1, file untouched | with `--yes` → recreated |
| Migrations never touch sample tables | unit | migration files | no statement referencing the 5 sample tables | lowercase/uppercase variants |
| Order lookup | integration | order 1 | date 2024-07-12, status completed, items with product names | cancelled order, order with 3 products, id 999999 → null |
| Product match | integration | category laptop, model " nexon x15 " | product 1 | "Nexon X15 Creator" does not match "Nexon X15" |
| Customer history | integration | customer with sample complaints + 1 closed app case | merged, newest first, count correct | open app case excluded |
| Case transaction rollback | integration | forced failure after the insert into `app_cases` | no partial rows | — |
| Append-only versions | integration | 2 Jev runs | versions 1 and 2, the latest returned as current | — |
| Final decision once | integration | close twice | second → `CASE_CLOSED` | human decision without reason → CHECK failure |
| Messages idempotent | integration | append the same message id twice | one row | — |

### Technical acceptance criteria

- TAC-002-01: After any test run or app usage, `SELECT COUNT(*)` on the 5 sample tables equals 60 / 800 / 5042 / 6880 / 435.
- TAC-002-02: `npm run db:setup` is idempotent: two consecutive runs produce identical `app_schema_migrations` and keep all `app_*` rows.
- TAC-002-03: Every SQL statement with user-provided values uses bound parameters (lint rule or code review checklist plus a unit test of the repository functions with quote characters in the input).
- TAC-002-04: `PRAGMA foreign_keys` returns 1 on the app connection, and `PRAGMA journal_mode` returns `wal`.
- TAC-002-05: Creating a case with a 10 MB upload stores a BLOB of ≤ 1 MB (after compression).
