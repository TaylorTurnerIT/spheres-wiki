---
created: 2026-06-15T00:00:00Z
last_edited: 2026-06-15T00:00:00Z
source: extracted from src/styles/global.css (brownfield codify)
---

# DESIGN.md — Spheres Wiki

> Authoritative visual spec for the Spheres tabletop RPG wiki (Power / Might / Guile / Champions).
> Extracted from the existing, mature design system in `src/styles/global.css`. Token names below
> are the **real** CSS custom properties in use — reference them, do not invent parallel names.

---

## 1. Visual Theme & Atmosphere

A warm, parchment-bound reference tome. Think: a well-worn rulebook on aged paper under candlelight —
serif throughout, restrained ornament, dense but legible. This is a reference work first; every element
serves wayfinding and reading, not spectacle. Decoration is limited to sphere iconography and the
four-orb logo flourish.

The defining mechanic is **per-system recoloring**: the page background and chrome stay neutral
parchment, while one accent color (`--clr-active` / `--clr-ns`) floods the active game system's pages —
crimson for the brand/home, blue for Power, rust for Might, purple for Guile, green for Champions.
A reader always knows which system they're in by color alone.

**Key attributes:** Warm, editorial, scholarly, dense-but-readable, restrained
**Density:** Medium-high — compact cards, tight metadata, information-rich pages
**Personality:** Annotated grimoire, not flashy storefront
**Color strategy:** Neutral canvas + single per-system accent that swaps site-wide

---

## 2. Color Palette & Roles

### Surface (neutral canvas)
| Token | Hex | Role |
|-------|-----|------|
| `--clr-bg` | #e3ddd6 | Page background; recessed surfaces (cards, tabs at rest, banners) |
| `--clr-surface` | #ede8df | Raised surfaces — content area, sidebar, dropdowns, active tab |
| `--clr-border` | #c0b9b0 | Hairline borders, dividers, rules |

### Text
| Token | Hex | Role |
|-------|-----|------|
| `--clr-text` | #1c1c1c | Primary body text, headings on neutral |
| `--clr-text-strong` | derived (`--clr-text` 25% + `#000` light / 20% + `#fff` dark) | High-contrast neutral ink for bold prose (`<strong>`, `<b>`) |
| `--clr-muted` | #5c524d | Secondary text, captions, metadata, source labels, section eyebrows |

### Brand & Action
| Token | Hex | Role |
|-------|-----|------|
| `--clr-brand` | #990000 | Crimson brand anchor — logo, home nav links, focus rings, default `--clr-active` |
| `--clr-cta` | #196424 | Green call-to-action. `.shop-btn` fills with `--clr-champ` instead, for contrast (§4) |

### System Accents (the swap set)
| Token | Hex | System | Notes |
|-------|-----|--------|-------|
| `--clr-power` | #174b93 | Spheres of Power | Blue |
| `--clr-might` | #8f2d00 | Spheres of Might | Rust |
| `--clr-guile` | #5a2d96 | Spheres of Guile | Purple |
| `--clr-champ` | #165a1c | Champions of the Spheres | Green |

**Active-color mechanism:**
- `--clr-active` — the current page's dominant accent. Defaults to `--clr-brand`; overridden per page by `[data-system="power|might|guile|champions"]`.
- `--clr-ns` — namespace color for inline/repeated accent (set by `.power/.might/.guile/.champ` classes and the same `[data-system]` attributes).
- Drive all per-system color through these two vars; never hardcode a system hex in a component.

### Tag Semantic Buckets (≤4 hues)
| Token | Light | Dark themes | Role |
|-------|-------|-------------|------|
| `--clr-tag-tier-base` | `--clr-ns` 55% + `#000` 45% | `--clr-ns` 55% + `--clr-text` 45% | Base Ability tag |
| `--clr-tag-tier-basic` | `--clr-ns` | `--clr-ns` | Basic talent tag (system color) |
| `--clr-tag-tier-adv` | `--clr-ns` 60% + `#152` 40% | `--clr-ns` 70% + `#cfe8d8` 30% | Advanced talent tag |
| `--clr-tag-rules` | `#8c1d40` | `#f08ba0` | PF1e rules descriptor — Ex / Su / Sp |

