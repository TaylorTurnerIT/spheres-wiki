# Spheres Wiki Network — Static Wiki Federation Plan

> **Status:** Audited Draft / Planned (post-v1.0.0; sequenced after Issue `#302` Phases 0–3 and `@spheres-wiki/core` package extraction in [architecture-modularization.md](./architecture-modularization.md)).
> **Working Name:** **Spheres Wiki Network** (parameterized via `WikiConfig` so any future rename takes one config edit without changing protocol paths or schemas).

---

## 1. Goal & Philosophy

Connect independent static tabletop reference wikis (such as `spheres.wiki`, `kineticist.spheres.wiki`, `arcforge.spheres.wiki`, and future partner or PF1e wikis) into a decentralized, "old-internet" WebRing and search network—without running a central backend server, shared user database, or analytics layer.

### Core Principles
1. **Zero backend infrastructure:** Every wiki remains a pure static site (HTML, CSS, JS, Pagefind indexes, static JSON, RSS, and build-time SQLite artifacts).
2. **Self-describing, engine-agnostic peers:** Each wiki publishes one small static manifest at `/.well-known/wiki-federation.json` describing its identity, endpoints, entry counts, feeds, and endorsed peers. Any static wiki can participate even if it is not built on Astro.
3. **Privacy-first by default (`SPEC` V11–V12):** Browsing a wiki makes **zero external requests** by default. Every runtime cross-wiki feature (federated search, live peer refresh, hover cards) is strictly opt-in.
4. **Official-first trust model:** Federation defaults to a reviewed, pinned allowlist of official Spheres Wiki Network wikis (**Tier 1**). Optional user-added third-party wikis (**Tier 2**) are designed as an explicit, sandboxed future extension—never enabled automatically.
5. **Clear publisher & brand separation:** Parameterize `SiteFooter.astro` disclaimers via `WikiSiteConfig` (removing the hardcoded Drop Dead Studios string in `src/core/components/SiteFooter.astro:22`) so every wiki displays accurate independence attribution for its actual publishers (for example, Drop Dead Studios, Diamond Recreational Studios, Paizo, Legendary Games, or Studio M—). Never mix Paizo Community Use Policy (CUP) artwork with `StoreBar` `affiliate_id` links; rely on OGL + Pathfinder Compatibility License (PCL) + clean default hero art.

### Non-Goals
- No remote JavaScript execution across wikis.
- No browser-side SQLite-WASM downloads.
- No recursive blind crawling or auto-trusting of unknown peer-of-peer URLs.
- No shared authentication, comments, or write APIs.

---

## 2. Protocol Primitives

### Primitive A — Self-Describing Manifest (`/.well-known/wiki-federation.json`)

Every participating wiki emits a static JSON file at `/.well-known/wiki-federation.json` during build (`<= 64 KiB`, valid UTF-8, served with read-only CORS headers). On GitHub Pages (`spheres.wiki`), `.github/workflows/deploy.yml` **must** set `include-hidden-files: true` on `actions/upload-pages-artifact@v3`, because the action excludes dotfiles (`--exclude=.[^/]*`) by default.

```json
{
  "schemaVersion": 1,
  "id": "kineticist",
  "title": "Kineticist Reference",
  "shortTitle": "Kineticist",
  "subtitle": "Open Pathfinder 1e Kineticist rules and third-party supplements",
  "origin": "https://kineticist.spheres.wiki",
  "accentColor": "#2d7d9a",
  "status": "active",
  "updatedAt": "2026-12-16T00:00:00Z",
  "systems": [
    { "id": "kineticist", "label": "Kineticist", "path": "/kineticist/" }
  ],
  "entryCounts": {
    "total": 1420,
    "element": 14,
    "wild-talent": 980,
    "archetype": 42,
    "feat": 115
  },
  "endpoints": {
    "pagefind": "/pagefind/",
    "rss": "/rss.xml",
    "linkIndex": null,
    "cards": null
  },
  "legal": {
    "license": "OGL-1.0a",
    "legalUrl": "/legal/",
    "privacyUrl": "/privacy/"
  },
  "peers": [
    {
      "id": "spheres",
      "origin": "https://spheres.wiki",
      "relation": "official"
    }
  ]
}
```

