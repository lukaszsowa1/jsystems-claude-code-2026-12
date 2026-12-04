// Migrations runner and first-time database setup (ADR-002 sections 3.1 and 3.3).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { getConfig } from '@/server/config';

const SAMPLE_TABLES = ['products', 'customers', 'orders', 'order_items', 'complaints'];
// Optional "main." schema and optional quoting (double quote, single quote, backtick, bracket).
const NAME = String.raw`(?:main\.)?["'\x60\[]?(?:${SAMPLE_TABLES.join('|')})["'\x60\]]?(?!\w)`;
const TARGETS: RegExp[] = [
  new RegExp(
    String.raw`\b(?:alter\s+table|drop\s+table(?:\s+if\s+exists)?|create\s+(?:temp(?:orary)?\s+)?table(?:\s+if\s+not\s+exists)?|insert\s+(?:or\s+\w+\s+)?into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+${NAME}`,
    'i',
  ),
  new RegExp(String.raw`\bcreate\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?[\w."]+\s+on\s+${NAME}`, 'i'),
];

/** Returns the statements of `sql` that create, alter, index, drop or write a sample table. */
export function findSampleTableViolations(sql: string): string[] {
  const stripped = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
  return stripped
    .split(';')
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter((s) => s !== '' && TARGETS.some((re) => re.test(s)));
}

function migrationsDir(): string {
  const candidates: string[] = [];
  try {
    candidates.push(path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations'));
  } catch {
    /* bundled: fall through to cwd */
  }
  candidates.push(path.resolve(/* turbopackIgnore: true */ process.cwd(), 'src/server/db/migrations'));
  const found = candidates.find((d) => fs.existsSync(d));
  if (!found) throw new Error('Nie znaleziono katalogu migracji (src/server/db/migrations)');
  return found;
}

export interface MigrationResult {
  version: number;
  applied: string[];
}

export function migrate(db: DatabaseSync, dir: string = migrationsDir()): MigrationResult {
  db.exec(
    'CREATE TABLE IF NOT EXISTS app_schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)',
  );
  const done = new Set(
    (db.prepare('SELECT version FROM app_schema_migrations').all() as { version: number }[]).map((r) => r.version),
  );
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}-.+\.sql$/.test(f))
    .sort();
  const applied: string[] = [];
  for (const file of files) {
    const version = Number.parseInt(file.slice(0, 3), 10);
    if (done.has(version)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const violations = findSampleTableViolations(sql);
    if (violations.length > 0) throw new Error(`Migracja ${file} modyfikuje tabele przykładowe: ${violations[0]}`);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO app_schema_migrations(version, name, applied_at) VALUES (?, ?, ?)').run(
        version,
        file.replace(/\.sql$/, ''),
        new Date().toISOString(),
      );
      db.exec('COMMIT');
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw new Error(`Migracja ${file} nie powiodła się: ${(e as Error).message}`);
    }
    applied.push(file);
  }
  const row = db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM app_schema_migrations').get() as { v: number };
  return { version: row.v, applied };
}

export function countSampleTables(db: DatabaseSync): Record<string, number> {
  return Object.fromEntries(
    SAMPLE_TABLES.map((t) => [t, (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n]),
  );
}

/** SAMPLE_DATA_LOADER through the validated config, falling back to the course default. */
export function resolveSampleLoaderPath(): string {
  try {
    return getConfig().sampleDataLoader;
  } catch {
    return path.resolve(
      /* turbopackIgnore: true */ process.cwd(),
      process.env.SAMPLE_DATA_LOADER?.trim() || '../course-materials/exercise-data/load-sqlite.mjs',
    );
  }
}

export interface SetupOptions {
  databasePath: string;
  loaderPath: string;
  log?: (line: string) => void;
}
export interface SetupResult {
  loaderRan: boolean;
  version: number;
  counts: Record<string, number>;
}

/** D-21: the loader runs only when the file is missing, in a fresh temp dir, never in the data dir. */
export function setupDatabase({ databasePath, loaderPath, log = console.log }: SetupOptions): SetupResult {
  let loaderRan = false;
  if (!fs.existsSync(databasePath)) {
    if (!fs.existsSync(loaderPath)) {
      throw new Error(`Nie znaleziono loadera danych przykładowych (SAMPLE_DATA_LOADER): ${loaderPath}`);
    }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hsd-loader-'));
    try {
      log(`Ładowanie danych przykładowych (${path.basename(loaderPath)}) w katalogu tymczasowym...`);
      const res = spawnSync(process.execPath, [loaderPath], { cwd: tmp, encoding: 'utf8' });
      if (res.status !== 0) throw new Error(`Loader danych zakończył się błędem: ${res.stderr || res.stdout}`);
      const produced = path.join(tmp, 'lab.db');
      if (!fs.existsSync(produced)) throw new Error('Loader nie utworzył pliku lab.db');
      fs.mkdirSync(path.dirname(databasePath), { recursive: true });
      fs.copyFileSync(produced, databasePath);
      fs.unlinkSync(produced);
      loaderRan = true;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  const db = new DatabaseSync(databasePath);
  try {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA busy_timeout = 5000');
    const missing = SAMPLE_TABLES.filter(
      (t) => !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t),
    );
    if (missing.length > 0) throw new Error(`Brak tabel przykładowych: ${missing.join(', ')}`);
    const { version, applied } = migrate(db);
    const counts = countSampleTables(db);
    log(`Baza: ${databasePath}`);
    log(`Wersja migracji: ${version}${applied.length ? ` (zastosowano: ${applied.join(', ')})` : ' (bez zmian)'}`);
    for (const [t, n] of Object.entries(counts)) log(`  ${t}: ${n}`);
    return { loaderRan, version, counts };
  } finally {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    db.close();
  }
}
