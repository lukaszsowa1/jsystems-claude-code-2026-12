// npm run db:setup (ADR-002 section 3.1): loads the sample data on first run, applies migrations, prints counts.
import fs from 'node:fs';
import { resolveDatabasePath } from '../src/server/db/connection';
import { resolveSampleLoaderPath, setupDatabase } from '../src/server/db/migrate';

if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');

try {
  setupDatabase({ databasePath: resolveDatabasePath(), loaderPath: resolveSampleLoaderPath() });
} catch (e) {
  console.error(`db:setup nie powiodło się: ${(e as Error).message}`);
  process.exit(1);
}