Mixes are `color-mix(in srgb, …)`. `--clr-ns` falls back to `--clr-brand`.

- **Scope:** declare the tier tokens on `.talent-tag`, not `:root`. They derive from the element's own `--clr-ns`, which `:root` cannot resolve.
- **Dark themes:** accents are pastels, so the tier mixes lighten them instead of adding black. The overrides sit under `@media screen`, so print keeps the light mixes.
- **Wiring:** `data-tag` on the badge selects the bucket (`base`, `basic`, `advanced`, and `extraordinary` / `supernatural` / `spell-like` for rules). All other tags use `--clr-ns`. Every pill must reach 4.5:1 in every theme (`tests/lib/designTokens.test.ts`).

### Themes (Light & Dark Modes)
The built-in themes ship, plus one user-built `custom` theme. `src/config/themes.ts` is the single registry. Its tokens match the `:root[data-theme="…"]` blocks in `global.css` one to one (`tests/lib/designTokens.test.ts`).

| Polarity | Theme id → label |
|----------|------------------|
| Light | `light` → Light (default) · `light-vellum` → Ivory Vellum · `light-sage` → Botanical Folio · `light-slate` → Glacier Ledger · `light-linen` → Warm Linen · `light-lavender` → Arcane Folio · `light-moss` → Herbarium · `light-rose` → Wax & Vellum · `light-high-contrast` → High-Contrast Parchment (AAA) · `light-aon` → Classic Reference |
| Dark | `dark-night` → Dark Night (default) · `dark-parchment` → Aged Leather · `dark-smoked-umber` → Smoked Umber · `dark-mahogany` → Mahogany & Wax Seal · `dark-vellum-slate` → Candlelit Vellum-Slate · `dark-obsidian` → Obsidian & Brass · `dark-forest` → Verdant Library · `dark-plum` → Arcane Twilight · `dark-high-contrast` → High-Contrast Ink (AAA) · `dark-aon` → Archives of Nethys · `dark-orc` → Orchives |

- **Attributes:** the root element carries `data-theme` (the id) and `data-polarity` (`light` or `dark`). An inline script in `Base.astro` sets both before first paint.
- **Polarity:** write dark-mode rules against `:root[data-polarity="dark"]`, never against a list of theme ids. Shadows, image backings, and tag-tier mixes use it, so `custom` themes work too.
- **Storage:** `spheres-wiki-theme` holds a preset id or `custom`. No value means "Match System", which follows `prefers-color-scheme` live. `spheres-wiki-custom-theme` holds the validated custom palette, applied as inline `--clr-*` properties.
- **Print:** `@media print` forces light tokens, so printed pages do not waste ink.

All text/surface pairs target WCAG AA contrast. `light-high-contrast` and `dark-high-contrast` target AAA (≥7.0:1).

### Theme Picker Modal
The round header button opens a native `<dialog class="theme-modal">`.

- Header row: "Color Theme", a **Match System** button that names the resolved default, and a 44×44 close button.
- Body: **Light** themes on the left, **Dark** themes on the right. They stack, Light first, at ≤640px. A saved custom theme gets its own card above both columns.
- Footer: a link to the Theme Builder.
- The dialog is empty in static HTML. `themeModalClient.ts` renders it on first open.
- Picking a theme closes the dialog and cross-fades the page. Escape and a backdrop click close it. Focus returns to the header button.

### Theme Cards
`.theme-card` is shared by the modal and `/preferences/`: a mini swatch (canvas, raised surface, border, brand bar, four system dots) beside the label and description. The selected card has a 2px inset `--clr-active` ring. Swatch colors come only from theme tokens, passed as `--sw-*` properties by `themeSwatch.ts`. Never hardcode a theme hex in a card.

### Theme Builder (`/preferences/#theme-builder`)
Users can clone a preset, generate a palette from hue, tint, depth, and contrast settings, re-solve the accents, or edit each color. The draft changes only a scoped preview (inline `--clr-*` plus its own `data-polarity`) with a contrast scorecard. The page changes only on **Apply & Save**. Palettes export and import as JSON, and copy as CSS.

