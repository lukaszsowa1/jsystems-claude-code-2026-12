import { runPreflight } from './preflight';

// Vitest globalSetup: runs once per vitest run. `npm test` already ran the
// preflight and sets PREFLIGHT_OK=1, so a direct `npx vitest` still enforces it.
export default async function setup(): Promise<void> {
  if (process.env.PREFLIGHT_OK) return;
  await runPreflight();
}
