# Color-Science and Palette Optimization Tooling

This repository includes reusable, zero-dependency color-science libraries and a CLI for auditing live tokens, evaluating accent candidates, computing OKLCH Pareto frontiers, and synthesizing full multi-theme palettes. All theme tokens and tag-tier `color-mix()` rules are parsed directly from `src/styles/global.css`.

## Modules

- `src/lib/colorMath.ts`: Pure browser- and CLI-safe TypeScript color-science primitives (sRGB/linear transfer, CSS `color-mix(in srgb, ...)`, WCAG 2.1 contrast, Björn Ottosson OKLab/OKLCH, CIE L\*a\*b\* + CIEDE2000, APCA 0.0.98G-4g, Machado 2009 severity-1.0 CVD simulation, circular hue distance).
- `src/lib/colorPareto.ts`: CSS palette parser, 6-angle candidate evaluator, exact sorted-sum Pareto frontier solver, max-min knee and ideal-distance rankers, dominator checks, and configurable OKLCH grid sweeps.
- `src/lib/themeSynth.ts`: Neutral scale synthesis, whole-theme joint multi-accent optimizer (with optional `roleHueOverrides`), full-theme harmony scorecard, CSS emitter, self-contained HTML comparison renderer, and parameter-driven starter theme recipes (`BUILT_IN_THEME_RECIPES`).
- `scripts/palette-tool.mjs`: Executable CLI exposed through `bun run palette` (`bun scripts/palette-tool.mjs`), importing the shared `src/lib/` engine.

## Six Color-Theory Evaluation Angles

Every candidate accent is evaluated across six independent perceptual and accessibility angles:

1. **OKLCH Perceptual Coordinates (`L`, `C`, `H`)**: Uses Björn Ottosson's exact linear-sRGB to LMS to OKLab/OKLCH matrices. Out-of-gamut grid points (any linear channel outside `[-1e-4, 1.0001]`) are rejected.
2. **WCAG 2.1 Contrast Gates**: Checks accent text against `--clr-bg` and `--clr-surface`, plus all three derived tag pills (`basic`, `base`, `adv`, each rendered at 12% self-tint over `--clr-bg` and `--clr-surface`). Every gate must meet or exceed `minContrast` (`4.5:1` for AA, `7.0:1` for AAA).
3. **APCA 0.0.98G-4g Lightness Contrast (`|Lc|`)**: Computes polarity-aware lightness contrast with black soft-clamp (`Y < 0.022`) over `--clr-bg` and `--clr-surface`. Reference checks: white-on-black `≈ -107.88`, `#888`-on-white `≈ 63.06`.
4. **CIEDE2000 Perceptual Separation (`ΔE₀₀`)**: Measures perceptual distance (Sharma et al. reference `2.0425`) against `--clr-brand`, `--clr-surface`, every sibling system accent, the derived `adv` tier against siblings (preventing dark-theme `#cfe8d8` blends from drifting into `--clr-champ`), and internal tier spacing (`base`/`basic`/`adv`).
5. **Machado 2009 Color-Vision Deficiency (`CVD ΔE₀₀`)**: Applies severity-1.0 protanopia, deuteranopia, and tritanopia matrices in linear RGB, then measures worst-case CIEDE2000 separation against `--clr-brand` and sibling accents (`worstCvdDe`).
6. **Sibling Parity & Hue Geometry**: Computes OKLCH lightness/chroma parity distance `100 * hypot(L - sibL, C - sibC)` from the sibling mean, circular hue drift `ident` from the current token's anchor hue, circular distance `harm` from an optional complement target `(oklch(complement).H + 180) % 360`, and circular hue gaps to `--clr-brand` and siblings.

## Pareto Frontier & Whole-Theme Synthesis Math

### Single-Token Pareto Optimization (`sweep`)

`computeParetoFrontier()` computes the exact non-dominated frontier across seven "higher is better" objectives (`brandSep`, `champSep`/`siblingSep`, `cvd`, `apca`, `-parity`, `-ident`, and `-harm` when a complement is specified). Candidates are sorted descending by normalized objective sum so no later candidate can dominate an earlier one, enabling exact pruning over 16k+ OKLCH points in milliseconds.

`rankFrontierKnees()` ranks frontier points with two complementary methods:
- **Max-min normalized score** (`minNorm`, primary knee method): maximizes the weakest normalized objective so balanced candidates rise to the top.
- **Euclidean ideal distance** (`idealDist`): minimizes distance to the normalized ideal `(1, ..., 1)`.

### Whole-Theme Harmony Synthesis (`synthesize` / `presets`)