The color-math modules (`colorMath`, `colorPareto`, `themeSynth`) load on `/preferences/` only. Do not import them from header or layout code.

### Home Hero
`light` and `light-vellum` use the painted parchment art. `dark-night` uses the night art. Every other theme, including `custom`, uses a gradient vignette built from its own `--clr-bg`, `--clr-surface`, and `--clr-brand`.

---

## 3. Typography Rules

### Font Stack
- **Display / Heading:** `--font-display` → `"Cinzel", serif` (self-hosted via @fontsource)
- **Body:** `--font-body` → `"Crimson Text", serif` (self-hosted via @fontsource)
- **Code:** none defined — no monospace surface in current UI

Cinzel (engraved Roman caps) carries all headings, names, labels, and badges. Crimson Text carries
prose, nav, and descriptions. Both serif — there is no sans in the system.

### Type Scale
All `font-size: inherit` is reset on `h1`–`h6`; size comes from the class, not the tag.

| Token | Size | Typical Weight | Line Height | Letter Spacing | Font | Usage |
|-------|------|----------------|-------------|----------------|------|-------|
| `--fs-xl` | 1.3rem (~20px) | 700 | 1.2 | 0.02em | Display | Site title, page title (non-article), prose `h1` outside articles |
| `--fs-lg` | 1.125rem (18px) | 700 | 1.2 | 0.02em | Display | Prose `h2` |
| `--fs-body` | clamp(1rem→1.125rem) fluid | 400 | 1.5 (prose 1.6) | 0 | Body | Body prose, entry descriptions |
| `--fs-md` | clamp(0.9375rem→1rem) fluid | 400 / 600–700 | 1.55 | 0 | Body / Display | Talent body, nav, class names, prose `h3` |
| `--fs-base` | 0.875rem (14px) | 600 | 1.0–1.2 | 0 | Body | Compact nav links, sphere lists, prose `h4` |
| `--fs-sm` | 0.8125rem (13px) | 600–700 | 1.4 | 0 | varies | Sidebar links, tabs, search results |
| `--fs-xs` | 0.75rem (12px) | 400–700 | 1.4 | 0–0.06em | varies | Metadata, callouts, breadcrumb, TOC body |
| `--fs-2xs` | 0.75rem (12px) | 700 | — | 0.03–0.07em | Display | Small labels, card names, eyebrows |
| `--fs-3xs` | 0.75rem (12px) | 700 | — | 0.03–0.08em | Display | Micro caps — source labels, tags, group labels |

> Note: `--fs-2xs`/`--fs-3xs` collapsed to 12px (were 11px/10px) for legibility; kept as distinct tokens for intent.

### Article Heading Hierarchy
Article pages use a larger, strictly descending scale. Every fixed size multiplies by `--content-scale`.
Body rules apply to `.article-content .content-body` headings with no class (rendered Markdown), so
component headings keep their own size.

| Level | Size | Font / Weight | Color | Decoration |
|-------|------|---------------|-------|------------|
| Page title (`.article-header .page-title`) | `clamp(1.75rem, 4.2vw, 2.25rem)` | Display 700 | `--clr-active` | line-height 1.15 |
| `h1` | 1.65rem | Display 700 | `--clr-active` | bottom hairline |
| `h2` | 1.45rem | Display 700 | `--clr-active` | bottom hairline, `--sp-7` above |
| `h3` | 1.2rem | Display 700 | `--clr-active` | `--sp-6` above |
| `h4` | `--fs-body` | Display 700 | `--clr-active` | — |
| `h5` | `--fs-body` | Body 600 | `--clr-text` | — |
| `h6` | `--fs-sm` | Display 700 uppercase, 0.07em | `--clr-muted` | eyebrow label |

Headings inside a blockquote drop the hairline. A heading that opens a blockquote has no top margin.
Blockquotes and `.wiki-note` use `--fs-body` at weight 400.

