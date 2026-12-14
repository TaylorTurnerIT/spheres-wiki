<div align="center">

<a href="https://taylorturnerit.github.io/spheres-wiki/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/hero-light.svg">
    <img alt="Spheres Wiki — a fast, searchable reference for the Spheres tabletop RPG system" src="docs/assets/readme/hero-light.svg" width="100%">
  </picture>
</a>

<br>

[![Live site](https://img.shields.io/badge/live_site-open_the_wiki-990000?style=for-the-badge&logo=github&logoColor=white)](https://taylorturnerit.github.io/spheres-wiki/)
[![Build and Deploy](https://img.shields.io/github/actions/workflow/status/TaylorTurnerIT/spheres-wiki/deploy.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=build%20%26%20deploy)](https://github.com/TaylorTurnerIT/spheres-wiki/actions/workflows/deploy.yml)
[![Status: beta](https://img.shields.io/badge/status-beta-9e8755?style=for-the-badge)](https://github.com/TaylorTurnerIT/spheres-wiki/issues)

[![Astro 7](https://img.shields.io/badge/Astro-7.x-174B93?style=flat-square&logo=astro&logoColor=white&labelColor=1c1c1c)](https://astro.build/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-174B93?style=flat-square&logo=typescript&logoColor=white&labelColor=1c1c1c)](https://www.typescriptlang.org/)
[![Bun ≥ 1.1](https://img.shields.io/badge/Bun-%E2%89%A5%201.1-8f2d00?style=flat-square&logo=bun&logoColor=white&labelColor=1c1c1c)](https://bun.sh/)
[![Pagefind](https://img.shields.io/badge/search-Pagefind-5A2D96?style=flat-square&labelColor=1c1c1c)](https://pagefind.app/)
[![Biome](https://img.shields.io/badge/lint-Biome-5A2D96?style=flat-square&logo=biome&logoColor=white&labelColor=1c1c1c)](https://biomejs.dev/)
[![Fallow](https://img.shields.io/badge/audit-Fallow-165A1C?style=flat-square&labelColor=1c1c1c)](./FALLOW_GUIDE.md)
[![Vitest](https://img.shields.io/badge/tests-Vitest-165A1C?style=flat-square&logo=vitest&logoColor=white&labelColor=1c1c1c)](https://vitest.dev/)
[![No analytics](https://img.shields.io/badge/analytics-none-6b5f58?style=flat-square&labelColor=1c1c1c)](https://taylorturnerit.github.io/spheres-wiki/privacy/)
[![Content: OGL 1.0a](https://img.shields.io/badge/content-OGL_1.0a-6b5f58?style=flat-square&labelColor=1c1c1c)](#legal)

**[Open the wiki](https://taylorturnerit.github.io/spheres-wiki/)** &nbsp;·&nbsp;
[Quick start](#quick-start) &nbsp;·&nbsp;
[Add content](#adding-content) &nbsp;·&nbsp;
[SPEC](./SPEC.md) &nbsp;·&nbsp;
[DESIGN](./DESIGN.md) &nbsp;·&nbsp;
[AGENTS](./AGENTS.md) &nbsp;·&nbsp;
[Report an issue](https://github.com/TaylorTurnerIT/spheres-wiki/issues)

</div>

Spheres Wiki is a static reference wiki for the **Spheres** tabletop RPG system by **Drop Dead Studios**. It replaces the legacy Wikidot site with fast pages, instant client-side search, and a content model where nearly all game data is Markdown and YAML.

<p align="center"><img src="docs/assets/readme/divider.svg" width="100%" alt=""></p>

<h2 align="center">The four systems</h2>

<table>
  <tr>
    <td align="center" width="25%" valign="top">
      <a href="https://taylorturnerit.github.io/spheres-wiki/power/"><img src="docs/assets/readme/system-power.svg" width="88" alt="Spheres of Power emblem"></a>
      <h3>Power</h3>
      <sub><b>MAGIC SPHERES</b></sub>
      <p>Build custom spellcasters from magical spheres — flexible talents over spell slots.</p>
    </td>
    <td align="center" width="25%" valign="top">
      <a href="https://taylorturnerit.github.io/spheres-wiki/might/"><img src="docs/assets/readme/system-might.svg" width="88" alt="Spheres of Might emblem"></a>
      <h3>Might</h3>
      <sub><b>COMBAT SPHERES</b></sub>
      <p>Craft fighters, archers, brawlers, and commanders from talents instead of rigid feat trees.</p>
    </td>
    <td align="center" width="25%" valign="top">
      <a href="https://taylorturnerit.github.io/spheres-wiki/guile/"><img src="docs/assets/readme/system-guile.svg" width="88" alt="Spheres of Guile emblem"></a>
      <h3>Guile</h3>
      <sub><b>SKILL SPHERES</b></sub>
      <p>Run organizations, craft masterworks, and infiltrate networks with real mechanical weight.</p>
    </td>
    <td align="center" width="25%" valign="top">
      <a href="https://taylorturnerit.github.io/spheres-wiki/champions/"><img src="docs/assets/readme/system-champions.svg" width="88" alt="Champions of the Spheres emblem"></a>
      <h3>Champions</h3>
      <sub><b>MULTI-SYSTEM</b></sub>
      <p>Blend magic and martial training for characters who fight and cast in equal measure.</p>
    </td>
  </tr>
</table>

<p align="center"><sub>System labels, colors, routes, and guides come from one registry: <a href="./src/config/site.ts"><code>src/config/site.ts</code></a>. Pathfinder 1e base classes exist only to carry sphere archetypes and never appear on system index pages.</sub></p>

<p align="center"><img src="docs/assets/readme/divider.svg" width="100%" alt=""></p>

## Highlights

<table>
  <tr>
    <td width="33%" valign="top">
      <h4>📚 Content-first</h4>
      A folder with <code>_book.yaml</code> and one Markdown entry becomes a book. Entry type, sphere, and system come from the file path. No code changes.
    </td>
    <td width="33%" valign="top">
      <h4>🔎 Instant search</h4>
      Pagefind builds a static index at deploy time. Search runs fully in the browser, with weighted titles and entry metadata.
    </td>
    <td width="33%" valign="top">
      <h4>🔀 Edition switching</h4>
      Power entries pair across the Polished, Ultimate, and Original editions. Edition pills link each entry to its counterpart.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <h4>🛡️ Private by design</h4>
      Self-hosted Cinzel and Crimson Text fonts. No CDN, no analytics, no tracking. Every <code>localStorage</code> key is documented on <a href="https://taylorturnerit.github.io/spheres-wiki/privacy/">/privacy/</a>.
    </td>
    <td width="33%" valign="top">
      <h4>🎨 Themeable tome</h4>
      A parchment-and-ink design with 20+ light and dark presets and a Theme Builder with a contrast scorecard.
    </td>
    <td width="33%" valign="top">
      <h4>✅ Strict by default</h4>
      A clean build requires passing tests, lint, type checks, Fallow, content validators, route, link, and TOC audits, and HTML performance budgets.
    </td>
  </tr>
</table>

## Quick start

> [!IMPORTANT]
> Book covers and class images are stored in **Git LFS**. Run `git lfs pull` before you build. Otherwise `scripts/check-assets.mjs` stops the build when it finds LFS pointer files.

**Requirements:** [Bun](https://bun.sh/) ≥ 1.1.0, Node.js ≥ 22.12.0 (`package.json` engines), and [Git LFS](https://git-lfs.com/).

```bash
git clone https://github.com/TaylorTurnerIT/spheres-wiki.git
cd spheres-wiki
git lfs install && git lfs pull
bun install
bun run dev        # → http://localhost:4321/spheres-wiki/
```

> [!TIP]
> With Nix, `nix develop` (or direnv with `use flake`) gives you Bun, `just`, and Git LFS. It also runs `bun install` the first time.

### Essential commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Start the dev server on port 4321. |
| `bun run build` | Run the full gate: tests → static checks → content checks → site build and audits. Output goes to `dist/`. |
| `bun run preview` | Serve the production build from `dist/`. |
| `bun run test` | Run all Vitest suites, including content audits. |
| `bun run validate` | Validate content only. |
| `bun run lint` | Run Biome (`biome check .`). |
| `bunx astro check` | Type-check. The result must be 0 errors, 0 warnings, and 0 hints. |
| `bun run fallow-audit` | Run the build-blocking Fallow audit for dead code, complexity, and duplication. |
| `just` | Run `test → validate → build → preview`. Also: `just test`, `just validate`, `just build`, `just preview`. |

<details>
<summary><b>More scripts</b></summary>

<br>

| Command | What it does |
| --- | --- |
| `bun run check:static` | Biome, idiom guard (`scripts/check-idioms.mjs`), Fallow audit, and `astro check`. |
| `bun run check:content` | `validate`, cross-sphere, identity-collision, and base-ability checks, in parallel. |
| `bun run build:site` | Asset integrity → `astro build` → Pagefind, route, link, TOC, and performance checks, in parallel. |
| `bun run test:code` / `test:content` | Run the code suites or the content-audit suites separately (the CI split). |
| `bun run test:browser` | View Transition smoke test (Puppeteer; needs a running preview and `CHROME_PATH`). |
| `bun run check-identity-report` | Regenerate the identity-collision report. |
| `bun run fallow` | Full Fallow report (dead code, health, duplication). |
| `bun run format` | Format the repository with Biome. |
| `bun run palette` | Palette and contrast tooling (see [`docs/color-tooling.md`](./docs/color-tooling.md)). |

</details>

## Build pipeline

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/pipeline-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/pipeline-light.svg">
  <img alt="Build pipeline: 1 Test (bun run test), 2 Static (Biome, idiom guard, Fallow, astro check), 3 Content (validation, cross-sphere, identity, base abilities), 4 Site (Astro build, Pagefind, route/link/TOC audits, performance budgets)" src="docs/assets/readme/pipeline-light.svg" width="100%">
</picture>

`bun run build` runs these four stages in order and fails on any finding. [`deploy.yml`](./.github/workflows/deploy.yml) runs the same gates as parallel jobs:

- **Changes** classifies the paths that changed. A pull request skips content validation or the site build when the related paths did not change.
- **Unit & Static Checks**, **Content Validation**, and **Build & Browser Checks** run in parallel. The build job adds a View Transition smoke test and Lighthouse.
- **Deploy** publishes the checked `dist/` to GitHub Pages. This occurs only for non-PR runs, and only after all three jobs pass.

## Adding content

All game content lives in `src/content/`. A folder is a book collection when it contains a `_book.yaml` **and** at least one `.md` entry. The site discovers it automatically.

```text
src/content/my-book/
├── _book.yaml
└── might/                       ← system: power | might | guile | champions
    ├── feats/<id>.md
    └── spheres/
        └── brute/
            └── talents/my-talent.md
```

**`_book.yaml`** — the real file for *Spheres of Might*. The slug comes from the folder name.

```yaml
title: "Spheres of Might"
publisher: "Drop Dead Studios"
publishedDate: "2017-10-12"
price: "$19.99"
buyUrl: "https://www.drivethrurpg.com/en/product/223758/spheres-of-might"
coverImage: "spheres-of-might.webp"
```

**Entry frontmatter** stays minimal. `inferFromPath` derives `type`, `sphere`, and `system` from the path, and the book folder sets `sourceBook`.

```yaml
---
id: my-talent        # lowercase kebab-case; must equal the filename
name: My Talent
tier: basic
tags: []
---
Talent text in Markdown. Internal references become links at build time.
```

> [!WARNING]
> Do not add `system:` to entry frontmatter. The system always comes from the `{book}/{system}/` directory (SPEC C11). Do not write `*Source: Book*` lines in bodies. The page shows the source automatically.

<details>
<summary><b>Path → entry type reference</b></summary>

<br>

| Path under `<book>/<system>/` | Entry type |
| --- | --- |
| `spheres/<sphere>.md` | `sphere` |
| `spheres/<sphere>/talents/<id>.md` | `talent` |
| `feats/<id>.md` | `feat` |
| `classes/<id>.md` | `class` |
| `class-features/<id>.md` | `class-feature` |
| `class-traits/<class>/<id>.md` | `class-trait` |
| `archetypes/<id>.md` | `archetype` |
| `archetype-features/<class>/<id>.md` | `archetype-feature` |
| `magic-items/<category>/<id>.md` | `magic-item` |
| `articles/<id>.md` | `article` |
| `tags/<id>.md` | `tag` |

- **New sphere icon:** add a raster file to `src/assets/spheres-icons/`, or one `<symbol id="si-{name}">` to `src/components/SVGSprite.astro`.
- **Errata:** an entry with a `modifies` field patches another entry. Patches apply in `publishedDate` order and never change the original `sourceBook`.
- **Cross-system tags** live in the house book `src/content/__built-in__/`.
- **New game system:** this is a cross-cutting change (config, CSS, nav, pages). See SPEC C7.

The full contract is in [SPEC §I.content](./SPEC.md) and [AGENTS.md → Content model](./AGENTS.md#content-model-read-this-before-touching-content).

</details>

## Project map

| Document | Read it for |
| --- | --- |
| [`SPEC.md`](./SPEC.md) | **What** the project must do: goal, constraints, interfaces, invariants, backlog, bug log. The source of truth. |
| [`AGENTS.md`](./AGENTS.md) | **How** to work in the repo: layout, content model, key files, conventions, shared idioms. |
| [`DESIGN.md`](./DESIGN.md) | The visual system: palette, typography, components, themes. |
| [`FALLOW_GUIDE.md`](./FALLOW_GUIDE.md) | How the Fallow audit works and how to fix its findings. |
| [`docs/lessons-learned.md`](./docs/lessons-learned.md) | Operational lessons from performance, Biome, and Fallow work. |
| [`docs/performance-budget.md`](./docs/performance-budget.md) | HTML budgets enforced by `scripts/check-performance.mjs`. |
| [`scripts/PARSE-WIKI.md`](./scripts/PARSE-WIKI.md) | The Wikidot import and parsing workflow. |

<details>
<summary><b>Repository layout</b></summary>

<br>

```text
src/
├── pages/              file-based routes (route map: SPEC §I.pages)
├── layouts/            Base.astro (HTML shell) · WikiPage.astro (header, sidebar, tabs, Pagefind scope)
├── components/         EntryCard, EntryDetailPage, TabbedContent, SphereIcon, SVGSprite, …
├── lib/                pure logic: inferFromPath, resolveEntries, editionCounterparts, url, tocEngine, …
├── config/site.ts      SYSTEMS registry — single source for system metadata
├── content/            all game content, auto-discovered
├── content.config.ts   Zod entry schema + book collection discovery
├── data/               changelog for the announcement banner and /recent-changes/
├── styles/global.css   design tokens, themes, per-system theming via --clr-ns
└── assets/             covers (LFS), class images (LFS), hero art, sphere icons, publisher logos
scripts/                validators, audits, and Wikidot ETL (not part of the runtime site)
tests/lib/              Vitest unit and content-audit suites
tests/e2e/              View Transition browser smoke test
public/                 static passthrough (favicon, robots.txt)
docs/                   supporting docs and README artwork (docs/assets/readme/)
```

</details>

<details>
<summary><b>Conventions that the build enforces</b></summary>

<br>

- Route every internal link through `url()` (`src/lib/url.ts`). Hard-coded `/…` paths break under the `/spheres-wiki/` base.
- Bind interactive scripts on `astro:page-load`, not `DOMContentLoaded`. View Transitions replace the DOM.
- Use the shared primitives (`EntryCard`, `EntryDetailPage`, `SectionHeading`, `TabbedContent`, `tocEngine`, `collapseClient`, `systemCssKey()`). `scripts/check-idioms.mjs` blocks known reimplementations.
- Use per-system color only through `--clr-ns` and `--clr-active`. Never add per-system accent blocks.
- Make no external requests. Document every new `localStorage` key on `/privacy/`.
- Develop in a git worktree, not in the root checkout.

</details>

## Legal

Game rules on this wiki are Open Game Content under the **Open Game License v1.0a**. *Spheres of Power*, *Spheres of Might*, *Spheres of Guile*, and *Champions of the Spheres* are published by **Drop Dead Studios, LLC**. Drop Dead Studios Product Identity is used with permission and is not Open Game Content. Site material that the OGL does not cover is under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

Pathfinder is a registered trademark of Paizo Publishing, LLC, used under the Pathfinder Roleplaying Game Compatibility License. Paizo does not guarantee compatibility and does not endorse this product. The full notices and OGL text are on the [Legal & OGL page](https://taylorturnerit.github.io/spheres-wiki/legal/) ([source](./src/content/__built-in__/articles/legal.md)).

<p align="center"><img src="docs/assets/readme/divider.svg" width="100%" alt=""></p>

<div align="center">

<a href="https://taylorturnerit.github.io/spheres-wiki/"><img src="public/favicon.svg" width="56" alt="Spheres Wiki crest"></a>

<sub>Built with Astro · Searched with Pagefind · Hosted on GitHub Pages</sub>

</div>