1. **Neutral Scale (`synthesizeNeutrals`)**: Given `{ polarity, surfaceHue, surfaceChroma, bgLightness }`, derives `--clr-bg` and `--clr-surface` with clean OKLCH elevation separation, solves `--clr-text` to `>= 10:1` WCAG and `>= 85` APCA `|Lc|` on both surfaces, solves `--clr-muted` to `>= max(5.2, minContrast + 0.2)` with a clear lightness step-down, and derives `--clr-border` for subtle surface legibility.
2. **Joint Accent Optimization (`synthesizeTheme`)**: Samples WCAG-passing candidates for all six accents (`brand`, `power`, `might`, `guile`, `champ`, `tag-rules`) inside a glare-safe isometric OKLCH `(L, C)` band respecting `DESIGN.md` §2 hue families. Four rounds of deterministic coordinate ascent jointly optimize pairwise `ΔE₀₀` (including `adv` tier cross-checks), Machado CVD worst-case `ΔE₀₀`, APCA contrast, surface separation, and tight `(L, C)` parity across the four game systems.
3. **Scorecard & Preview (`auditThemePalette`, `formatThemeCss`, `renderThemePreviewHtml`)**: Audits all WCAG checks, pairwise `ΔE₀₀`, worst CVD pair per deficiency, and system `(L, C)` spread; emits ready-to-paste `:root[data-theme="..."]` CSS; and renders a self-contained HTML comparison sheet with zero external assets.

## CLI Usage Examples

```bash
# Audit all live accent tokens in dark-night (or omit --theme for all built-in themes)
bun run palette audit --theme dark-night

# Evaluate candidate hexes side-by-side against dark-night --clr-power (complement: might)
bun run palette eval --theme dark-night --token power --complement might \
  #6dcbf2 #62c9e8 #7bc6ff #67d9f5 #0fc9de #19dae3 #7fb0f0

# Run an OKLCH Pareto frontier sweep with extra candidates checked for dominance
bun run palette sweep --theme dark-night --token power --complement might \
  --hue 200..260 --chroma 0.08..0.153 --lightness 0.5..0.84 \
  --step-l 0.02 --step-c 0.01 --step-h 5 --extra #6dcbf2,#62c9e8

# Synthesize a custom theme and emit CSS
bun run palette synthesize --id dark-slate --name "Slate Study" --polarity dark \
  --surface-hue 230 --surface-chroma 0.018 --brand-hue 86 --css

# Synthesize all built-in starter theme recipes and write a local HTML preview
bun run palette presets --html /tmp/spheres-theme-presets.html
```

## Preserved Reference: `dark-night` `--clr-power` Finalists (2026-12-10)

Evaluated against live `src/styles/global.css` `dark-night` tokens (`--clr-bg: #131a2b`, `--clr-surface: #1e2942`, `--clr-brand: #8fb0ff`, complement `--clr-might: #f0934e` -> target hue `235.1°`, sibling OKLCH mean `L=0.762`, `C=0.141`). All seven candidates pass every WCAG 2.1 AA gate (`>= 4.5:1`).

| Label | Hex | OKLCH (`L`, `C`, `H°`) | WCAG Bg / Surf | Worst Pill | APCA Surf | ΔE₀₀ Brand | ΔE₀₀ Adv/Champ | Worst CVD ΔE₀₀ | Parity | Ident° | Harm° |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Knee** | `#6dcbf2` | `0.799, 0.105, 227.3` | `9.48 / 7.91` | `6.10` | `64.7` | `15.7` | `33.6` | `4.8` | `5.16` | `28.1` | `7.7` |
| **A** | `#7bc6ff` | `0.800, 0.110, 242.7` | `9.39 / 7.83` | `6.04` | `64.2` | `10.2` | `38.6` | `3.5` | `4.83` | `12.8` | `7.6` |
| **B** | `#67d9f5` | `0.829, 0.110, 216.3` | `10.59 / 8.84` | `6.69` | `71.0` | `21.2` | `30.2` | `7.8` | `7.41` | `39.1` | `18.8` |
| **C** | `#0fc9de` | `0.765, 0.130, 208.2` | `8.62 / 7.19` | `5.70` | `60.2` | `24.5` | `27.6` | `5.1` | `1.14` | `47.2` | `26.9` |
| **D** | `#19dae3` | `0.809, 0.135, 200.2` | `10.06 / 8.39` | `6.48` | `68.5` | `28.1` | `24.7` | `7.2` | `4.70` | `55.2` | `34.8` |
| **Glacier** | `#62c9e8` | `0.786, 0.105, 220.3` | `9.12 / 7.61` | `5.91` | `62.7` | `18.3` | `31.0` | `5.1` | `4.35` | `35.1` | `14.8` |
| **Current** | `#7fb0f0` | `0.748, 0.107, 255.4` | `7.74 / 6.46` | `5.14` | `54.3` | `4.0` | `40.1` | `1.0` | `3.72` | `0.0` | `20.4` |

## Synthesized Starter Theme Recipes (`bun run palette presets`)

Each recipe in `BUILT_IN_THEME_RECIPES` is solved mathematically by `synthesizeTheme()` from mood parameters (no hardcoded accent hex tables).