**Manifest validation rules (enforced by a shared Zod schema in `src/core/federation/manifestSchema.ts`):**
- `id` must match `^[a-z0-9-]+$`.
- `origin` must be valid `https://` with no path, query, fragment, or credentials, and must exactly equal `expectedPeerOrigin` from the pinned registry.
- All relative paths in `endpoints`, `legal`, and `systems[].path` must match `^\/(?![\/\\])` (explicitly rejecting `//evil.com` and `/\evil.com` protocol-relative bypasses), contain no whitespace, control chars, `?`, `#`, or decoded `..` segments, and satisfy `new URL(path, peer.origin).origin === peer.origin`. Apply the same guard in `lookupExternalWikiLink`.
- `endpoints.linkIndex` must be `null` or match the registry's pinned release URL + verified SHA-256 lockfile.
- `accentColor` must match strict hex (`^#[0-9a-fA-F]{6}$`); `entryCounts` values must be non-negative integers.
- Reject `<`, `>`, ASCII control chars, and Unicode bidi/zero-width characters (`\u200B-\u200F`, `\u202A-\u202E`, `\u2066-\u2069`, `\uFEFF`) in all string fields.
- No remote icon URLs or inline SVG strings; local UI renders neutral core glyphs tinted by `accentColor`.

---

### Primitive B — Dynamic Directory, WebRing Navigation & Feeds (Two Modes)

To support self-updating shared lists without violating offline build guarantees (`SPEC` V73) or privacy defaults (`SPEC` V11–V12), peers are synchronized in two layers:

1. **Pull-Only Scheduled CI Aggregation (Default for Official Tier 1):**
   - **Membership authority:** `WikiConfig.networkSites` (`src/core/contracts/wikiConfig.ts`) is the pinned Tier 1 allowlist and deterministic ring order; `network-snapshot.json` acts purely as a live metadata/status overlay.
   - **No cross-repo `repository_dispatch` secrets:** Use pull-only scheduled `cron` runs rather than placing cross-repo PATs inside external-author partner repositories. Store volatile snapshots on a side branch (similar to `origin/import-queue`) or CI artifact/R2 fetch during build—keeping a minimal checked-in seed in `src/data/network-snapshot.json` for offline `SPEC` V73 builds and excluding snapshot-only refreshes from `content: true` in `scripts/classify-ci-changes.mjs`.
   - **Day-1 bootstrap & hysteresis:** Mutual verification checks only that a pinned peer's manifest matches its pinned `id`/`origin` and attests membership back to the root network (`spheres`), avoiding Day-1 circular bootstrap deadlocks. Apply hysteresis (retain the last valid manifest for 3 consecutive failed runs before marking a peer `unreachable` and bridging Prev/Next over it).
   - **Hardened CI fetching & feed parsing:** Fetch with `redirect: "error"`, `credentials: "omit"`, `AbortController` (`3000 ms`), and `ReadableStream` byte caps (`64 KiB` manifest, `512 KiB` RSS) before parsing. Parse peer `/rss.xml` with DTD/entities disabled (`processEntities: false`), strip all HTML from `<title>`/`<description>` to plain text, verify `<link>` `protocol === "https:" && origin === peer.origin`, sort same-day `YYYY-MM-DD` items deterministically, and reuse `escapeXml()` (`src/core/lib/rssFeed.ts`) + XML-1.0 control-char stripping for `/network/feeds.opml`.
   - **Static UI rendered from snapshot:**
     - **Network Switcher** in `SiteHeader` (once `SiteHeader.astro` is extracted from `src/spheres/components/` into `src/core/`).
     - **Static Footer WebRing Bar** in `SiteFooter` (`← Prev · Spheres Wiki Network · Random · Next →`): render Prev/Next/Directory as plain static `<a>` links, and "Random" as a `<button type="button" data-ring-peers="...">` (progressive fallback `<a href="/network/">`) with zero inline `onclick` (strict CSP `#273`) and `astro:page-load`/`astro:before-swap` `AbortController` cleanup.
     - **`/network/` Directory Page**, **`/network/changes/`** combined timeline, and **`/network/feeds.opml`** export.

