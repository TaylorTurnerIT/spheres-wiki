// Lazy SVG symbol injector for QuickSearch when opened on entry detail pages
// that intentionally omit the full inline CoreSvgSprite / SpheresSvgSprite.
// Only bundled inside the lazy-loaded quickSearch chunk (0 B on initial page load).

const PIN_SYMBOL = `<symbol id="ui-pin" viewBox="0 0 24 24"><g stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5" fill="none"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></g></symbol>`;

const SYSTEM_LOGOS_DEFS = `<radialGradient id="sys-blue-bg" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#226cc9"/><stop offset="65%" stop-color="#1b5fb6"/><stop offset="100%" stop-color="#143d73"/></radialGradient><radialGradient id="sys-orange-bg" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#b55820"/><stop offset="65%" stop-color="#9a4a1a"/><stop offset="100%" stop-color="#6b2e0b"/></radialGradient><radialGradient id="sys-purple-bg" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#704296"/><stop offset="65%" stop-color="#583379"/><stop offset="100%" stop-color="#3a1c55"/></radialGradient><radialGradient id="sys-green-bg" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#549655"/><stop offset="65%" stop-color="#447d45"/><stop offset="100%" stop-color="#284c2a"/></radialGradient><radialGradient id="sys-sph-core" cx="36%" cy="32%" r="68%"><stop offset="0%" stop-color="#fff" stop-opacity="0.95"/><stop offset="42%" stop-color="#fff" stop-opacity="0.38"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient><symbol id="si-system-power" viewBox="-58 -58 116 116"><circle r="55" fill="#194d84"/><circle r="48.6" fill="url(#sys-blue-bg)"/><circle r="49.7" fill="none" stroke="#86c8f8" stroke-width="3.6"/><circle r="13" fill="#4cb8f7"/><circle r="13" fill="url(#sys-sph-core)"/></symbol><symbol id="si-system-might" viewBox="-58 -58 116 116"><circle r="55" fill="#863c0e"/><circle r="48.6" fill="url(#sys-orange-bg)"/><circle r="49.7" fill="none" stroke="#f9bd92" stroke-width="3.6"/><circle r="10" fill="#f0843f"/><circle r="10" fill="url(#sys-sph-core)"/></symbol><symbol id="si-system-guile" viewBox="-58 -58 116 116"><circle r="55" fill="#47256a"/><circle r="48.6" fill="url(#sys-purple-bg)"/><circle r="49.7" fill="none" stroke="#d6afee" stroke-width="3.6"/><circle r="9" fill="#b576ec"/><circle r="9" fill="url(#sys-sph-core)"/></symbol><symbol id="si-system-champions" viewBox="-58 -58 116 116"><circle r="55" fill="#335f34"/><circle r="48.6" fill="url(#sys-green-bg)"/><circle r="49.7" fill="none" stroke="#b0f0ae" stroke-width="3.6"/><circle r="9" fill="#6cc870"/><circle r="9" fill="url(#sys-sph-core)"/></symbol><symbol id="si-system-wiki" viewBox="0 0 128 128"><circle cx="64" cy="64" r="54" fill="#174b93" stroke="#e8d8ab" stroke-width="4"/><circle cx="44" cy="44" r="10" fill="#4cb8f7"/><circle cx="84" cy="44" r="10" fill="#f0843f"/><circle cx="44" cy="84" r="10" fill="#b576ec"/><circle cx="84" cy="84" r="10" fill="#6cc870"/></symbol><symbol id="si-fallback" viewBox="0 0 512 512"><circle cx="256" cy="256" r="236" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="22"/><path fill="currentColor" d="M256 95c2 144 36 157 115 173-61 16-101 4-115 122-14-118-54-106-115-122 79-16 113-29 115-173z"/></symbol>`;

const INJECTED_SPRITE_ID = "quick-search-fallback-sprite";

/** Ensure `#ui-pin` and `#si-system-*` symbols exist in the current document for QuickSearch panels. */
export function ensureQuickSearchSprites(): void {
  if (typeof document === "undefined" || !document.body) return;
  const needsPin = !document.getElementById("ui-pin");
  const needsSystems = !document.getElementById("si-system-wiki");
  if (!needsPin && !needsSystems) return;

  const existing = document.getElementById(INJECTED_SPRITE_ID);
  if (existing) return;

  const defs = `${needsPin ? PIN_SYMBOL : ""}${needsSystems ? SYSTEM_LOGOS_DEFS : ""}`;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `<svg id="${INJECTED_SPRITE_ID}" class="svg-sprite-defs" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>${defs}</defs></svg>`;
  const svg = wrapper.firstElementChild;
  if (svg) document.body.prepend(svg);
}