### Principles
- **Uppercase display eyebrows:** section/group/sidebar labels are Cinzel, 700, `text-transform: uppercase`, letter-spacing 0.05–0.1em, color `--clr-muted`.
- **Names take the accent:** entry/talent/card names render in `--clr-ns` (or `--clr-active`); brand-context names in `--clr-brand`.
- Body line-height 1.5; long-form prose 1.6; talent bodies 1.55.
- **Bold prose (`<strong>`, `<b>`):** renders in Crimson Text 700 with `--clr-text-strong` and `letter-spacing: 0.008em` so inline labels stand out quickly against both light and dark surfaces; nested links, headings, tags, and buttons inherit their own color.
- Links inherit color by default; prose links use `--clr-active` with a `--clr-border` underline that darkens to `--clr-active` on hover.

---

## 4. Component Stylings

Interaction states below are as implemented. Focus is global: `:focus-visible { outline: 2px solid var(--clr-brand); outline-offset: 2px }`.

### Buttons
**Shop / CTA (`.shop-btn`)** — primary action
- Background and border `--clr-champ`; text `--clr-bg`; Body 600, `--fs-3xs`. This pair meets AA (≥4.5:1) in every theme. Do not use `#fff` (1.9:1 on the dark-theme green) or `--clr-cta` with `--clr-bg` (3.4:1 in light).
- Padding 3px 8px; radius 12px (store-card context)
- Hover (from the parent card): `scale(1.05)` + `--shadow-floating`
- The same rule applies to any solid accent fill: pair it with `--clr-bg` text.

**Outline (`.ref-card-btn`)** — secondary, system-tinted
- Transparent bg; border `0.5px solid var(--clr-ns)`; text `--clr-ns`; Display 700 uppercase `--fs-3xs`, letter-spacing 0.06em
- Padding 6px 14px; radius 3px
- Hover: background `--clr-ns`, text `--clr-bg`

**Ghost (`.toggle-all-btn`)** — tertiary
- Transparent; border `1px solid --clr-border`; text `--clr-muted`; `--fs-xs`
- Hover: text + border → `--clr-brand`

**Icon round (`.carousel-btn`, `.a11y-trigger`, `.search-icon-btn`)**
- 32×32, circular (carousel/a11y) or square; transparent or `--clr-bg`
- Hover: fill `--clr-brand`, text `--clr-bg` (carousel) / tinted `color-mix(--clr-brand 6-8%)` (a11y, search)
- `.search-icon-btn:active`: `scale(0.85)`

### Cards (shared idiom)
Base: background `--clr-bg`, border `0.5px solid --clr-border`, radius `--radius` (4px), accent stripe = top or left border in `--clr-ns`.

- **Ref card** (`.ref-card`): top border `3px`; system-tinted title + outline button.
- **Entry card** (`.entry-card`): left border `3px solid --clr-ns`, radius 6px; hover bg `color-mix(--clr-ns 4%, --clr-surface)`.
- **Resource card** (`.resource-card`): flat, radius 4px; hover bg `--clr-surface`, border `--clr-active`, `translateY(-1px)`.
- **Store card** (`.store-card`): radius 4px, cover aspect 17/22; hover `translateY(-4px)` + `box-shadow: 0 12px 24px -8px rgba(0,0,0,.2)`, border `--clr-brand`.
- **Store card fallback cover** (`.store-card-cover-placeholder`, `BookCard.astro`): a book without cover art gets a typographic parchment cover at the same 17/22 aspect. `--clr-surface` fill, `1px --clr-border` outline plus an inset second hairline; title in Cinzel 700 (`.store-cover-title`), a short rule, then the publisher in muted italic. Never a blank gray box.
- **Talent entry / base-ability block**: border `1px solid --clr-border` + left `3px solid --clr-active`; raises `z-index:10` on hover/focus-within (for tag tooltips).

### Entry Card — canonical named-entry primitive (`EntryCard.astro`)

**This is the universal rendering primitive for every named game entry** (talent, feat, class trait, drawback, boon, tradition, and any future type). Never inline this layout — use the shared component (SPEC V70, V71).

