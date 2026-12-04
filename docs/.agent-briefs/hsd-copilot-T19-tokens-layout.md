# Brief T19 — Design tokens, layout and header

Plan row T19. Worker rules: edit only the listed files, no state-changing git, return a hand-off report. **Concurrent workers:** backend rows (T13–T18: `src/server/**`, `src/app/api/**`, `content/**`, `tests/integration/**`) and possibly T25 (`eval/**`). Do not touch their files or `package.json` (if you need a script, list it in the hand-off; the orchestrator adds `"tokens": "tsx scripts/tokens-to-css.ts"` and makes `dev`/`build` run it first).

## Read first
`docs/design-guidelines.md` (all), `assets/design-tokens.json`, `assets/homepage.png` (look at it), `assets/logo-white.svg`, `assets/favicon.png`; PRD §9 header; ADR-003 §3.1 (header), §3.7 (**visual system — binding**), D-32, TAC-003-04; research T02b §2 (Poppins via `next/font/google`), §3 (Tailwind 4 `@theme`); `src/lib/messages-pl.ts` (`BUSINESS_DATE_CHIP`, nav labels — add none; if a label is missing, list it in the hand-off), `src/server/config` (`getConfig().BUSINESS_DATE` — server components may read it).

## Editable files
`app/scripts/tokens-to-css.ts`, `app/src/app/tokens.css` (generated, committed), `app/src/app/globals.css`, `app/src/app/layout.tsx`, `app/src/app/icon.png` (copy of `assets/favicon.png`; delete nothing — leave `favicon.ico` if present but report it), `app/public/logo-white.svg` (copy), `app/src/components/layout/{Header,NavLink}.tsx`, `app/src/components/ui/{Button,Card,Badge,Chip,Spinner}.tsx` (small primitives used by later rows), `app/tests/unit/components/layout/*.test.tsx`, `app/tests/unit/meta/no-hex-literals.test.ts`.

## Requirements
- `tokens-to-css.ts` reads `assets/design-tokens.json` and writes `src/app/tokens.css` with a Tailwind 4 `@theme { … }` block: colours as `--color-<group>-<name>` (e.g. `--color-brand-primary`, `--color-background-darker`, `--color-text-muted`), radii `--radius-<name>`, shadows `--shadow-<name>`, font sizes `--text-<name>`, spacing as plain custom properties. Deterministic output (sorted keys) and a header comment "generated — do not edit". Running it twice produces identical files.
- `globals.css`: `@import "tailwindcss"; @import "./tokens.css";` base styles (body Poppins, 16 px, `--color-text-primary` on white), focus-visible ring in brand maroon.
- `layout.tsx`: `<html lang="pl">`, Poppins 400/500/600/700/800 via `next/font/google` (variable `--font-poppins`), metadata title "Hardware Service Decision Copilot". Shared `Header`: dark bar (`background.darker`), white logo left (~144×45, aspect 230:72), nav `Nowe zgłoszenie` (`/`) and `Zgłoszenia` (`/cases`) with active state (white bold + maroon underline), business-date chip `Data biznesowa: 2026-07-01` right (value from config on the server). Content area max-width ~1440 px, padding 24 px, `background.light` page background.
- UI primitives: `Button` variants `primary` (maroon, white, 700, pill radius 50 px, padding 12px 28px), `outline` (small outline: maroon text, 1 px `rgba(128,0,0,0.25)`, 13 px/700, pill), `ghost`; `disabled` styles; `loading` shows `Spinner`. `Card` (white, 16 px radius, 1 px maroon-tint border, card shadow). `Badge` for routing (success/warning/info/error colour pairs from ADR-003 §3.7, always icon + text). `Chip` small pill. No hex literals in components — use token classes like `bg-brand-primary`.
- Accessibility: nav is a `<nav aria-label="Główna nawigacja">`; skip link "Przejdź do treści".

## Tests (TDD)
`no-hex-literals.test.ts`: scans `src/components/**/*.{ts,tsx}` and `src/app/**/*.tsx` for `#[0-9a-fA-F]{3,8}\b` and fails listing matches (TAC-003-04). Component tests (`// @vitest-environment jsdom`): Header renders logo alt "JSystems", both nav links, the business-date chip text exactly; Button primary/outline classes and `disabled`. tokens script test: running the generator into a temp file twice gives identical output containing `--color-brand-primary: #800000`.

## Manual check
`npm run dev`, open `http://localhost:3000/` with the Playwright CLI (`& "$env:APPDATA\npm\playwright-cli.cmd" --help` for usage; from Git Bash: `"/c/Users/labuser/AppData/Roaming/npm/playwright-cli.cmd"`), take a screenshot at 1440×900 into `app/test-results/manual/T19-header.png` (gitignored folder) and compare with `assets/homepage.png` header (dark bar, white logo, maroon accents, Poppins). Describe the comparison.

## Verify and hand off
`npm test -- tests/unit/components/layout tests/unit/meta`, lint, typecheck, `npm run build`. Report files, commands with exit codes, screenshot path + comparison notes, scripts to add. Do not commit.
