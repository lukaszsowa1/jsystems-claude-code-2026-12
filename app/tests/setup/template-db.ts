// Template database for integration tests (ADR-002 section 8): built once per process by the real
// sample-data loader in a temp dir, then migrated. Tests copy it; nobody touches app/data/lab.db.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveSampleLoaderPath, setupDatabase } from '@/server/db/migrate';

let templatePath: string | undefined;

export function getTemplateDbPath(): string {
  if (templatePath && fs.existsSync(templatePath)) return templatePath;
  const target = path.join(os.tmpdir(), `hsd-template-${process.pid}.db`);
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(target + suffix, { force: true });
  setupDatabase({ databasePath: target, loaderPath: resolveSampleLoaderPath(), log: () => {} });
  process.once('exit', () => {
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(target + suffix, { force: true });
  });
  templatePath = target;
  return target;
}