| ID | Name | Polarity | Bg / Surface | Brand | Power / Might / Guile / Champ | Rules | WCAG | Min WCAG | Min APCA | Min ΔE₀₀ | Min CVD | System `ΔL / ΔC` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `light-vellum` | Ivory Vellum | light | `#e5dfd6` / `#f1ebe1` | `#7d0419` | `#0c559e` / `#844007` / `#643d7f` / `#04613b` | `#6e0d42` | `8/8` | `4.74` | `67.0` | `16.4` | `6.1` | `0.016 / 0.036` |
| `light-sage` | Botanical Folio | light | `#d7dfd7` / `#e2ebe2` | `#07494c` | `#0c559e` / `#903208` / `#6d377d` / `#106221` | `#67212d` | `8/8` | `4.62` | `65.3` | `19.5` | `6.8` | `0.016 / 0.012` |
| `light-slate` | Glacier Ledger | light | `#dbe4ed` / `#e6f0fa` | `#1a2c95` | `#085b87` / `#844007` / `#763c74` / `#00672d` | `#730927` | `8/8` | `4.62` | `67.2` | `17.6` | `5.4` | `0.002 / 0.023` |
| `light-linen` | Warm Linen | light | `#ede1d4` / `#faecdf` | `#6b2005` | `#08598f` / `#7a4800` / `#6f3f7d` / `#046737` | `#742e3f` | `8/8` | `4.58` | `67.1` | `16.2` | `4.7` | `0.002 / 0.012` |
| `light-lavender` | Arcane Folio | light | `#e5e2ed` / `#f1edfa` | `#671353` | `#0a5292` / `#774200` / `#53407d` / `#04613b` | `#9a1b39` | `8/8` | `4.96` | `69.5` | `15.5` | `4.1` | `0.014 / 0.024` |
| `light-moss` | Herbarium | light | `#e3e5d4` / `#eff1df` | `#056641` | `#00558a` / `#803a05` / `#6a3a78` / `#425607` | `#73092c` | `8/8` | `4.64` | `67.6` | `16.2` | `3.1` | `0.014 / 0.012` |
| `light-rose` | Wax & Vellum | light | `#efdede` / `#fbeaea` | `#64223f` | `#08598f` / `#844007` / `#6b4080` / `#046737` | `#740c15` | `8/8` | `4.54` | `66.5` | `15.9` | `4.2` | `0.002 / 0.001` |
| `light-high-contrast` | High-Contrast Parchment | light | `#ece9e4` / `#f6f3ed` | `#100475` | `#053c59` / `#5f2108` / `#4f1d4a` / `#1a4216` | `#38010e` | `8/8` | `7.04` | `83.3` | `16.0` | `5.0` | `0.015 / 0.025` |
| `light-aon` | Classic Reference | light | `#e7e8e9` / `#f2f3f5` | `#7d0515` | `#08598f` / `#7b4704` / `#6b4080` / `#046737` | `#6e0d42` | `8/8` | `4.79` | `70.0` | `16.5` | `4.2` | `0.002 / 0.012` |
| `dark-obsidian` | Obsidian & Brass | dark | `#13181d` / `#1e2328` | `#e3b835` | `#35c8e4` / `#f79068` / `#b0a7ff` / `#76ca8a` | `#f89fbd` | `8/8` | `5.59` | `54.7` | `23.6` | `5.2` | `0.015 / 0.013` |
| `dark-forest` | Verdant Library | dark | `#0d1b14` / `#17261f` | `#deac27` | `#35c8e4` / `#fc956d` / `#b0a7ff` / `#76ca8a` | `#f89fbd` | `8/8` | `5.86` | `57.2` | `23.3` | `5.2` | `0.001 / 0.013` |
| `dark-plum` | Arcane Twilight | dark | `#191526` / `#242133` | `#15d9d1` | `#6dbbfe` / `#eca15c` / `#c5a0f4` / `#8cc778` | `#fe849a` | `8/8` | `5.44` | `53.8` | `23.6` | `2.5` | `0.001 / 0.001` |
| `dark-high-contrast` | High-Contrast Ink | dark | `#060b10` / `#0f151b` | `#f7d856` | `#51c9e8` / `#f99d70` / `#b4acfc` / `#79cd96` | `#fcb2ca` | `8/8` | `7.21` | `61.1` | `22.8` | `3.8` | `0.001 / 0.013` |
| `dark-aon` | Archives of Nethys | dark | `#131517` / `#1e2022` | `#fa8180` | `#3bc7e9` / `#eca15c` / `#b0a7ff` / `#6fcb90` | `#f991d3` | `8/8` | `5.45` | `51.9` | `20.1` | `4.1` | `0.002 / 0.001` |
| `dark-orc` | Orchives | dark | `#070f06` / `#111910` | `#bdc84a` | `#49c4f0` / `#f39c69` / `#b0a7ff` / `#58cda2` | `#f89fbd` | `8/8` | `6.80` | `59.2` | `24.1` | `2.6` | `0.001 / 0.001` |
