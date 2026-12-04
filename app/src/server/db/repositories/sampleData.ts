// Read-only access to the imported sample tables (ADR-002 section 3.4). No writes here, ever.
import type { HistoryEntry } from '@/domain/types';
import type { Db, Row } from './shared';

export interface OrderItem {
  productId: number;
  productName: string;
  category: string;
  quantity: number;
  unitPrice: number;
}
export interface OrderWithItems {
  id: number;
  orderDate: string;
  status: string;
  customerId: number;
  customerName: string;
  items: OrderItem[];
}
export interface Product {
  id: number;
  name: string;
  category: string;
  price: number;
  supplier: string;
}

export function getOrder(db: Db, orderId: number): OrderWithItems | null {
  const o = db
    .prepare(
      `SELECT o.id, o.order_date, o.status, o.customer_id, c.name AS customer_name
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`,
    )
    .get(orderId) as Row | undefined;
  if (!o) return null;
  const items = db
    .prepare(
      `SELECT oi.product_id, p.name, p.category, oi.quantity, oi.unit_price
       FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ? ORDER BY oi.id`,
    )
    .all(orderId) as Row[];
  return {
    id: o.id as number,
    orderDate: o.order_date as string,
    status: o.status as string,
    customerId: o.customer_id as number,
    customerName: o.customer_name as string,
    items: items.map((i) => ({
      productId: i.product_id as number,
      productName: i.name as string,
      category: i.category as string,
      quantity: i.quantity as number,
      unitPrice: i.unit_price as number,
    })),
  };
}

function toProduct(r: Row): Product {
  return { id: r.id as number, name: r.name as string, category: r.category as string, price: r.price as number, supplier: r.supplier as string };
}

export function getProduct(db: Db, productId: number): Product | null {
  const r = db.prepare('SELECT id, name, category, price, supplier FROM products WHERE id = ?').get(productId) as Row | undefined;
  return r ? toProduct(r) : null;
}

/** Case-insensitive, trimmed, exact name match within the category. */
export function findProductByName(db: Db, category: string, model: string): Product | null {
  const r = db
    .prepare(
      `SELECT id, name, category, price, supplier FROM products
       WHERE lower(trim(category)) = lower(trim(?)) AND lower(trim(name)) = lower(trim(?)) ORDER BY id LIMIT 1`,
    )
    .get(category, model) as Row | undefined;
  return r ? toProduct(r) : null;
}

export function listCategories(db: Db): string[] {
  return (db.prepare('SELECT DISTINCT category FROM products ORDER BY category').all() as Row[]).map((r) => r.category as string);
}

/** Sample complaints (through orders.customer_id) merged with CLOSED app cases, newest first. */
export function getCustomerHistory(db: Db, customerId: number, limit: number): { count: number; entries: HistoryEntry[] } {
  const union = `
    SELECT c.created_at AS date, p.name AS product_name, c.type AS type, c.reason_category AS reason,
           CASE c.decision WHEN 'accepted' THEN 'accept' WHEN 'rejected' THEN 'reject'
             WHEN 'partial refund' THEN 'partial_refund' ELSE c.decision END AS decision,
           'historical' AS source, c.id AS ref
    FROM complaints c
      JOIN orders o ON o.id = c.order_id
      JOIN products p ON p.id = c.product_id
    WHERE o.customer_id = ?1
    UNION ALL
    SELECT substr(d.decided_at, 1, 10), COALESCE(p.name, ac.form_model), ac.type, ac.reason_category,
           d.decision, 'app', ac.id
    FROM app_cases ac
      JOIN app_final_decisions d ON d.case_id = ac.id
      LEFT JOIN products p ON p.id = ac.product_id
    WHERE ac.customer_id = ?1 AND ac.status = 'closed'`;
  const count = (db.prepare(`SELECT COUNT(*) AS n FROM (${union})`).get(customerId) as { n: number }).n;
  const rows = db
    .prepare(`SELECT * FROM (${union}) ORDER BY date DESC, source DESC, ref DESC LIMIT ?2`)
    .all(customerId, limit) as Row[];
  return {
    count,
    entries: rows.map((r) => ({
      date: r.date as string,
      productName: r.product_name as string,
      type: r.type as 'complaint' | 'return',
      reasonCategory: r.reason as string,
      decision: r.decision as string,
      source: r.source as 'historical' | 'app',
    })),
  };
}