**DOM shape:**
```
.entry-card-block                        ← wrapper; border-left 3px solid var(--clr-active); bg var(--clr-bg)
  .talent-header
    .talent-header-top
      .talent-name [or <a>]              ← Cinzel 700 --fs-md, color var(--clr-active)
      .talent-source                     ← Cinzel italic --fs-3xs, color var(--clr-muted)
    .talent-header-bottom
      <TagBadge> …                       ← zero or more; uses tag-bucket colors
  .entry-card-meta (optional)            ← compact key-value row, --fs-xs --clr-muted, rendered between header and body
  .entry-description
    <Content />                          ← rendered markdown body
```

**Visual rules:**
- Name color: `var(--clr-active)` — automatically recolors per system.
- Source label: Cinzel italic `--fs-3xs`, `--clr-muted`, right-aligned in header-top row.
- Left accent stripe: `3px solid var(--clr-active)`, same as class-trait (inherited from entry card idiom §4 Cards).
- Metadata row (e.g. "Drawback Value: 1", "Boon Cost: 1 slot"): `--fs-xs`, `--clr-muted`, no additional border. Omit row entirely if empty.
- Body: Crimson Text `--fs-md`, `line-height: 1.55` (matches `.entry-description` prose block).
- When `href` is provided, name renders as `<a>` — inherits `--clr-active`, underline on hover.
- Hover (when used as a clickable block): `background: color-mix(in srgb, var(--clr-active) 4%, var(--clr-surface))`.

**Usage guide:**
- Talents and feats on sphere index pages → use `EntryCard`.
- Base ability blocks → use `EntryCard` (name links to talent detail page).
- Class traits in `ClassFeatureBlock.astro` → use `EntryCard`.
- Drawbacks, boons, traditions on casting-traditions page → use `EntryCard` with type-specific metadata row (`drawbackValue`, `boonCost`, `traditionKind`).
- Any future entry type rendered inline on a listing page → `EntryCard`.

**Do NOT:**
- Hardcode a type-specific name color; always `var(--clr-active)`.
- Add a separate CSS class for "drawback card" or "boon card" — type is expressed through `metadata`, not visual divergence.
- Render `*Source: Book*` in the body; pass `sourceBookTitle` as a prop.

### Inputs
**Search bar (`.search-bar`)**
- Background `--clr-surface`; border `0.5px solid rgba(0,0,0,.4)`; radius 4px; height 32px; padding 6px 12px
- `:focus-within`: `outline: 2px solid var(--clr-brand); outline-offset: 1px`
- Inner `input`: borderless, Body `--fs-sm`, color `--clr-muted`

### Navigation
**Tab nav (`.tab`)**: Body 600 `--fs-sm`; folder-tab radius `4px 4px 0 0`; border `0.5px --clr-border` no bottom; bg `--clr-bg`, text `--clr-ns`. Hover (inactive): `rgba(0,0,0,.04)`. Active: bg `--clr-surface`, lifts onto content area.
**Sidebar**: `--clr-surface` panel; headings Cinzel uppercase `--fs-3xs` (brand or `--clr-ns`); links `--fs-sm`.
**Header nav (`.header-nav a`)**: Body 600 `--fs-md`, color `--clr-brand`.
**Breadcrumb**: `--fs-xs` muted; links `--clr-brand`, underline on hover; separator opacity 0.4.
**Quick links / gs-card**: `›` chevron prefix that shifts `translateX` on hover; bg `color-mix(--clr-ns 8%)`.

