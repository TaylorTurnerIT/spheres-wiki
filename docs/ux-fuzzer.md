# UX & Micro-Interaction Browser Fuzzer

`scripts/fuzz-ux.mjs` scans representative built routes in headless Chromium for missing micro-interactions and mobile UX regressions (Issue `#110`).

## Usage

Start a preview server against a built `dist/` directory, then run the fuzzer:

```bash
bun run preview -- --host 127.0.0.1
bun run test:ux-fuzz
```

Default mode is baseline/report mode: it writes `test-results/ux-fuzz-report.json`, prints a summary table, and exits `0` even when findings are present. Pass `--strict` to exit `1` when any finding is reported:

```bash
bun run test:ux-fuzz -- --strict
```

## Environment Variables

- `UX_FUZZ_BASE_URL`: Base URL of the running site (default: `http://127.0.0.1:4321/spheres-wiki`).
- `CHROME_PATH`: Explicit path to the Chromium/Chrome executable (required when `CI` is set).
- `PUPPETEER_EXECUTABLE_PATH`: Fallback executable override when `CHROME_PATH` is unset.
- `UX_FUZZ_REPORT_PATH`: Output JSON report path (default: `test-results/ux-fuzz-report.json`).

## Sampled Routes

- `/`
- `/power/`
- `/power/alteration/`
- `/power/casting-traditions/`
- `/feats/`
- `/tags/`
- `/power/classes/shifter/`
- `/search/`
- `/store/`
- `/preferences/`
- `/pages/`

## Checks

### Desktop (`1280x900`)

- **Interactive micro-interactions**: Walks visible controls (`button`, `a.btn`, `a.pub-btn`, `a.tab`, `a.entry-card`, `[role="button"]`, `[role="tab"]`, `summary`, `label.sphere-seg-option`) and forces `:hover`, `:active`, and `:focus-visible` via CDP `CSS.forcePseudoState`. Temporarily zeroes transition durations during pseudo-state snapshots so transitioned properties report final values, and diffs target + direct children + `::before`/`::after` pseudo-elements.
- **Transition policy**: Flags active `transition: all` rules and interactive controls missing a non-zero CSS transition.
- **Cursor**: Flags interactive controls without `cursor: pointer`.
- **Reduced motion**: Emulates `prefers-reduced-motion: reduce` and flags transitions or animations with duration `> 1ms`.

### Mobile (`390x844` and `360x800`)

- **Touch targets**: Flags visible interactive controls smaller than `44x44px`.
- **Horizontal overflow**: Asserts `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.
- **iOS auto-zoom guard**: Flags `<input>`, `<select>`, and `<textarea>` controls with computed `font-size < 16px`.
- **Clipping & overlap**: Flags visible controls clipped off-screen horizontally or overlapped by sticky header chrome (`.site-header-wrap`).

## Documented Exemptions

- **Inline prose links**: `<a>` elements inside `.entry-description`, `.talent-body`, `.tag-tooltip-desc`, `.tag-row-desc`, `.article-content`, `<p>`, or `<li>` (without action classes such as `.btn`, `.pub-btn`, `.tab`, `.entry-card`, or `.nav-link`) are exempt from the `44x44px` touch-target minimum.
- **Tag badges**: `.talent-tag` badges are exempt from the `44x44px` touch-target minimum.
- **Non-zoom input types**: `<input>` types `checkbox`, `radio`, `hidden`, `range`, `color`, `file`, `submit`, `button`, `reset`, and `image` are exempt from the `16px` iOS font-size check.
- **Sticky-header children**: Controls inside `.site-header-wrap` are exempt from the sticky-header overlap check against `.site-header-wrap`.