2. **Opt-In Runtime Refresh (Live Status & Future Tier 2 Peers):**
   - On `/network/`, an explicit **"Check live peer status"** button can fetch official peers' `/.well-known/wiki-federation.json` on demand (`credentials: "omit"`, `3000 ms` timeout, `64 KiB` cap).
   - Any future Tier 2 (user-added community wiki) list stays strictly in per-origin `localStorage` and is clearly labeled **Unofficial / Community**.

---

### Primitive C — Decentralized Cross-Wiki Search (`Pagefind mergeIndex`)

Pagefind `1.6.0` supports multi-site search natively in the browser without executing remote JavaScript, provided several critical Pagefind runtime behaviors are handled explicitly:

1. **Opt-In Toggle UX:**
   - `/search/` displays a **"Search Spheres Wiki Network"** toggle (**off by default**, stored only in per-origin `localStorage`—never in `sw_ui`).
   - Enabling the toggle reveals per-wiki filter chips and site badges tinted by each peer's pinned `accentColor`.
   - Zero-result fallback prompts appear only for Pagefind queries (`q.length >= 2 && !useManifest`).

2. **Isolated Pagefind Lifecycle (Preventing Poisoning & QuickSearch Leaks):**
   - Keep `loadPagefind()` (`src/core/lib/pagefindClient.ts`) **strictly local-only** for `quickSearch.ts` and non-federated `/search/`.
   - Because Pagefind `1.6.0` has **no `unmergeIndex()`** and `Pagefind.mergeIndex()` pushes `newInstance` into `this.instances` *before* `await newInstance.init(...)` (meaning one failed/timed-out merge permanently poisons every later search on that instance):
     1. Pre-flight each peer with `fetch(`${peer.origin}${peer.endpoints.pagefind}pagefind-entry.json`, { credentials: "omit", mode: "cors", signal: AbortSignal.timeout(3000) })` and verify a compatible Pagefind major version (`entry_json.version` matching local `^1.`).
     2. Create a dedicated federated instance via `pagefind.createInstance()` (local `basePath`, `mergeFilter: { site: "spheres" }`), then call `mergeIndex()` only for peers that passed pre-flight.
     3. If a `mergeIndex()` call still throws, call `.destroy()` on the federated instance and rebuild without the failed peer (negative-caching it for the session).
     4. When the user toggles network search **OFF**, call `.destroy()` on the federated instance and return to local `loadPagefind()`.

3. **Result Hydration, Badges, Facets & Sanitization:**
   - **Resilient batch loading:** Because Pagefind `handle.data()` does not accept `AbortSignal`, replace `Promise.all` (`src/core/lib/searchClient.ts:534`) with `Promise.allSettled` + a `3000 ms` per-handle timeout race so one failing peer never wipes local results; surface a non-blocking partial-failure banner.
   - **Safe URL validation:** Pagefind `1.6.0`'s `fullUrl()` returns `https://...` or `//...` unchanged if present in a fragment, bypassing `baseUrl`. Validate every result URL in `searchClient.ts`, `headerSearchClient.ts`, and `quickSearch.ts` with `new URL(r.url, expectedOrigin)` requiring `protocol === "https:"` (or local dev origin) and `parsed.origin === expectedOrigin`; drop invalid results.
   - **Site badges:** `mergeFilter: { site: peer.id }` does **not** populate `result.meta` or `result.filters`. Derive the site badge from the validated result `origin` -> pinned peer lookup (or explicit `data-pagefind-meta="site:<id>"`).
   - **Safe `<mark>`-only excerpt rendering:** Replace raw `${r.excerpt}` `innerHTML` insertion (`searchClient.ts:325,379-380`) with a `DOMParser` walk that emits only `document.createTextNode()` and attribute-free `document.createElement("mark")` (avoiding double-escaping `&lt;` entities).
   - **Facet compatibility:** Default Spheres preference filters (`publisher`, `aprilFools`, `edition`, `superseded`) use `{ none: [...] }` and pass through when absent on partner wikis, but positive equality filters (`system`, `type`, `sphere`, `tags` in `searchClient.ts:499-502`) drop 100% of results from peers lacking those filter keys. Scope or clear incompatible local facets when searching across non-Spheres wikis, and tune `indexWeight` if cross-corpus BM25 scores skew between small and large wikis.