### Tags & Tooltips
**Tag badge (`.talent-tag`)**: Display 600 `--fs-3xs`; bg `color-mix(--tag-clr 12%)`, text `--tag-clr`, border `color-mix(--tag-clr 40%)`; radius 3px. `--tag-clr` set per bucket (§2).
**Tooltips (`InfoTooltip.astro` + `#global-tag-tooltip`)**: Sole site tooltip idioms — `InfoTooltip.astro` for inline `(i)` icons (supports `focusable` + `align`) and `#global-tag-tooltip` (Popover API top layer in `Base.astro` / `src/lib/globalTooltipClient.ts`) for both `TagBadge` (`.tag-wrapper[data-tt-name]`) and plain-text `[data-tooltip]` triggers. Both share the same panel styling (`--clr-surface`, `1px solid var(--clr-border)`, `10px` radius, `padding: 8px 12px`, `--fs-2xs`, `line-height: 1.4`, `var(--shadow-floating)`, spring `cubic-bezier(0.175, 0.885, 0.32, 1.275)` scale+lift transition, and 7px/6px double-triangle caret); `InfoTooltip` caps at `240px` (narrowing to `min(196px, calc(100vw - 32px))` at viewports `<= 480px`) anchored above its icon (`start`, `center`, or `end` aligned), while `#global-tag-tooltip` caps at `min(260px, calc(100vw - 24px))` in the top layer and flips below the trigger near the top edge. Both are hoverable (`pointer-events: auto`), keyboard-focusable, and `Escape`-dismissible. Never use `content: attr(data-tooltip)`, per-component `.tooltip-content` bubbles, or raw `title=` info icons.

### Badges & Icons
**Sphere icon (`.si`)**: 32px, `drop-shadow(0 1.5px 2px rgba(0,0,0,.4)) drop-shadow(0 0 2px rgba(255,255,255,.3))`. Might/Guile get extra `saturate/contrast/brightness`.
**Sphere badge grid (`.sphere-badge`)**: square-ish (`aspect 1/1.1`), 90px icon in `--clr-ns`; hover `inset 0 0 0 2px var(--clr-ns)` ring + `scale(1.02)`.
**UI & editorial icons (V96)**: Do not hand-author new custom `<svg>` shapes, `data:image/svg+xml` URIs, or standalone `.svg` files. Source new icons verbatim from an established licensed pack (prefer Game-icons.net, CC BY 3.0, with artist attribution in `legal.md`), register them as `<symbol>` entries in `CoreSvgSprite.astro`, and reference them via `<svg><use href="#..."/></svg>`.
**Note callouts (`rehypeNoteCallouts.ts` + `.note-callout`)**: Paragraphs (or blockquotes) beginning with `Author's Note:` or `Wiki Note:` render as semantic `<aside class="note-callout">` blocks using Direction A (Ruled Marginalia):
- **Author's Note (`.note-callout--author`)**: Solid `3px solid var(--clr-active)` left rule, `color-mix(in srgb, var(--clr-active) 8%, transparent)` wash, Cinzel `--fs-xs` uppercase header in `--clr-active` with Game-icons `lorc/feather` (`#ui-feather`).
- **Wiki Note (`.note-callout--wiki`)**: Neutral `1px dashed var(--clr-control-border)` frame on `color-mix(in srgb, var(--clr-bg) 45%, var(--clr-surface))`, Cinzel `--fs-xs` uppercase header in `--clr-text-strong` with Game-icons `lorc/bookmarklet` (`#ui-bookmarklet`). No right-aligned side-labels or pills.

---

## 5. Layout Principles

### Spacing Scale (base 4px)
| Token | Value | Usage |
|-------|-------|-------|
| `--sp-1` | 4px | Tight gaps, icon margins |
| `--sp-2` | 8px | Related-element spacing, sidebar padding |
| `--sp-3` | 12px | Component internal padding |
| `--sp-4` | 16px | Standard gap, content vertical padding |
| `--sp-5` | 20px | Content horizontal padding |
| `--sp-6` | 24px | Page gutter, header padding, section breaks |
| `--sp-7` | 32px | Section-group rhythm (`.section-group`) |
| `--sp-8` | 48px | Major section break (`.classes-and-links`) |

### Containers & Shell
| Token | Value | Role |
|-------|-------|------|
| `--max-w` | 1440px | Page max width (header, layout) |
| `--sidebar-w` | 210px | Left sidebar |
| `--rail-w` | 180px | Right rail / inner rail |

Shell: `.site-header` (3.5rem / 56px tall) → `.layout` (flex: sidebar + main) → `.content-area` (raised `--clr-surface` panel, tab-joined corner radius `0 4px 4px 4px`). Inner pages add a sticky right rail (TOC) collapsing at 1024px.

