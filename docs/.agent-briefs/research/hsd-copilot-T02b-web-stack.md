# T02b Research — Web stack

Research scope: only the topics listed in T02b. Context7 was resolved and queried before checking npm versions with `npm view <package> version`. npm versions below are latest at the time checked (2026-12-04); pin resolved versions in the app lockfile. Context7 IDs are shown per item.

## 1. `create-next-app`

- **VERIFIED:** npm `create-next-app` latest is **16.5.0**. The flags for a non-interactive TypeScript App Router scaffold in `src/`, using Tailwind, ESLint, npm, and `@/*` are `--yes --ts --app --src-dir --tailwind --eslint --use-npm --import-alias "@/*"`. `--yes` suppresses questions; `--webpack` explicitly opts out of the default Turbopack bundler, so the CLI does not need to ask which bundler to use.
- Minimal PowerShell command (from the parent directory, where `app` does not already exist):

  ```powershell
  npx create-next-app@latest app --yes --ts --app --src-dir --tailwind --eslint --use-npm --import-alias "@/*" --webpack
  ```

- **VERIFIED:** It refuses to scaffold into a directory containing an unapproved conflicting entry. `README.md` is not in the current allowlist, so a pre-existing `README.md` is listed as a conflict; the command instructs the user to choose another directory or remove the conflict. Do not run the command against a directory with a README.
- **Context7:** `/vercel/next.js` (create-next-app CLI/reference and `isFolderEmpty` implementation). **npm version:** `create-next-app@16.5.0`.
- **DIFFERS FROM ADR:** None found in ADR-000 §2–§4, §10 or ADR-003.

## 2. Next.js 16

- **VERIFIED — route runtime and dynamic params:** A Route Handler can explicitly export `runtime = 'nodejs'`. In Next 16, dynamic route `params` is a `Promise` and should be awaited.

  ```ts
  export const runtime = 'nodejs'

  export async function GET(
    _request: Request,
    { params }: { params: Promise<{ id: string }> },
  ) {
    const { id } = await params
    return Response.json({ id })
  }
  ```

- **VERIFIED — external packages:** `serverExternalPackages` is not required for current Next 16 `sharp`: Next's built-in auto-externalized package list already includes `sharp`. Node built-ins, including `node:sqlite`, are externalized automatically by the server build; do not add `node:sqlite` to `serverExternalPackages`. The config option remains available for other packages that need native Node `require` behavior.
- **VERIFIED — Poppins:** Import `Poppins` from `next/font/google`; `weight` accepts a string or an array for a non-variable font. The ADR's requested weights can be expressed as an array, provided those weights are available for the selected Google font. Fallback metric adjustment is supported by `adjustFontFallback` (enabled by default).

  ```tsx
  import { Poppins } from 'next/font/google'

  const poppins = Poppins({
    weight: ['400', '500', '600', '700', '800'],
    subsets: ['latin'],
    display: 'swap',
  })
  ```

- **VERIFIED — production commands and lint:** `next build` creates the production build; `next start` serves it and requires a successful build first. In Next 16, `next lint` was removed, `next build` no longer runs lint, and the `eslint` key in `next.config` is no longer supported. Call ESLint's CLI separately (for example, `eslint .`). Next 16 defaults `next dev` and `next build` to Turbopack; CLI `--webpack` opts out.
- **Context7:** `/vercel/next.js` (route handlers, runtime, package bundling, fonts, Next 16 upgrade guide and CLI). **npm versions:** `next@16.5.0`; `sharp@0.35.6` (the Node built-in `node:sqlite` has no npm package version).
- **DIFFERS FROM ADR:** ADR-000 §4/TAC-07 says to declare `runtime = 'nodejs'` on handlers using DB, sharp, or OpenRouter. Next 16 documentation says Node.js is already the default, and specifically says to remove the `runtime` export when Cache Components is enabled (its default runtime is Node.js). Therefore, the blanket requirement to declare the export conflicts with enabling Cache Components; report both requirements, do not silently combine them. ADR-000's Node-runtime intent itself remains correct. Next dynamic params being async is an implementation detail not specified by the ADR. No conflict in the ADR's Poppins weights or separate lint stage.

## 3. Tailwind CSS 4 with Next.js

- **VERIFIED:** npm latest versions are `tailwindcss@4.3.5` and `@tailwindcss/postcss@4.3.5`. The PostCSS plugin is the separate package `@tailwindcss/postcss`. Import Tailwind in the main stylesheet with `@import "tailwindcss"`; define tokens in `@theme`. A `--color-*` theme variable creates matching color utilities.

  ```css
  @import "tailwindcss";

  @theme {
    --color-brand-primary: #800000;
  }
  ```

