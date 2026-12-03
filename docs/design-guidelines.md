# Design Guidelines: JSystems brand

Extracted on 2026-12-03 from https://jsystems.pl/ (computed styles of visible elements, with the cookie banner and the third-party chat widget dismissed). Machine-readable tokens live in [`assets/design-tokens.json`](../assets/design-tokens.json); this document explains how to use them.

> **Licensing:** the JSystems logo is a trademark of JSystems. Confirm you are allowed to use it before using or redistributing it outside this course project.

## Assets

| Asset | Path | Notes |
|---|---|---|
| Homepage reference screenshot | [`../assets/homepage.png`](../assets/homepage.png) | Full page, 1016 px wide, no overlays. The visual reference for Manual QA |
| Logo, colour | [`../assets/logo.svg`](../assets/logo.svg) | 230×72 viewBox, grey `#656263` + red `#ED1C24`. Use on light backgrounds |
| Logo, white | [`../assets/logo-white.svg`](../assets/logo-white.svg) | Derived from `logo.svg` (the site applies `filter: brightness(0) invert(1)`). Use on dark or red backgrounds |
| Favicon | [`../assets/favicon.png`](../assets/favicon.png) | 96×96 PNG |
| Design tokens | [`../assets/design-tokens.json`](../assets/design-tokens.json) | Colours, typography, spacing, radii, shadows, components |
| Earlier brand logo | [`../assets/brand/jsystems.svg`](../assets/brand/jsystems.svg) | Already in the repository, not changed |

## Colors

### Brand

| Token | Hex | Usage |
|---|---|---|
| `brand.primary` | `#800000` | Main brand maroon: primary buttons, headings on white (H1), links, active nav, borders on featured cards |
| `brand.primaryDark` | `#5A0000` | Gradient start on featured/hero cards |
| `brand.primaryHover` | `#8B0000` | Hover state and CTA gradient ends |
| `brand.primaryLight` | `#A80000` | Gradient middle stop |
| `brand.primaryBright` | `#C41010` | Gradient end, high-energy accents |
| `brand.logoRed` | `#ED1C24` | Logo dots only. Do not use for UI |
| `brand.logoGray` | `#656263` | Logo wordmark only |
| `brand.accent` | `#EDC82B` | Gold for star ratings and highlights on dark sections |
| `brand.success` | `#2E7D32` | "Termin gwarantowany" (guaranteed date) labels, confirmations; bright variant `#4CAF50` on dark |
| `brand.warning` | `#F57F17` | "Few seats left" style warnings, on `#FFF8E1` |
| `brand.error` | `#C23B3B` | Error messages; on dark use `#FF7A7A` |
| `brand.info` | `#006EE9` | Informational chips, on `rgba(0,110,233,0.1)` |

### Backgrounds

| Token | Value | Usage |
|---|---|---|
| `background.default` | `#FFFFFF` | Light sections, cards, inputs |
| `background.light` | `#F5F5F5` | Subtle panels |
| `background.muted` | `#DEDEDE` | Testimonials section |
| `background.dark` | `#0D1117` | Hero and "cards" sections |
| `background.darker` | `#0B0F1A` | Course listing sections (the dominant dark surface) |
| `background.darkAlt` | `#111827` | Secondary dark panels |
| `background.glass` | `rgba(255,255,255,0.04)` | Cards on dark sections |
| `background.glassStrong` | `rgba(255,255,255,0.15)` | Chips, icon buttons on dark |
| `background.promoBar` | `rgba(128,0,0,0.92)` | Top promo bar |

### Text

| Token | Value | Usage |
|---|---|---|
| `text.primary` | `#000000` | Body text on light |
| `text.strong` / `text.secondary` | `#1A1A1A` / `#333333` | Body variants, input text |
| `text.muted` | `#888888` | Meta information, captions |
| `text.onDark` | `#FFFFFF` | Headings and text on dark/red |
| `text.onDarkSecondary` | `rgba(255,255,255,0.85)` | Body text on dark |
| `text.onDarkMuted` | `rgba(255,255,255,0.6)` | Meta text on dark (dates, labels) |

### Gradients

- **Featured / hero card:** `linear-gradient(145deg, #5A0000 0, #800000 30%, #A80000 60%, #C41010 100%)`
- **Large CTA:** `linear-gradient(135deg, #8B0000, #A00000, #8B0000)` with glow `0 6px 30px rgba(128,0,0,0.5)`
- **HOT badge:** `linear-gradient(135deg, #800000, #C00000)`

## Typography

- **Family:** `Poppins, "Poppins Fallback", Arial, sans-serif`. It is used for everything: headings, body text and buttons.
- **Source:** Google Fonts. The site loads `https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,400;0,500;0,700;0,800;1,400;1,700&display=swap`. Font files were **not** downloaded because they come from a third-party CDN, not the site's own origin. In the app, load Poppins from Google Fonts or a package such as `@fontsource/poppins`. Poppins is released under the SIL Open Font License, but check that before you redistribute it.
- **Fallback:** the site defines `Poppins Fallback` as `local("Arial")` with `size-adjust: 108.6%` (regular) and `103.83%` (bold) to reduce layout shift. Frameworks such as `next/font` generate the same thing automatically.
- **Icons:** Font Awesome 6 Free (solid/regular). This is an icon library, not part of the brand typeface.

| Weight token | Value | Usage |
|---|---|---|
| regular | 400 | Body text |
| medium | 500 | Nav sub-items, input text |
| semibold | 600 | Secondary buttons |
| bold | 700 | H1, H3, nav, primary buttons, badges |
| extrabold | 800 | Card titles (H2), large CTA, display text |

