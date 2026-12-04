// npm run db:reset -- --yes (ADR-002 section 3.1): deletes the database (all app cases!) and runs setup again.
import fs from 'node:fs';
import { resolveDatabasePath } from '../src/server/db/connection';
import { resolveSampleLoaderPath, setupDatabase } from '../src/server/db/migrate';

if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');

const databasePath = resolveDatabasePath();
const files = ['', '-wal', '-shm'].map((s) => databasePath + s);

if (!process.argv.includes('--yes')) {
  console.log('db:reset usunęłoby (w tym wszystkie zgłoszenia aplikacji):');
  for (const f of files) if (fs.existsSync(f)) console.log(`  ${f}`);
  console.log('Nic nie usunięto. Uruchom ponownie z flagą --yes: npm run db:reset -- --yes');
  process.exit(1);
}

for (const f of files) fs.rmSync(f, { force: true });
try {
  setupDatabase({ databasePath, loaderPath: resolveSampleLoaderPath() });
} catch (e) {
  console.error(`db:reset nie powiodło się: ${(e as Error).message}`);
  process.exit(1);
}