- **Context7:** `/tailwindlabs/tailwindcss.com` (v4 PostCSS setup, import, and theme variables). **npm versions:** `tailwindcss@4.3.5`, `@tailwindcss/postcss@4.3.5`.
- **DIFFERS FROM ADR:** None. ADR-003 §3.7's `@theme` token approach is supported; add `@tailwindcss/postcss` to PostCSS configuration rather than registering `tailwindcss` itself as the PostCSS plugin.

## 4. `react-markdown`

- **VERIFIED:** npm latest is `react-markdown@10.1.0`. Raw HTML is not parsed into HTML elements by default; it is escaped and rendered as visible text. `skipHtml` can instead drop raw HTML nodes. Override links with the `components` prop. Do not add `rehype-raw` for untrusted agent output.

  ```tsx
  import Markdown, { type Components } from 'react-markdown'

  const components: Components = {
    a({ node, ...props }) {
      return <a {...props} target="_blank" rel="noopener noreferrer" />
    },
  }

  <Markdown components={components}>{message}</Markdown>
  ```

- **Context7:** `/remarkjs/react-markdown` (default HTML behavior and `components`). **npm version:** `react-markdown@10.1.0`.
- **DIFFERS FROM ADR:** ADR-003 §3.4/Decision D-33's “raw HTML disabled” is accurate as a security outcome; more precisely, raw HTML is displayed as escaped text unless `skipHtml` is set, rather than being silently omitted. The anchor behavior specified by the ADR is supported.

## 5. Vitest

- **VERIFIED:** npm latest is `vitest@5.1.2`. Default environment is `node`; install a DOM environment separately for component tests: latest `jsdom@31.0.1` or `happy-dom@21.0.4`. Use `environment: 'jsdom'`/`'happy-dom'` globally or the `// @vitest-environment jsdom` file pragma to keep most tests in Node. `globalSetup` runs once in the main process before workers; `setupFiles` run before each test file in the worker and are suitable for matcher registration.
- **VERIFIED:** Coverage CLI is `vitest run --coverage`; the V8 provider is `@vitest/coverage-v8`, separately versioned at latest **5.1.2**. Set `coverage.provider: 'v8'` if explicitly configuring it. Positional CLI arguments filter test files by relative-path substring (case-insensitive); `-t` filters full test names by regex.

  ```ts
  import { defineConfig } from 'vitest/config'

  export default defineConfig({
    test: {
      environment: 'node',
      globalSetup: ['./tests/preflight.ts'],
      coverage: { provider: 'v8' },
    },
  })
  ```

  ```ts
  // A component test file can opt into jsdom:
  // @vitest-environment jsdom
  ```

