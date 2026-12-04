# Brief T25a — Candidate orders for the evaluation set (research)

You are a research worker (plan row T25, part a). Other workers edit application code at the same time; you edit **nothing** except the output file. Do not run git, npm install or rm.

Output file: `docs/.agent-briefs/research/hsd-copilot-eval-orders.md`

## Data
A read-only copy of the sample SQLite database is at `C:/Users/labuser/AppData/Local/Temp/claude/s/489357074931/scratchpad/dbcheck/lab.db`. Query it with Node 24's built-in module, for example:
`node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('C:/Users/labuser/AppData/Local/Temp/claude/s/489357074931/scratchpad/dbcheck/lab.db',{readOnly:true});console.table(d.prepare('SELECT ...').all())"`
Schema: tables `products(product_id, name, category, supplier, ...)`, `customers`, `orders(order_id, customer_id, order_date, status, ...)`, `order_items(order_id, product_id, quantity, ...)`, `complaints`. Inspect the real column names first with `PRAGMA table_info(<table>)`. Business date is **2026-07-01**; the data ends 2026-06-30.

Product cards and policy: product IDs are in `course-materials/exercise-data/kb/*.md` (`ID w bazie`); rules R1–R6 / C1–C6 and the known-issue table are in `docs/PRD.md` §8.3. Return window: days since purchase ≤ 14 (purchase on 2026-06-17 = 14 days, 2026-06-16 = 15 days). Warranty: active when 2026-07-01 ≤ purchase + 24 months (2024-07-01 active, 2024-06-30 expired).

## Find (for each: order_id, order_date, status, customer_id, the list of distinct products with product_id, name, category; prefer orders with exactly one distinct product unless stated)
1. Completed single-product **Nexon X15** orders dated on or after 2025-10-01 (3 candidates) and one dated 2025-09-30 or the latest date before 2025-10-01 (2 candidates; state the exact date).
2. Completed single-product **SonicWave ANC 700** orders dated on or before 2024-10-31 but within warranty (on or after 2024-07-01), plus ones dated from 2024-11-01 (2 each).
3. Completed single-product **Nexon X15 Creator**, **Aurix ProBook 14**, **Aurix View 27Q**, **Pixelon P9 Pro**, **Velar Watch 2**, **Nexon X13 Air**, **Nexon Tab S8**, **Pixelon P9 Lite** orders within warranty (2 each).
4. Completed single-product orders dated exactly **2026-06-17** and **2026-06-16** (any product; 2 each) — return window days 14/15. If none exists for an exact date, list the nearest dates on both sides.
5. Completed single-product orders dated exactly **2024-07-01** and **2024-06-30** (warranty months 24/25), any product; nearest dates if none.
6. Completed orders dated 2026-06-18…2026-06-30 (within 14 days) — 5 candidates, different categories, including one smartphone and one headphones.
7. **Cancelled** and **pending** orders (2 each), recent.
8. Orders with **3 or more distinct products** (2 candidates).
9. Any customer with ≥ 3 historical complaints (2 candidates: customer_id, count) and one completed recent order of theirs.
10. Products in categories without a product card (2 examples per category for laptop, smartphone, headphones) with one completed recent order each.

## Output format
Markdown with one section per item, each a table (order_id | order_date | status | customer_id | product_id | product name | category). Then a short "Notes" section listing anything not found and how you substituted. Include the SQL you ran per item. Under 400 lines.