### Border Radius
| Token | Value | Usage |
|-------|-------|-------|
| `--radius-sm` | 3px | Tags, small CTAs, inline code |
| `--radius-md` / `--radius` | 4px | Default — cards, panels, inputs, buttons |
| `--radius-lg` | 6px | Entry cards, class-list panels |
| `--radius-xl` | 10px | Tooltips, modals |
| `--radius-pill` | 999px | Pill buttons and counters |

Treat `--radius` (`var(--radius-md)`, 4px) as default; reach for the other scale tokens when matching the patterns above.

### Z-Index Scale
| Token | Value | Usage |
|-------|-------|-------|
| `--z-base` | 0 | Default stacking plane |
| `--z-raised` | 10 | Hover-elevated cards, closed dropdown controls |
| `--z-sticky` | 20 | Sticky mobile outline, jump rails (`calc(var(--z-sticky) + 5)`) |
| `--z-dropdown` | 40 | Open dropdown controls |
| `--z-header` | 50 | Sticky site header, inline tooltips |
| `--z-modal` | 100 | Open mobile sidebar, modal overlays |
| `--z-floating` | 200 | Floating scroll-to-top button |
| `--z-skip` | 9999 | Skip navigation link |
| `--z-tooltip` | 10000 | Fallback `#global-tag-tooltip` when Popover API is unavailable |

---

## 6. Depth & Elevation

Shadow only on hover/floating; rest state is border + accent-stripe defined. Tokenized levels:

| Token | Value | Usage |
|-------|-------|-------|
| (none) | none | Cards at rest (depth via border + accent stripe, not shadow) |
| `--shadow-raised` | `0 3px 12px rgba(0,0,0,.10)` | Card hover (intro card) |
| `--shadow-floating` | `0 4px 12px rgba(0,0,0,.15)` | Dropdowns, popovers (search results) |
| `--shadow-lifted` | `0 12px 24px -8px rgba(0,0,0,.20)` | Store card hover |

> Carousel button (`0 2px 8px rgba(0,0,0,.15)`) and tinted/icon shadows remain literal — distinct one-offs, not part of the scale.

**Surface hierarchy:**
1. **Base** — page background `--clr-bg` (parchment)
2. **Raised** — content area, sidebar, dropdowns `--clr-surface` (no shadow; border-defined)
3. **Card** — `--clr-bg` panels with `--clr-border` + accent stripe; shadow only on hover
4. **Floating** — dropdowns/tooltips `--clr-surface` + floating shadow

Rest-state depth is communicated by **hairline borders and accent stripes**, not shadows — consistent with the flat parchment aesthetic. Shadows are a hover/floating affordance only.

---

## 7. Do's and Don'ts

### DO: drive per-system color through the accent vars
```css
/* Good — recolors automatically per [data-system] / .ns class */
.entry-card-name { color: var(--clr-ns); }
.talent-name { color: var(--clr-active); }
```
### DON'T: hardcode a system hex
```css
/* Bad — breaks the per-system swap */
.entry-card-name { color: #174b93; }
```

### DO: use the surface + border + accent-stripe card idiom
```css
/* Good — matches every card in the system */
.my-card { background: var(--clr-bg); border: .5px solid var(--clr-border);
           border-left: 3px solid var(--clr-ns); border-radius: var(--radius); }
```
### DON'T: invent solid-fill or heavy-shadow resting cards
```css
/* Bad — wrong altitude for this flat parchment theme */
.my-card { background:#fff; box-shadow:0 8px 24px rgba(0,0,0,.3); }
```

### DO: use the spacing scale
```css
.panel { padding: var(--sp-3) var(--sp-4); margin-bottom: var(--sp-6); }
```
### DON'T: use off-scale spacing
```css
.panel { padding: 19px; margin-bottom: 37px; }
```

### DO: set display eyebrows in Cinzel uppercase muted
```css
.eyebrow { font-family: var(--font-display); font-weight:700;
           text-transform:uppercase; letter-spacing:.07em;
           font-size: var(--fs-3xs); color: var(--clr-muted); }
```
### DON'T: introduce a sans-serif or a font size outside the `--fs-*` scale.

