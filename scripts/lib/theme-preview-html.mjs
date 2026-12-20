// Self-contained HTML palette comparison sheet renderer for `scripts/palette-tool.mjs`.

import { buildCssTokenOrder } from "@spheres-wiki/core/theme/themeTokens.ts";

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderSystemRowHtml(systemName, theme) {
  const hex = theme.tokens[`--clr-${systemName}`];
  const label = systemName.charAt(0).toUpperCase() + systemName.slice(1);
  return `
    <div class="sys-row" style="--clr-ns:${hex}">
      <span class="sys-name">${label}</span>
      <code class="hex-chip">${hex}</code>
      <span class="pill pill-base">Base</span>
      <span class="pill pill-basic">Basic</span>
      <span class="pill pill-adv">Advanced</span>
      <span class="pill pill-rules">Rules</span>
    </div>`;
}

function renderThemeCardHtml(theme, systemKeys, cssTokenOrder) {
  const t = theme.tokens;
  const a = theme.audit;
  const vars = cssTokenOrder
    .filter((k) => t[k] !== undefined)
    .map((k) => `${k}:${t[k]}`)
    .join(";");
  const rows = systemKeys.map((s) => renderSystemRowHtml(s, theme)).join("");
  const weakPair = a.pairwiseDe.weakestPair;
  const worstCvd = a.cvd.worstOverall;

  return `
  <section class="theme-card" data-polarity="${theme.polarity}" style="${vars}">
    <header class="card-head">
      <div>
        <h2>${escapeHtml(theme.name)}</h2>
        <p class="subtitle"><code>${escapeHtml(theme.id)}</code> · ${escapeHtml(theme.description)}</p>
      </div>
      <div class="btn-group">
        <span class="btn-solid" style="background:var(--clr-brand)">Brand CTA</span>
        <span class="btn-solid" style="background:var(--clr-cta)">Shop CTA</span>
      </div>
    </header>
    <div class="surface-box">
      <p class="prose"><strong>Body text</strong> on raised surface (<code>${t["--clr-surface"]}</code>) over canvas (<code>${t["--clr-bg"]}</code>).</p>
      <p class="muted">Muted metadata · Border <code>${t["--clr-border"]}</code> · Brand <code>${t["--clr-brand"]}</code> · Rules <code>${t["--clr-tag-rules"]}</code></p>
      <div class="systems">${rows}</div>
    </div>
    <footer class="scorecard">
      <span>WCAG ${a.wcagSummary.passed}/${a.wcagSummary.total} (min ${a.wcagSummary.accentMinWcag.toFixed(2)}:1)</span>
      <span>APCA min ${a.wcagSummary.accentMinApca.toFixed(1)}</span>
      <span>Min ΔE₀₀ ${weakPair.deltaE.toFixed(1)} (${weakPair.pair.join("/")})</span>
      <span>Min CVD ΔE₀₀ ${worstCvd.deltaE.toFixed(1)} (${worstCvd.type.slice(0, 4)} ${worstCvd.pair.join("/")})</span>
      <span>Spread ΔL ${a.systemSpread.lSpread.toFixed(3)} · ΔC ${a.systemSpread.cSpread.toFixed(3)}</span>
    </footer>
  </section>`;
}

/**
 * Generate a self-contained HTML comparison sheet with zero external assets.
 */
export function renderThemePreviewHtml(
  themes,
  accentConfig,
  title = "Synthesized Theme Palette Comparison",
) {
  const systemKeys = (accentConfig?.systemAccents ?? []).map((a) => a.cssKey);
  const cssTokenOrder = buildCssTokenOrder(systemKeys);
  const cards = themes
    .map((t) => renderThemeCardHtml(t, systemKeys, cssTokenOrder))
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #101319; color: #e8edf5; font-family: Georgia, "Times New Roman", serif; padding: 24px; line-height: 1.45; }
  h1 { font-size: 1.5rem; margin-bottom: 6px; letter-spacing: 0.03em; }
  .lead { color: #a7b3c9; margin-bottom: 20px; font-size: 0.95rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); gap: 20px; }
  .theme-card { background: var(--clr-bg); color: var(--clr-text); border: 1px solid var(--clr-border); border-radius: 6px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .card-head h2 { color: var(--clr-brand); font-size: 1.15rem; }
  .subtitle { color: var(--clr-muted); font-size: 0.85rem; margin-top: 2px; }
  .btn-group { display: flex; gap: 6px; flex-shrink: 0; }
  .btn-solid { color: var(--clr-bg); font-size: 0.75rem; font-weight: 700; padding: 4px 10px; border-radius: 4px; }
  .surface-box { background: var(--clr-surface); border: 1px solid var(--clr-border); border-radius: 4px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
  .prose { font-size: 0.95rem; }
  .muted { color: var(--clr-muted); font-size: 0.82rem; }
  .systems { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
  .sys-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .sys-name { color: var(--clr-ns); font-weight: 700; width: 64px; }
  .hex-chip { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; color: var(--clr-muted); }
  .pill { display: inline-flex; align-items: center; line-height: 1.3; font-size: 0.75rem; font-weight: 700; padding: 2px 8px; border-radius: 3px; color: var(--tag-clr); background: color-mix(in srgb, var(--tag-clr) 12%, transparent); border: 1px solid color-mix(in srgb, var(--tag-clr) 40%, transparent); }
  .theme-card[data-polarity="light"] .pill-base { --tag-clr: color-mix(in srgb, var(--clr-ns) 55%, #000 45%); }
  .theme-card[data-polarity="light"] .pill-adv { --tag-clr: color-mix(in srgb, var(--clr-ns) 60%, #152 40%); }
  .theme-card[data-polarity="dark"] .pill-base { --tag-clr: color-mix(in srgb, var(--clr-ns) 55%, var(--clr-text) 45%); }
  .theme-card[data-polarity="dark"] .pill-adv { --tag-clr: color-mix(in srgb, var(--clr-ns) 70%, #cfe8d8 30%); }
  .pill-basic { --tag-clr: var(--clr-ns); }
  .pill-rules { --tag-clr: var(--clr-tag-rules); }
  .scorecard { display: flex; flex-wrap: wrap; gap: 8px 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.74rem; color: var(--clr-muted); border-top: 1px solid var(--clr-border); padding-top: 8px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85em; }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="lead">Self-contained local comparison sheet generated by <code>scripts/palette-tool.mjs</code> (zero external assets).</p>
  <main class="grid">${cards}
  </main>
</body>
</html>`;
}