- Example focused invocations: `vitest run tests/unit/rules.test.ts`; `vitest run -t 'rule name pattern'`.
- **Context7:** `/vitest-dev/vitest` (environment, setup lifecycle, coverage and CLI filters). **npm versions:** `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `jsdom@31.0.1`, `happy-dom@21.0.4`.
- **DIFFERS FROM ADR:** ADR-000 §10 calls the real-endpoint preflight “Vitest global setup”; that is the correct once-per-run hook. It must not be confused with `setupFiles`, which runs for every test file. The ADR's `npm test -- <filter>` wrapper must preserve its own preflight; Vitest's native positional filter alone does not provide that guarantee.

## 6. Playwright Test

- **VERIFIED:** npm latest is `@playwright/test@1.65.2`. `webServer` accepts an `env` object (merged over `process.env`) and can be an array to start multiple servers. With an array, explicitly set `use.baseURL`. File inputs support `Locator.setInputFiles`, with paths, arrays of paths, buffers, or `[]` to clear.

  ```ts
  import { defineConfig } from '@playwright/test'

  export default defineConfig({
    webServer: [
      {
        command: 'npm run start',
        url: 'http://127.0.0.1:3000',
        env: { STEP_TIMEOUT_MS: '50' },
      },
      {
        command: 'npm run backend',
        url: 'http://127.0.0.1:3333',
      },
    ],
    use: { baseURL: 'http://127.0.0.1:3000' },
  })
  ```

  ```ts
  // A Playwright test:
  import { test } from '@playwright/test'

  test('uploads a photo', async ({ page }) => {
    await page.getByLabel('Photo').setInputFiles('assets/example-images/laptop-2.webp')
  })
  ```

- **Context7:** `/microsoft/playwright` (Test `webServer` and `Locator.setInputFiles`). **npm version:** `@playwright/test@1.65.2`.
- **DIFFERS FROM ADR:** None. ADR-003's upload API and ADR-000's Playwright E2E/manual QA choice are supported. Windows note: Playwright documents that its `webServer.gracefulShutdown` signal option is ignored on Windows.

## 7. ESLint flat config, import cycles, and restricted imports

- **VERIFIED:** npm latest versions: `eslint@10.16.0`, `eslint-config-next@16.5.0`, `eslint-plugin-import-x@4.19.0`. Next 16 supports flat config using `eslint-config-next/core-web-vitals` and, for TypeScript, `eslint-config-next/typescript`. The flat-config-compatible import-x plugin exports `importX.flatConfigs.recommended`; its cycle rule is **`import-x/no-cycle`**.
- **VERIFIED:** ESLint core's `no-restricted-imports` rule supports pattern groups in flat config. Use the `@/server/**` glob in an override covering the client-component files. Scope matching is by ESLint file patterns; the rule itself does not inspect a `'use client'` directive.

  ```js
  import { defineConfig, globalIgnores } from 'eslint/config'
  import nextVitals from 'eslint-config-next/core-web-vitals'
  import nextTs from 'eslint-config-next/typescript'
  import { importX } from 'eslint-plugin-import-x'

  export default defineConfig([
    ...nextVitals,
    ...nextTs,
    importX.flatConfigs.recommended,
    {
      files: ['src/**/*.{js,jsx,ts,tsx}'],
      rules: { 'import-x/no-cycle': 'error' },
    },
    {
      files: ['src/components/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': ['error', {
          patterns: [{ group: ['@/server/**'], message: 'Client components must not import server modules.' }],
        }],
      },
    },
    globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
  ])
  ```

- **VERIFIED:** Next 16 removed `next lint`; use `eslint .` (or a scoped ESLint CLI invocation) as its own npm script. `next build` does not run lint.
- **Context7:** `/eslint/eslint` (flat config and `no-restricted-imports` glob patterns), `/un-ts/eslint-plugin-import-x` (flat config and `no-cycle`), `/vercel/next.js` (Next flat config and lint removal). **npm versions:** `eslint@10.16.0`, `eslint-config-next@16.5.0`, `eslint-plugin-import-x@4.19.0`.
- **DIFFERS FROM ADR:** ADR-000 §4 names the rule as `import/no-cycle`. With the verified import-x package, use `import-x/no-cycle`; the rule namespace differs. ADR-000 §4 and ADR-003 §5's server-import restriction is feasible with core `no-restricted-imports`, but its file override must cover every client component (not merely `src/components` if client files exist elsewhere). ADR-000's lint stage remains valid, but any old `next lint` command must be replaced by the ESLint CLI.

## 8. `tsx` or Node 24.22 native type stripping

- **VERIFIED:** npm latest `tsx` is **4.23.15**. It can run TypeScript scripts directly, and its resolver supports `compilerOptions.paths` aliases from `tsconfig.json`.
- **VERIFIED:** Node **24.22** can execute `.ts` using native type stripping (stable in Node 24.12). It can follow explicit relative `.ts` imports when the syntax is erasable, but it ignores `tsconfig.json`; therefore, it cannot resolve TypeScript `paths` aliases. It also does not type-check or transform TypeScript syntax that requires code generation.

  ```ts
  // script.ts — native Node can resolve this explicit relative import.
  import { run } from './helper.ts'
  run()
  ```

  ```powershell
  node script.ts
  # For tsconfig path aliases, use tsx instead:
  npx tsx script.ts
  ```

- **Context7:** `/privatenumber/tsx` (script execution and path aliases), `/websites/nodejs_latest-v24_x_api` (Node 24 TypeScript type stripping). **npm version:** `tsx@4.23.15`; Node version applies to the supplied Node 24.22 runtime, not an npm package.
- **DIFFERS FROM ADR:** None. ADR-000 §3's `eval/run-eval.ts` and `scripts/db-setup.ts` can use `tsx`; Node's native stripping is not a substitute when those scripts rely on TS path aliases.

## 9. React Testing Library and jest-dom with Vitest

- **VERIFIED:** npm latest versions: `@testing-library/react@16.3.3`, `@testing-library/dom@10.4.2`, and `@testing-library/jest-dom@8.0.0`. React Testing Library v16+ requires `@testing-library/dom`. Use a DOM environment such as `jsdom`; load jest-dom's Vitest entry from a Vitest `setupFiles` module.

  ```ts
  // tests/setup.ts
  import '@testing-library/jest-dom/vitest'
  ```

  ```ts
  // vitest.config.ts
  import { defineConfig } from 'vitest/config'

  export default defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
    },
  })
  ```

  ```tsx
  import { render, screen } from '@testing-library/react'

  render(<button>Save</button>)
  expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  ```

- **Context7:** `/testing-library/react-testing-library`, `/testing-library/jest-dom`, `/vitest-dev/vitest` (DOM setup and matchers). **npm versions:** `@testing-library/react@16.3.3`, `@testing-library/dom@10.4.2`, `@testing-library/jest-dom@8.0.0`.
- **DIFFERS FROM ADR:** ADR-003 §8's component-test setup is compatible; it should use `jsdom` or `happy-dom` and the Vitest-specific `@testing-library/jest-dom/vitest` import, not the Jest-only entry point.
