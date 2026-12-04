// Helpers that call route handlers directly with `new Request(...)` against a fresh SQLite copy.
// getDb() returns the connection cached on globalThis, so installing the copy there is enough.
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { freshDb } from './db';

const IMAGES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/example-images');

/** Installs a fresh copy of the template DB as the process-wide connection and returns it. */
export function useFreshDb(): DatabaseSync {
  const db = freshDb();
  globalThis.__hsdDb = db;
  return db;
}

export function releaseDb(db: DatabaseSync): void {
  if (globalThis.__hsdDb === db) globalThis.__hsdDb = undefined;
  if (db.isOpen) db.close();
}

const TYPES: Record<string, string> = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

export function examplePhoto(name: string): File {
  const ext = path.extname(name).toLowerCase();
  return new File([new Uint8Array(fs.readFileSync(path.join(IMAGES_DIR, name)))], name, { type: TYPES[ext] ?? 'application/octet-stream' });
}

export const DEFAULT_FIELDS: Record<string, string> = {
  type: 'complaint',
  reasonCategory: 'battery issue',
  orderNumber: '1',
  category: 'smartphone',
  model: 'Pixelon Edge 27',
  purchaseDate: '2024-07-12',
  description: 'Bateria rozładowuje się bardzo szybko',
};

/** Builds the POST /api/cases multipart request. A `null` override removes the field; `photo: null` omits the photo. */
export function createCaseRequest(overrides: Record<string, string | null> = {}, photo: File | null = examplePhoto('laptop-1.png')): Request {
  const form = new FormData();
  const fields = { ...DEFAULT_FIELDS, ...overrides };
  for (const [key, value] of Object.entries(fields)) if (value !== null) form.set(key, value);
  if (photo) form.set('photo', photo);
  return new Request('http://localhost/api/cases', { method: 'POST', body: form });
}

export const getRequest = (pathAndQuery: string): Request => new Request(`http://localhost${pathAndQuery}`);

export const idContext = (id: string | number) => ({ params: Promise.resolve({ id: String(id) }) });
export const orderContext = (orderId: string | number) => ({ params: Promise.resolve({ orderId: String(orderId) }) });

export function sampleTableCounts(db: DatabaseSync): Record<string, number> {
  const out: Record<string, number> = {};
  for (const table of ['products', 'customers', 'orders', 'order_items', 'complaints']) {
    out[table] = (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  }
  return out;
}
