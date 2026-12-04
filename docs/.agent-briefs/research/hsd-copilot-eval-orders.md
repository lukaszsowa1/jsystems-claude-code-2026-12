# Candidate orders for the evaluation set

Read-only sample database queried with Node 24 `node:sqlite`. Schema columns were checked with `PRAGMA table_info` first. Dates are evaluated against business date 2026-07-01. Each table lists distinct products on the selected order; all product IDs/names/categories are from the database.

## 1. Nexon X15 batch-date boundary

Three completed, single-product orders on/after 2025-10-01; two before it. Latest pre-boundary order date found is **2025-09-27**.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 4903 | 2026-06-17 | completed | 244 | 1 | Nexon X15 | laptop |
| 4942 | 2026-06-13 | completed | 771 | 1 | Nexon X15 | laptop |
| 4745 | 2026-05-06 | completed | 210 | 1 | Nexon X15 | laptop |
| 3102 | 2025-09-27 | completed | 246 | 1 | Nexon X15 | laptop |
| 3090 | 2025-09-20 | completed | 367 | 1 | Nexon X15 | laptop |

```sql
WITH c AS (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id)
SELECT o.id order_id,o.order_date,o.status,o.customer_id,p.id product_id,p.name product_name,p.category
FROM orders o JOIN c ON c.order_id=o.id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
WHERE o.status='completed' AND c.n=1 AND p.id=1 AND o.order_date >= '2025-10-01'
ORDER BY o.order_date DESC,o.id DESC LIMIT 3;
-- Same query with date condition o.order_date < '2025-10-01', LIMIT 2.
```

## 2. SonicWave ANC 700 batch-date boundary (within warranty)

Two orders on/before 2024-10-31 and two from 2024-11-01 onward. All four are completed, single-product orders within the 24-month warranty period.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 408 | 2024-09-27 | completed | 438 | 9 | SonicWave ANC 700 | headphones |
| 439 | 2024-09-10 | completed | 175 | 9 | SonicWave ANC 700 | headphones |
| 1000 | 2024-11-05 | completed | 427 | 9 | SonicWave ANC 700 | headphones |
| 1012 | 2024-11-25 | completed | 323 | 9 | SonicWave ANC 700 | headphones |

```sql
WITH c AS (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id)
SELECT o.id order_id,o.order_date,o.status,o.customer_id,p.id product_id,p.name product_name,p.category
FROM orders o JOIN c ON c.order_id=o.id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
WHERE o.status='completed' AND c.n=1 AND p.id=9 AND o.order_date BETWEEN '2024-07-01' AND '2024-10-31'
ORDER BY o.order_date DESC,o.id DESC LIMIT 2;
-- Second query: replace date condition with o.order_date >= '2024-11-01'; order ASC; LIMIT 2.
```

## 3. Other product-card items within warranty

Two completed, single-product orders per product; purchase dates are on/after 2024-07-01.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 4760 | 2026-05-08 | completed | 454 | 12 | Nexon X15 Creator | laptop |
| 4685 | 2026-04-20 | completed | 553 | 12 | Nexon X15 Creator | laptop |
| 4930 | 2026-06-19 | completed | 772 | 3 | Aurix ProBook 14 | laptop |
| 4946 | 2026-06-18 | completed | 681 | 3 | Aurix ProBook 14 | laptop |
| 4549 | 2026-04-27 | completed | 389 | 8 | Aurix View 27Q | monitor |
| 4664 | 2026-04-14 | completed | 141 | 8 | Aurix View 27Q | monitor |
| 5023 | 2026-06-14 | completed | 102 | 5 | Pixelon P9 Pro | smartphone |
| 5039 | 2026-06-08 | completed | 186 | 5 | Pixelon P9 Pro | smartphone |
| 4864 | 2026-06-22 | completed | 631 | 10 | Velar Watch 2 | smartwatch |
| 5041 | 2026-06-06 | completed | 711 | 10 | Velar Watch 2 | smartwatch |
| 4800 | 2026-05-24 | completed | 755 | 2 | Nexon X13 Air | laptop |
| 4757 | 2026-05-18 | completed | 8 | 2 | Nexon X13 Air | laptop |
| 4951 | 2026-06-16 | completed | 425 | 7 | Nexon Tab S8 | tablet |
| 5038 | 2026-06-14 | completed | 737 | 7 | Nexon Tab S8 | tablet |
| 4868 | 2026-06-20 | completed | 602 | 6 | Pixelon P9 Lite | smartphone |
| 4565 | 2026-04-28 | completed | 47 | 6 | Pixelon P9 Lite | smartphone |

```sql
WITH c AS (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id)
SELECT o.id order_id,o.order_date,o.status,o.customer_id,p.id product_id,p.name product_name,p.category
FROM orders o JOIN c ON c.order_id=o.id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
WHERE o.status='completed' AND c.n=1 AND p.id=:product_id AND o.order_date >= '2024-07-01'
ORDER BY o.order_date DESC,o.id DESC LIMIT 2;
-- Run for product IDs 12, 3, 8, 5, 10, 2, 7, and 6.
```