---

### Primitive D — Build-Time Cross-Wiki Links & Backlinks

Aligned with [Issue #302](https://github.com/TaylorTurnerIT/spheres-wiki/issues/302) Phase 4:
- **Reconcile interchange format:** Standardize on `link-index.sqlite.zst` published outside `dist/` as a versioned release/CI artifact with `schema_version`, `git_sha`, and SHA-256 lock manifests; retire `ExternalWikiManifest` (`link-index.json`) in `src/core/contracts/entryPlugin.ts`, `docs/partner-system-wikis.md`, and `docs/architecture-modularization.md`.
- **Per-wiki read-only SQLite handles (no `ATTACH`):** Open one read-only SQLite handle per upstream wiki (or merge pinned indexes into `.cache/external-links.sqlite` during sync) to avoid SQLite's `SQLITE_LIMIT_ATTACHED = 10` cap.
- **Explicit hyphen-safe namespaces:** Extend `src/core/lib/remarkEntryLinks.ts` (`\w+` currently rejects hyphens) to parse `@wiki:type:id` and `@wiki:system:type:id` with hyphenated wiki slugs and upstream-declared remote entry types; keep bare prerequisite auto-linking strictly local-only.
- **Bounded Static Cross-Wiki Backlinks:** Add an optional `outgoing_links (target_wiki, target_type, target_id, source_url, source_title)` table to `link-index.sqlite.zst`. Cap/collapse inline backlinks (e.g., top 5–10 + count summary), wrap them in `data-pagefind-ignore="all"` to protect `check-performance.mjs` HTML budgets and local search, validate rendered external backlink `href`s against `.cache/external-links.sqlite` in `check-links.mjs`, and never trigger circular cross-repo rebuilds.

---

### Primitive E — Additional Static Federation Capabilities

1. **Federated Hover Preview Cards (Opt-In, Official-Only):**
   - Disabled by default (never auto-triggered by Astro's global `prefetch.defaultStrategy: "hover"`). When opted in, hovering a cross-wiki link lazily fetches a static plain-text JSON card (`<= 64 KiB`, `3000 ms` timeout, `AbortController` cancelled on `pointerleave`, validated by Zod schema, zero remote images or HTML).
2. **Cross-Wiki Storefront Discovery:**
   - Build-time aggregation reads official peers' public book catalogs so publishers spanning multiple wikis cross-link cleanly (ensuring no Paizo CUP artwork is mixed with affiliate storebars, and keeping GitHub Pages sites strictly informational).
3. **Portable Entry & Builder JSON Contracts:**
   - Standardize a read-only JSON export contract across Casting Traditions, Kineticist, and future builders for cross-wiki linking and third-party VTT interop.
4. **Cross-Subdomain Display Preferences (`sw_ui`):**
   - Keep `sw_ui` (`Domain=.spheres.wiki; Path=/; SameSite=Lax; Secure`) strictly limited to benign display settings (`theme`, `contentScale`, `cardView`). Harden `readSharedUiCookie` (`src/core/lib/preferencesUi.ts`) with an explicit allowed-theme list, `<= 1024`-byte cap, and `__proto__`/`constructor` rejection, and expire `sw_ui` (`Max-Age=0`) in `resetAllPreferences`. **Never** store `federatedSearch`, `hiddenPublishers`, or Tier 2 peers in `sw_ui`.

---

## 3. Security, CSP & Privacy Edge Model

| Threat | Impact | Mitigation |
| --- | --- | --- |
| **DOM XSS via remote Pagefind excerpts or manifests** | Compromised peer executes HTML/CSS injection inside `spheres.wiki`'s origin | Never pass remote `excerpt`, `title`, or manifest fields to `innerHTML`. Use `DOMParser` -> `createTextNode()` + attribute-free `<mark>` only; render all manifest text via `textContent`. |
| **Malicious URLs / `fullUrl()` & `//` bypasses** | Peer injects `javascript:` links, `//evil.com`, `/\evil.com`, or off-origin phishing URLs | Enforce `^\/(?![\/\\])` on relative manifest paths and `new URL(u, peer.origin)` (`protocol === "https:" && origin === peer.origin`) on all search results, RSS links, hover cards, and `lookupExternalWikiLink`. |
| **CSP apex mismatch & HTTP/`<meta>` intersection** | `https://*.spheres.wiki` blocks apex `https://spheres.wiki`; HTTP `script-src` breaks inline boot script hashes | Parameterize `buildContentSecurityPolicy` (`src/core/lib/csp.ts`) from pinned `networkSites` origins **including apex `https://spheres.wiki`**, add `worker-src 'self'`, and emit only HTTP-only headers (`frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`) in Cloudflare `_headers`/Transform Rules—never `default-src` or `script-src`. |
| **Subdomain cookie tossing (`sw_ui`)** | Compromised partner subdomain shadows `sw_ui` or forces cross-origin search | Allowlist `theme` IDs and cap `sw_ui` length in `readSharedUiCookie`; keep `federatedSearch` and Tier 2 peers strictly in per-origin `localStorage`. |
| **CI `fetch()` SSRF, OOM streams, XXE & RSS XSS** | Malicious/compromised peer crashes CI or injects HTML into `/network/changes/` or `/network/feeds.opml` | Use `redirect: "error"`, `3000 ms` timeout, streaming byte caps (`64 KiB` / `512 KiB`), `processEntities: false`, HTML stripping on RSS fields, bidi/control-char rejection, and `escapeXml()`. |
| **Tier 2 community peer CSP & WASM exposure** | `connect-src https:` on `spheres.wiki` risks data exfiltration and exposes local WASM to untrusted binaries | Never widen `Base.astro` `connect-src` to `https:`. Isolate any future Tier 2 feature inside a null-origin `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) or a browser extension. |
| **Privacy disclosure (`SPEC` V11–V14)** | Undisclosed cookies, host logs, or cross-origin requests | Update `src/content/__built-in__/articles/privacy.md` to document `sw_ui`, Cloudflare Pages/Workers/R2 IP logs, opt-in network search / live refresh / hover previews, and affiliate links; clear `sw_ui` in `resetAllPreferences`. |

---

## 4. Zero-Cost Cloudflare Hosting & Migration Plan

Designed to keep community hosting at **$0/month** across the Spheres Wiki Network while respecting real platform limits and keeping full static HTML, SEO, and OpenGraph previews (no client mini-SPAs). Cloudflare's Service-Specific Terms explicitly permit serving static wiki HTML, JSON, Pagefind chunks, and images hosted on native Cloudflare services (Workers Static Assets, Pages, and R2).

### Tiered Hosting Matrix

| Site Class | Typical Size | Hosting Target | Monthly Cost | Limits & Tradeoffs |
| --- | --- | --- | --- | --- |
| **Partner wikis** (`kineticist.spheres.wiki`, `arcforge.spheres.wiki`, `mythic`, `strange-magic`, `pact-magic`, etc.) | Hundreds to ~10k files (with Pagefind `max_fragments`) | **Cloudflare Workers Static Assets Free** *(recommended; Cloudflare Pages is in maintenance mode)* or Pages Free fallback | **$0** | `20,000` files/version, `25 MiB`/file, unlimited static asset requests, `public/_headers` (`100` rules), PR preview URLs, `3,000` build min/mo (`500` builds/mo on Pages Free). Account limits: `100` Workers or Pages projects/account, `100` custom domains/zone. |
| **`spheres.wiki` (current)** | `18,075` HTML + `12,705` Pagefind pages (`>30,780` files; `~1.6 GiB` uncompressed / `378 MiB` uploaded artifact) | **GitHub Pages Free** | **$0** | Already exceeds Cloudflare's `20,000`-file free cap. Note: GitHub Pages' official `1 GB` limit refers to published site size (track uncompressed `dist/`, compressed artifact size, and the `10-min` deploy timeout). GitHub Pages sends `Access-Control-Allow-Origin: *` on `GET` (keep federated fetches simple CORS `GET` with `credentials: "omit"`). Requires `include-hidden-files: true` on `upload-pages-artifact@v3` for `/.well-known/`. |
| **`spheres.wiki` (managed upgrade option)** | `30k`–`100k` files | **Cloudflare Workers Paid** (Static Assets, Wrangler `>=4.34.0`) | **$5/mo** | Raises cap to **`100,000` files/version**, native `not_found_handling: "404-page"`, `public/_headers`, atomic deploys, and **Spend Management auto-shutoffs**. |
| **`spheres.wiki` (`$0` migration target) & 100k–250k mega-wikis** | `30k`–`250k+` files, up to `10 GB` (more with pre-gzip) | **Cloudflare R2 Free + Cache Rules + Transform Rules** | **$0** *(card on file)* | No file-count cap, `$0` egress, `10 GB` storage, `10M` Class B reads/mo, `1M` Class A writes/mo. **Two caveats:** (1) **No hard spend cap/auto-shutoff** (budget alerts email only), and (2) **No custom `404.html` on Free** (Custom Error Rules require Pro `$20/mo`; putting a Free Worker on `/*` hits `100k` req/day). |

### Partner Wiki Setup (Workers Static Assets Free / Pages Free)
- Configure Pagefind `max_fragments` (e.g., `pagefind.yml` `max_fragments: 1000`, which packs `.pf_fragment` files per language) so partner sites stay well below `20,000` total files.
- Ship `public/_headers` (omitting `default-src`/`script-src` so Astro's per-page `<meta>` CSP stays authoritative):

```text
/*
  Content-Security-Policy: frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin

/.well-known/wiki-federation.json
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Methods: GET, HEAD, OPTIONS
  Cache-Control: public, max-age=300, stale-while-revalidate=86400

/pagefind/*
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Methods: GET, HEAD, OPTIONS
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800

/rss.xml
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Methods: GET, HEAD, OPTIONS
  Cache-Control: public, max-age=300, stale-while-revalidate=86400
```

### Cloudflare R2 Free Setup (`spheres.wiki` & Large Wikis)
Because Cloudflare Free has a **shared pool of 10 Transform Rules total** (URL Rewrite + Request Headers + Response Headers), evaluates **Cache Rules before Response Header Transform Rules**, and defaults `.html`/`.json`/`.xml`/Pagefind files to `DYNAMIC` (uncached), R2 Free requires this exact setup:

1. **R2 Bucket CORS Policy (for `OPTIONS` preflight):** Configure CORS natively on the R2 bucket (`AllowedMethods: ["GET", "HEAD", "OPTIONS"]`, `AllowedOrigins: ["*"]`) rather than burning Transform Rules.
2. **Free Cache Rule (1 of 10 allowed) — Essential for Class B Billing Protection:**
   - Match `http.host eq "spheres.wiki"`.
   - Set **Eligible for cache**, **Cache key -> Query string -> Ignore query string** (stops `?nocache=123` cache-busting without breaking client-side `/search/?q=...`), explicit **Edge TTL**, and **Status code TTL** caching `404` responses at the edge.
3. **Free WAF & Rate Limiting Rules (Cost Guardrails):**
   - Free WAF Custom Rule (`5` allowed): allow only `GET`, `HEAD`, `OPTIONS` and challenge abusive automated floods.
   - Free Rate Limiting Rule (`1` allowed): cap per-IP request bursts.
   - Configure a Cloudflare Billing Budget Alert (noting alerts notify by email and do **not** auto-pause R2).
4. **Routing Without Regex (Free Plan Compatible):**
   - Set `trailingSlash: "always"` in `astro.config.mjs`.
   - **Free Single Redirect (1 of 10 allowed, non-regex):** Match `not ends_with(http.request.uri.path, "/") and not http.request.uri.path contains "."` -> Dynamic `301` to `concat("https://spheres.wiki", http.request.uri.path, "/")` with **`preserve_query_string` enabled** (preserves `/search?q=...`).
   - **Free URL Rewrite Transform Rule:** Match `ends_with(http.request.uri.path, "/")` -> Dynamic rewrite `concat(http.request.uri.path, "index.html")`.
   - **Block internal deploy metadata:** Deny `/_deploy/*` via WAF/Transform Rule returning `404`.
   - Accept generic cached R2 404 responses on `$0` R2 Free (or choose `$5/mo` Workers Paid for native `404.html`).
5. **Atomic, Crash-Safe Incremental Deploy (`scripts/deploy-r2.mjs`):**
   - Keep `concurrency.cancel-in-progress: false` in `.github/workflows/deploy.yml`.
   - Store the deploy manifest inside R2 at `_deploy/r2-manifest.json` (not ephemeral `actions/cache`), checkpointing confirmed batches in `try/finally` with a `dirty` flag that triggers `ListObjectsV2` + `ETag` reconciliation if a prior run crashed.
   - Explicitly walk `.well-known/` and set exact `Content-Type` (`.html`, `.json`, `.xml`, `.wasm`, `.pf_*`, `.pagefind`), `Cache-Control` (and `Content-Encoding: gzip` if pre-compressing to stay under `10 GB`) on every R2 object.
   - **Strict 4-step upload order (prevents mid-deploy torn reads):**
     1. Upload new/changed **hashed immutable assets** (`_astro/*`, `pagefind/index/*`, `pagefind/fragment/*`, `pagefind/wasm.*`, fonts, images) with `Cache-Control: public, max-age=31536000, immutable`.
     2. Upload **mutable files** (HTML, `pagefind-entry.json`, `pagefind.js`, JSON manifests, `rss.xml`, `.well-known/wiki-federation.json`) with short edge TTL (`public, max-age=300, s-maxage=3600, stale-while-revalidate=86400`).
     3. Call the **Cloudflare Cache Purge API** for changed mutable URLs (30-URL batches, or full-zone purge when global shell changes exceed threshold).
     4. **Tombstone** removed hashed assets in `_deploy/r2-manifest.json` with a `deletedAt` timestamp and delete them only on a later deploy after `>=24–72h` so cached HTML and open `<ClientRouter />` tabs never hit 404s.

---

## 5. Phased Implementation Roadmap

### Phase F0 — Protocol Spec, Manifest Emission & Privacy/Security Foundations
- [ ] Add `include-hidden-files: true` to `actions/upload-pages-artifact@v3` in `.github/workflows/deploy.yml:197-199` so `dist/.well-known/wiki-federation.json` ships on GitHub Pages.
- [ ] Add `src/core/federation/manifestSchema.ts` (Zod schema with `^\/(?![\/\\])`, bidi/control-char rejection, and exact-origin validation), apply the same relative-path guard to `lookupExternalWikiLink`, and emit `/.well-known/wiki-federation.json` on `spheres.wiki`.
- [ ] Parameterize `SiteFooter.astro` publisher disclaimers via `WikiSiteConfig` and extract `SiteHeader.astro` (and remaining chrome components) cleanly into `src/core/`.
- [ ] Harden `readSharedUiCookie` (`theme` allowlist, `<= 1024`-byte cap, `__proto__` rejection), expire `sw_ui` (`Max-Age=0`) in `resetAllPreferences`, and update `privacy.md` to document `sw_ui`, Cloudflare hosting logs, opt-in federation requests, and affiliate links (`SPEC` V11–V14).
- [ ] Add unit tests for manifest schema validation, `^\/(?![\/\\])` rejection, `sw_ui` hardening, and `DOMParser` `<mark>`-only excerpt sanitization.

### Phase F1 — Official WebRing Directory, Workers Static Assets Hosting & OPML (With Partner Wiki #1)
- [ ] Stand up Partner Wiki #1 (`kineticist.spheres.wiki`) on **Cloudflare Workers Static Assets Free** (or Pages Free fallback, `<20k` files with Pagefind `max_fragments`), emitting `/.well-known/wiki-federation.json`, `/rss.xml`, and `public/_headers`.
- [ ] Add pull-only `scripts/sync-network-directory.mjs` + scheduled `cron` CI workflow (`redirect: "error"`, streaming byte caps, `processEntities: false`, root attestation, 3-miss hysteresis, snapshot stored off `main` or excluded from `content: true`).
- [ ] Build the data-driven **Network Switcher**, CSP-safe static **Footer WebRing Bar** (`← Prev · Spheres Wiki Network · Random · Next →` with `astro:page-load` cleanup), `/network/` directory, `/network/changes/` timeline, and `/network/feeds.opml`.

### Phase F2 — Opt-In Decentralized Network Search (`Pagefind mergeIndex`)
- [ ] Parameterize `src/core/lib/csp.ts` `connect-src` from pinned `networkSites` origins **including apex `https://spheres.wiki`**, and add `worker-src 'self'`.
- [ ] Update `searchClient.ts`, `headerSearchClient.ts`, and `quickSearch.ts` with `DOMParser` `<mark>`-only excerpt rendering and strict `new URL(u, expectedOrigin)` validation before enabling `mergeIndex()`.
- [ ] Add an isolated federated `pagefind.createInstance()` client (keeping `loadPagefind()` local-only for QuickSearch), pre-flight `pagefind-entry.json` fetch (`3000 ms` timeout + major-version check), `.destroy()` on toggle-off, `Promise.allSettled` per-handle timeout, validated-origin site badges, and facet scoping for non-Spheres wikis.
- [ ] Add the per-origin `localStorage` opt-in **"Search Spheres Wiki Network"** toggle on `/search/` and browser smoke tests verifying zero external requests by default and graceful unreachable-peer degradation.

### Phase F3 — Build-Time Backlinks, Hover Previews, Storefront & Root Hosting Migration
- [ ] Reconcile `ExternalWikiManifest` (`link-index.json`) onto `link-index.sqlite.zst` (Issue `#302` Phase 4), add capped/collapsed `outgoing_links` backlinks wrapped in `data-pagefind-ignore="all"`, and validate external backlinks in `check-links.mjs`.
- [ ] Add optional opt-in hover preview cards (Zod plain-text schema, `pointerleave` abort) and build-time cross-wiki storefront links (never mixing Paizo CUP artwork with affiliate storebars).
- [ ] When `spheres.wiki` outgrows GitHub Pages' `1 GB` limit (or needs custom headers), choose either **Cloudflare Workers Paid (`$5/mo`, `100,000` files, native `404.html`, Spend Management cap)** or **Cloudflare R2 Free + Cache/WAF/Transform Rules + atomic `scripts/deploy-r2.mjs`** (`$0/month`, no file-count cap).

### Phase F4 — Optional Tier 2 Community Federation (Future / Opt-In Only)
- [ ] If user-supplied community peers are ever added, isolate them inside a null-origin `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) or a browser extension—never widen `Base.astro` `connect-src` to `https:`.
- [ ] Store custom peers only in per-origin `localStorage` with mandatory manifest validation, explicit **Unofficial / Community** badges, `credentials: "omit"`, and one-click removal.