### DO: include hover + focus on every interactive element (focus ring is global `--clr-brand`).
### DON'T: ship a button/card/link without a hover state.

---

## 8. Responsive Behavior

Mobile-first content site. Fluid type via `clamp()` on `--fs-body`/`--fs-md` means most text scales without breakpoints.

### Breakpoints
| Width | Effect |
|-------|--------|
| ≤ 1024px | Left sidebar hidden (hamburger drawer); inner rail narrows to 140px; multi-col grids → 2-col; three-column inner layout → single; quick-links un-stick |
| ≤ 900px | Sphere grid → 3 columns |
| ≤ 768px | **Mobile**: layout stacks (`flex-direction: column`); inner rail hidden; header nav + center search hidden; tabs shrink (`--fs-2xs`); ref-grid → 1-col; store body stacks; entry-grid → 1-col |
| ≤ 600px | Sphere grid → 2 columns |

### Touch & Motion
- Carousel arrow buttons hidden < 768px (swipe-scroll instead; `scroll-snap-type: x mandatory`).
- `@media (hover: hover) and (pointer: fine)` gates `.class-item` hover affordances — no sticky hover on touch.
- `@media (prefers-reduced-motion: reduce)` zeroes all animation/transition/scroll-behavior.

### Patterns
- Sidebar mobile drawer: `position: fixed; inset:0; overflow-y:auto` over `--clr-bg`.
- Tables: prose tables are full-width, border-collapse, Cinzel uppercase `th` on `--clr-bg`.
- Min interactive size: target 44×44 for new touch controls (existing icon buttons are 32px — bump for new work).

---

## 9. Agent Prompt Guide

### Quick Reference
- **Page background:** `--clr-bg` #e3ddd6 (parchment) · **Raised:** `--clr-surface` #ede8df · **Border:** `--clr-border` #c0b9b0
- **Text:** `--clr-text` #1c1c1c · **Muted:** `--clr-muted` #6b5f58
- **Brand:** `--clr-brand` #990000 · **CTA:** `--clr-cta` #2c8738
- **Per-system accent:** use `--clr-active` (page dominant) and `--clr-ns` (inline) — never a raw system hex
- **Heading font:** Cinzel 700 · **Body font:** Crimson Text 400 (both serif; no sans, no mono)
- **Standard spacing:** `--sp-4` (16px) / `--sp-6` (24px) · **Radius:** `--radius` (4px)
- **Card idiom:** `--clr-bg` + `.5px --clr-border` + 3px accent stripe in `--clr-ns`; shadow only on hover
- **Focus:** global `2px solid --clr-brand`

### How to Use This Document
1. Read DESIGN.md before writing any UI; CSS lives in `src/styles/global.css`.
2. Reference tokens by their real names (`var(--clr-ns)`, `var(--sp-4)`) — do not hardcode hex/px.
3. For anything system-colored, wire it to `--clr-active`/`--clr-ns` so the per-system swap (§2) works.
4. Match the existing card/eyebrow/tag idioms (§4) before inventing a new pattern.
5. New pattern needed? Build it to these conventions and flag for a DESIGN.md update (Section 4).

### Example Component Prompt
"Add a feat card on `--clr-bg` with a `0.5px solid var(--clr-border)` outline and a
`3px solid var(--clr-ns)` left stripe, `var(--radius)` corners, `var(--sp-3) var(--sp-4)` padding.
Title in Cinzel 700 `--fs-sm` colored `var(--clr-ns)`; source label in Cinzel italic `--fs-3xs`
`var(--clr-muted)` on the same row. Body in Crimson Text `--fs-md`, line-height 1.55. On hover,
bg `color-mix(in srgb, var(--clr-ns) 4%, var(--clr-surface))`, no transform."

### Iteration Guide
- Change one component at a time; name the token and the state (default/hover/focus/active).
- Verify per-system look by testing under each `[data-system]` (power/might/guile/champions) + brand default.
- Keep resting depth flat (border + stripe); reserve shadow for hover/floating only.