## 4. Return-window days 14 and 15

Both exact dates have qualifying completed, single-product orders; no nearest-date substitution needed. 2026-06-17 is 14 days before the business date, and 2026-06-16 is 15 days before it.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 4903 | 2026-06-17 | completed | 244 | 1 | Nexon X15 | laptop |
| 4906 | 2026-06-17 | completed | 141 | 9 | SonicWave ANC 700 | headphones |
| 4897 | 2026-06-16 | completed | 231 | 45 | Aurix Neo 21 | laptop |
| 4951 | 2026-06-16 | completed | 425 | 7 | Nexon Tab S8 | tablet |

```sql
WITH c AS (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id)
SELECT o.id order_id,o.order_date,o.status,o.customer_id,p.id product_id,p.name product_name,p.category
FROM orders o JOIN c ON c.order_id=o.id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
WHERE o.status='completed' AND c.n=1 AND o.order_date=:exact_date ORDER BY o.id LIMIT 2;
-- Run with :exact_date = '2026-06-17' and '2026-06-16'.
```

## 5. Warranty months 24 and 25

Two exact-date examples exist for 2024-07-01 (24 months, active). No completed single-product order exists exactly on 2024-06-30. There is no earlier completed single-product order date in this data; the nearest available date after the boundary is 2024-07-01, so those examples are repeated to show the available side.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 7 | 2024-07-01 | completed | 118 | 44 | Pixelon Go 17 | tablet |
| 18 | 2024-07-01 | completed | 368 | 25 | Velar Edge 29 | smartwatch |

```sql
WITH c AS (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id),
single AS (SELECT o.id order_id,o.order_date,o.status,o.customer_id FROM orders o JOIN c ON c.order_id=o.id WHERE o.status='completed' AND c.n=1)
SELECT s.order_id,s.order_date,s.status,s.customer_id,p.id product_id,p.name product_name,p.category
FROM single s JOIN order_items i ON i.order_id=s.order_id JOIN products p ON p.id=i.product_id
WHERE s.order_date='2024-07-01' OR s.order_date='2024-06-30' ORDER BY s.order_date,s.order_id;
-- Nearest-date query for the missing exact date:
WITH counts AS (SELECT order_id,COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id),
chosen AS (SELECT o.id order_id,o.order_date,o.status,o.customer_id FROM orders o JOIN counts c ON c.order_id=o.id WHERE c.n=1 AND o.status='completed')
SELECT x.order_id,x.order_date,x.status,x.customer_id,p.id product_id,p.name product_name,p.category
FROM chosen x JOIN order_items i ON i.order_id=x.order_id JOIN products p ON p.id=i.product_id
WHERE x.order_date=(SELECT MAX(o.order_date) FROM orders o JOIN order_items j ON j.order_id=o.id WHERE o.status='completed' AND o.order_date<'2024-06-30' AND (SELECT COUNT(DISTINCT k.product_id) FROM order_items k WHERE k.order_id=o.id)=1)
   OR x.order_date=(SELECT MIN(o.order_date) FROM orders o JOIN order_items j ON j.order_id=o.id WHERE o.status='completed' AND o.order_date>'2024-06-30' AND (SELECT COUNT(DISTINCT k.product_id) FROM order_items k WHERE k.order_id=o.id)=1)
ORDER BY x.order_date,x.order_id LIMIT 8;
```

## 6. Recent completed orders, within 14 days, varied categories

Five single-product orders from 2026-06-18…2026-06-30, with five different categories including a smartphone and headphones.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 4998 | 2026-06-30 | completed | 655 | 28 | Aurix Plus 7 | monitor |
| 4968 | 2026-06-30 | completed | 180 | 33 | Iberia Go 3 | headphones |
| 5030 | 2026-06-28 | completed | 689 | 30 | Nexon SE 19 | tablet |
| 5025 | 2026-06-27 | completed | 625 | 40 | Nexon One 29 | laptop |
| 5026 | 2026-06-25 | completed | 640 | 24 | Pixelon One 15 | smartphone |

```sql
WITH c AS (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id)
SELECT o.id order_id,o.order_date,o.status,o.customer_id,p.id product_id,p.name product_name,p.category
FROM orders o JOIN c ON c.order_id=o.id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
WHERE o.status='completed' AND c.n=1 AND o.order_date BETWEEN '2026-06-18' AND '2026-06-30'
ORDER BY o.order_date DESC,o.id DESC;
-- Chose five rows with distinct categories from the returned candidates.
```

## 7. Recent cancelled and pending orders

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 4902 | 2026-06-20 | cancelled | 555 | 52 | Nexon Core 26 | laptop |
| 4948 | 2026-06-14 | cancelled | 215 | 34 | Pixelon Edge 6 | smartwatch |
| 5033 | 2026-06-30 | pending | 799 | 50 | Pixelon Max 24 | smartphone |
| 4967 | 2026-06-30 | pending | 194 | 10 | Velar Watch 2 | smartwatch |