| Size token | Value | Usage |
|---|---|---|
| xs | 9px | Badges (HOT), uppercase, letter-spacing 0.8px |
| sm | 13px | Small outline buttons, meta |
| base | 14px | Inputs, secondary text |
| md | 16px | Body, primary button |
| lg | 18px | Nav items, light buttons |
| xl | 20px | H3 |
| 2xl | 22px | H2 / card titles (line-height 1.3), large CTA |
| 3xl | 24px | Footer CTA buttons |
| display | 42px | H1, colour `#800000` |

Hero tagline style: uppercase, wide letter-spacing, bold, white on a dark/red header ("JSYSTEMS: SZKOLENIA IT I AI DLA PROFESJONALISTÓW").

## Spacing

The base unit is **4px**. Common values: 4, 8, 12, 16, 20, 24, 32, 40, 60px.

- Header padding: 20px
- Promo bar padding: 11px 24px
- Primary button padding: 16px 30px; light button 12px 35px; large CTA 22px 60px
- Inputs: 14px 18px (form), 16px 14px (search)

## Border radius

| Token | Value | Usage |
|---|---|---|
| xs | 4px | Badges |
| sm | 8px | Form inputs, textareas |
| md | 12px | Course cards on dark sections |
| input | 14px | Search bar container |
| lg | 16px | Featured/hero cards, light cards (the most common card radius) |
| xl | 30px | Hero container |
| full | 50px | **All text buttons** (pill shape), the most common radius on the site |
| circle | 50% | Icon buttons, avatars |

## Shadows

- Card: `0 8px 32px rgba(0,0,0,0.12)`
- Search bar: `0 10px 40px rgba(0,0,0,0.28)`
- Light button on dark: `0 4px 25px rgba(0,0,0,0.25)`
- Icon button: `0 4px 14px rgba(0,0,0,0.12)`
- CTA glow: `0 6px 30px rgba(128,0,0,0.5)`

## Components

- **Promo bar:** a full-width strip at the very top, `rgba(128,0,0,0.92)`, white bold 17px text with an icon, and phone/email icons on the right in translucent white circles.
- **Header:** transparent, sitting over the dark hero (`#0D1117`) inside a rounded (30px) container with a dark-to-light overlay gradient. White logo on the left; search, cart and hamburger icons on the right as white glyphs in translucent circles (`rgba(255,255,255,0.2)`, border `rgba(255,255,255,0.5)`).
- **Navigation (menu drawer):** white background, items in 18px/700 black, sub-items in 16px/500, active item in `#800000`. A "HOT" badge (red gradient, 9px, 4px radius) marks AI trainings.
- **Search bar:** a white (`rgba(255,255,255,0.97)`) container with a 14px radius and a heavy shadow, a red magnifier icon, a placeholder ("Szukaj szkolenia..."), and a square maroon "Szukaj" button attached on the right.
- **Buttons:**
  - Primary: `#800000` background, white text, 700, pill radius.
  - Light on dark/red: white background, `#800000` text, 600, pill ("Sprawdź →", "Przejdź").
  - Large CTA: maroon gradient, 22px/800, pill, glow shadow.
  - Outline on dark: transparent, 1px white border, white 24px/600, pill.
  - Small outline: transparent, `#800000` text, 1px `rgba(128,0,0,0.25)` border, 13px/700, pill.
- **Inputs and textareas:** white, 8px radius, 14px 18px padding, 16px text. On the contact section they sit on dark/red backgrounds without visible borders.
- **Cards:** light cards are white with a 16px radius, a 1px maroon border and a soft shadow. Dark cards use `rgba(255,255,255,0.04)` with a 1px `rgba(255,255,255,0.08)` border and a 12px radius. Featured cards use the red gradient with white text, a "TERMIN GWARANTOWANY" chip (translucent white pill, green shield icon) and a date/duration meta row.
- **Status chips:** green on `#E8F5E9` (guaranteed), orange on `#FFF8E1` (warning), blue on `rgba(0,110,233,0.1)` (info).

### Applying it to the AI Chat app (suggestion)

- Chat surface: `background.default` or `background.darker` for a dark theme. User bubbles in `brand.primary` with white text; assistant bubbles on `background.light` (light theme) or `background.glass` with a `border.onDark` border (dark theme). Bubble radius `lg` (16px).
- Composer: style it like the search bar (white, 14px radius, strong shadow) with a maroon pill "Wyślij" button.
- Errors: `brand.error` text on a white card. Streaming or typing indicator: `brand.primary` dots.

## Logo usage

- Use [`assets/logo.svg`](../assets/logo.svg) (grey + red) on white or light backgrounds.
- Use [`assets/logo-white.svg`](../assets/logo-white.svg) on dark (`#0B0F1A`, `#0D1117`) or maroon backgrounds. The site shows the logo this way in the header.
- Header display size on the site is about 144×45px. Keep the original aspect ratio (230:72) and leave clear space at least equal to the height of the "J".
- Do not recolour the logo red/grey parts, add effects or stretch it. The tagline "INSPIRACJA · WIEDZA · REALIZACJA" is part of the wordmark.

## Visual style summary

JSystems presents itself as a confident, professional IT training company. A deep maroon (`#800000`) is the signature colour, set against near-black navy sections and clean white panels. The look is modern and slightly "tech": dark hero areas with circuit and particle imagery, glassy translucent cards, rich red gradients and soft shadows. Typography is Poppins throughout, with bold and extra-bold headings and generous pill-shaped buttons, which keeps it friendly and approachable. The tone is energetic and sales-driven (guaranteed dates, HOT badges, strong CTAs) while staying tidy and trustworthy.