```sql
WITH c AS (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id)
SELECT o.id order_id,o.order_date,o.status,o.customer_id,p.id product_id,p.name product_name,p.category
FROM orders o JOIN c ON c.order_id=o.id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
WHERE o.status=:status AND o.order_date >= '2026-01-01' ORDER BY o.order_date DESC,o.id DESC LIMIT 2;
-- Run with :status = 'cancelled' and 'pending'.
```

## 8. Orders with at least three distinct products

Two recent completed candidate orders; each has three distinct products.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 5022 | 2026-06-23 | completed | 793 | 24 | Pixelon One 15 | smartphone |
| 5022 | 2026-06-23 | completed | 793 | 27 | Iberia Mini 23 | headphones |
| 5022 | 2026-06-23 | completed | 793 | 60 | SonicWave Edge 4 | headphones |
| 4873 | 2026-06-19 | completed | 574 | 1 | Nexon X15 | laptop |
| 4873 | 2026-06-19 | completed | 574 | 16 | Quantix Max 5 | router |
| 4873 | 2026-06-19 | completed | 574 | 37 | Pixelon Edge 27 | smartphone |

```sql
WITH c AS (SELECT order_id,COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id),
picked AS (SELECT o.id order_id,o.order_date,o.status,o.customer_id FROM orders o JOIN c ON c.order_id=o.id WHERE o.status='completed' AND c.n>=3 ORDER BY o.order_date DESC,o.id DESC LIMIT 2)
SELECT x.order_id,x.order_date,x.status,x.customer_id,p.id product_id,p.name product_name,p.category
FROM picked x JOIN order_items i ON i.order_id=x.order_id JOIN products p ON p.id=i.product_id ORDER BY x.order_date DESC,x.order_id,p.id;
```

## 9. Customers with at least three historical complaints

Selected customers **9 (4 complaints)** and **314 (4 complaints)**. The attached order is each customer's latest completed order, with all of its distinct products listed.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 4647 | 2026-04-17 | completed | 9 | 55 | Nexon Go 29 | laptop |
| 4647 | 2026-04-17 | completed | 9 | 20 | Velar Plus 5 | smartwatch |
| 4647 | 2026-04-17 | completed | 9 | 12 | Nexon X15 Creator | laptop |
| 4579 | 2026-04-20 | completed | 314 | 46 | Pixelon Max 25 | smartphone |
| 4579 | 2026-04-20 | completed | 314 | 47 | Nexon Edge 5 | laptop |

```sql
WITH cc AS (SELECT o.customer_id,COUNT(DISTINCT cp.id) complaint_count FROM complaints cp JOIN orders o ON o.id=cp.order_id GROUP BY o.customer_id HAVING COUNT(DISTINCT cp.id)>=3),
r AS (SELECT o.id order_id,o.order_date,o.status,o.customer_id,ROW_NUMBER() OVER(PARTITION BY o.customer_id ORDER BY o.order_date DESC,o.id DESC) rn FROM orders o JOIN cc ON cc.customer_id=o.customer_id WHERE o.status='completed')
SELECT r.customer_id,cc.complaint_count,r.order_id,r.order_date,r.status,p.id product_id,p.name product_name,p.category
FROM r JOIN cc ON cc.customer_id=r.customer_id JOIN order_items i ON i.order_id=r.order_id JOIN products p ON p.id=i.product_id WHERE r.rn=1 ORDER BY cc.complaint_count DESC,r.customer_id;
```

## 10. Products without product cards, by category

Two completed, recent, single-product orders per category. Product IDs 1–12 (all product-card items) were excluded.

| order_id | order_date | status | customer_id | product_id | product name | category |
|---:|---|---|---:|---:|---|---|
| 5025 | 2026-06-27 | completed | 625 | 40 | Nexon One 29 | laptop |
| 4945 | 2026-06-27 | completed | 416 | 38 | Velar Edge 18 | laptop |
| 5026 | 2026-06-25 | completed | 640 | 24 | Pixelon One 15 | smartphone |
| 4980 | 2026-06-20 | completed | 534 | 26 | Pixelon Edge 15 | smartphone |
| 4968 | 2026-06-30 | completed | 180 | 33 | Iberia Go 3 | headphones |
| 4863 | 2026-06-29 | completed | 128 | 29 | Iberia Ultra 16 | headphones |

```sql
WITH c AS (SELECT order_id,COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id)
SELECT o.id order_id,o.order_date,o.status,o.customer_id,p.id product_id,p.name product_name,p.category
FROM orders o JOIN c ON c.order_id=o.id JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id
WHERE o.status='completed' AND c.n=1 AND p.category=:category AND p.id NOT IN (1,2,3,4,5,6,7,8,9,10,11,12) AND o.order_date >= '2026-01-01'
ORDER BY o.order_date DESC,o.id DESC LIMIT 2;
-- Run with :category = 'laptop', 'smartphone', and 'headphones'.
```

## Notes

- No completed single-product order was found on 2024-06-30, nor on any earlier order date in the sample. Used two completed single-product orders on the nearest available date, 2024-07-01; this is the active 24-month warranty boundary, not a 25-month example.
- Product-card IDs were read from the named KB cards; PRD §8.3 confirms the batch dates and warranty/return rules. Categories and product names above are the database values.
