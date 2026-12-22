/**
 * Pure, testable UX/micro-interaction and mobile ergonomics checks for `scripts/fuzz-ux.mjs`.
 */

export const DEFAULT_DIFF_PROPS = [
  "color",
  "backgroundColor",
  "borderColor",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "outlineColor",
  "outlineWidth",
  "outlineStyle",
  "boxShadow",
  "transform",
  "opacity",
  "textDecorationLine",
  "textDecorationColor",
  "filter",
  "fill",
  "stroke",
];

const MIN_TOUCH_TARGET_PX = 44;
const MIN_MOBILE_INPUT_FONT_PX = 16;
const REDUCED_MOTION_MAX_MS = 1;
const MIN_ACTIVE_TRANSITION_MS = 0.1;
const MIN_DARK_CONTROL_CONTRAST = 3.0;
const MIN_DARK_PLACEHOLDER_CONTRAST = 2.6;
const MAX_TOOLBAR_HEIGHT_DIFF_PX = 3;
const MAX_BANNER_DRIFT_PX = 1;
const MAX_ICON_INK_OFFSET_PX = 2;
const PILL_ASPECT_RATIO = 1.25;
const PILL_MAX_RADIUS_PX = 14;

const PILL_CONTROL_TAGS = new Set([
  "a",
  "button",
  "input",
  "select",
  "summary",
]);
const PILL_CONTROL_ROLES = new Set(["button", "tab"]);
const PILL_EXEMPT_INPUT_TYPES = new Set(["radio", "checkbox"]);

const NON_ZOOM_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "hidden",
  "range",
  "color",
  "file",
  "submit",
  "button",
  "reset",
  "image",
]);

const BLOCK_ACTION_CLASSES = new Set([
  "btn",
  "pub-btn",
  "tab",
  "entry-card",
  "nav-link",
]);

const SNAPSHOT_KEYS = ["target", "children", "before", "after"];

function isStructuredSnapshot(snapshot) {
  return SNAPSHOT_KEYS.some((key) => key in snapshot);
}

function normalizeSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") {
    return { target: {}, children: [], before: null, after: null };
  }
  if (!isStructuredSnapshot(snapshot)) {
    return { target: snapshot, children: [], before: null, after: null };
  }
  return {
    target: snapshot.target || {},
    children: Array.isArray(snapshot.children) ? snapshot.children : [],
    before: snapshot.before || null,
    after: snapshot.after || null,
  };
}

function buildDiffEntry(scope, prop, beforeVal, afterVal, index) {
  const entry = { scope, prop, before: beforeVal, after: afterVal };
  if (index !== undefined) entry.index = index;
  return entry;
}

function collectStyleDiffs(scope, beforeStyle, afterStyle, props, index) {
  if (!beforeStyle && !afterStyle) return [];
  const lhs = beforeStyle || {};
  const rhs = afterStyle || {};
  const diffs = [];
  for (const prop of props) {
    const prev = lhs[prop] || "";
    const next = rhs[prop] || "";
    if (prev !== next) {
      diffs.push(buildDiffEntry(scope, prop, prev, next, index));
    }
  }
  return diffs;
}

/**
 * Compares computed style snapshots across target, direct children, and
 * `::before`/`::after` pseudo-elements to detect `:hover`, `:active`, and
 * `:focus-visible` visual state changes.
 */
export function diffComputedStyles(before, after, props = DEFAULT_DIFF_PROPS) {
  const prev = normalizeSnapshot(before);
  const next = normalizeSnapshot(after);
  const changes = [
    ...collectStyleDiffs("target", prev.target, next.target, props),
    ...collectStyleDiffs("::before", prev.before, next.before, props),
    ...collectStyleDiffs("::after", prev.after, next.after, props),
  ];

  const childCount = Math.min(prev.children.length, next.children.length);
  for (let i = 0; i < childCount; i += 1) {
    changes.push(
      ...collectStyleDiffs(
        "child",
        prev.children[i],
        next.children[i],
        props,
        i,
      ),
    );
  }

  return { changed: changes.length > 0, changes };
}

function parseDurationMs(token) {
  const trimmed = String(token ?? "")
    .trim()
    .toLowerCase();
  if (trimmed.endsWith("ms")) {
    const value = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  }
  if (trimmed.endsWith("s")) {
    const value = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(value) ? Math.max(0, value * 1000) : 0;
  }
  return 0;
}

function parseCsvList(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function maxDurationFromCsv(value) {
  const durations = parseCsvList(value).map(parseDurationMs);
  return durations.length > 0 ? Math.max(...durations) : 0;
}

function evaluateSingleTransition(style) {
  const properties = parseCsvList(style?.transitionProperty);
  const maxDurationMs = maxDurationFromCsv(style?.transitionDuration);
  const hasActiveProperty = properties.some((prop) => prop !== "none");
  const hasTransition =
    maxDurationMs > MIN_ACTIVE_TRANSITION_MS && hasActiveProperty;
  const usesTransitionAll = hasTransition && properties.includes("all");
  return { properties, maxDurationMs, hasTransition, usesTransitionAll };
}

function resolveChildTransitionStyles(style, options) {
  if (Array.isArray(options.childStyles)) return options.childStyles;
  if (Array.isArray(style?.childTransitions)) return style.childTransitions;
  return [];
}

/**
 * Flags `transition: all` (when a transition duration > 0 is configured) or
 * missing transition duration when a transition is expected.
 * Recognizes transitions declared on direct children (e.g. `label.sphere-seg-option > span`).
 */
export function checkTransitionPolicy(style, options = {}) {
  const expectTransition = options.expectTransition ?? true;
  const own = evaluateSingleTransition(style);
  const children = resolveChildTransitionStyles(style, options).map(
    evaluateSingleTransition,
  );
  const hasTransition =
    own.hasTransition || children.some((child) => child.hasTransition);
  const usesTransitionAll =
    own.usesTransitionAll || children.some((child) => child.usesTransitionAll);
  const maxDurationMs = Math.max(
    own.maxDurationMs,
    ...children.map((child) => child.maxDurationMs),
  );

  const reasons = [];
  if (usesTransitionAll) reasons.push("transition-all");
  if (expectTransition && !hasTransition) reasons.push("missing-transition");

  return {
    ok: reasons.length === 0,
    reasons,
    hasTransition,
    usesTransitionAll,
    maxDurationMs,
    properties: own.properties,
  };
}

/**
 * Verifies `prefers-reduced-motion: reduce` suppresses transitions and animations.
 * Allows <= 1ms durations (such as `0.01ms` used to preserve transitionend events).
 */
export function checkReducedMotionSuppression(style) {
  const transitionProps = parseCsvList(style?.transitionProperty);
  const animationNames = parseCsvList(style?.animationName);
  const maxTransitionMs = maxDurationFromCsv(style?.transitionDuration);
  const maxAnimationMs = maxDurationFromCsv(style?.animationDuration);

  const activeTransition =
    transitionProps.some((prop) => prop !== "none") &&
    maxTransitionMs > REDUCED_MOTION_MAX_MS;
  const activeAnimation =
    animationNames.some((name) => name !== "none") &&
    maxAnimationMs > REDUCED_MOTION_MAX_MS;

  const reasons = [];
  if (activeTransition) reasons.push("reduced-motion-transition");
  if (activeAnimation) reasons.push("reduced-motion-animation");

  return {
    ok: reasons.length === 0,
    reasons,
    maxTransitionMs,
    maxAnimationMs,
  };
}

function normalizeClassList(meta) {
  if (Array.isArray(meta.classList)) {
    return meta.classList.map((cls) => String(cls).trim()).filter(Boolean);
  }
  if (typeof meta.className === "string") {
    return meta.className.split(/\s+/).filter(Boolean);
  }
  return [];
}

function isProseLink(meta, classes) {
  if (String(meta.tagName || "").toLowerCase() !== "a") return false;
  if (!meta.inProse) return false;
  return !classes.some((cls) => BLOCK_ACTION_CLASSES.has(cls));
}

function getTouchTargetExemption(meta = {}) {
  if (meta.isInlineProseLink) return "inline-prose-link";
  if (meta.isTagBadge) return "tag-badge";
  const classes = normalizeClassList(meta);
  if (classes.includes("talent-tag")) return "tag-badge";
  return isProseLink(meta, classes) ? "inline-prose-link" : null;
}

/**
 * Flags interactive controls below `44x44` on mobile viewports, with explicit
 * documented exemptions for inline prose links and `.talent-tag` badges.
 */
export function checkTouchTarget(rect, meta = {}) {
  const minSize = meta.minSize ?? MIN_TOUCH_TARGET_PX;
  const width = Number(rect?.width ?? 0);
  const height = Number(rect?.height ?? 0);
  const exemption = getTouchTargetExemption(meta);

  if (exemption) {
    return {
      ok: true,
      exempt: true,
      reason: exemption,
      width,
      height,
      minSize,
      shortfall: { width: 0, height: 0 },
    };
  }

  const widthOk = width >= minSize;
  const heightOk = height >= minSize;
  return {
    ok: widthOk && heightOk,
    exempt: false,
    reason: widthOk && heightOk ? null : "too-small",
    width,
    height,
    minSize,
    shortfall: {
      width: Math.max(0, minSize - width),
      height: Math.max(0, minSize - height),
    },
  };
}

/**
 * Flags `<input>` / `<select>` / `<textarea>` controls with computed
 * `font-size < 16` on mobile (iOS Safari auto-zoom guard).
 */
export function checkMobileInputFontSize(tagName, fontSizePx, inputType = "") {
  const tag = String(tagName ?? "").toLowerCase();
  const type = String(inputType ?? "").toLowerCase();

  if (tag !== "input" && tag !== "select" && tag !== "textarea") {
    return {
      ok: true,
      exempt: true,
      reason: "non-input",
      fontSizePx,
      minFontSizePx: MIN_MOBILE_INPUT_FONT_PX,
    };
  }

  if (tag === "input" && NON_ZOOM_INPUT_TYPES.has(type)) {
    return {
      ok: true,
      exempt: true,
      reason: "non-zoom-input-type",
      fontSizePx,
      minFontSizePx: MIN_MOBILE_INPUT_FONT_PX,
    };
  }

  const valid =
    Number.isFinite(fontSizePx) && fontSizePx >= MIN_MOBILE_INPUT_FONT_PX;
  return {
    ok: valid,
    exempt: false,
    reason: valid ? null : "ios-auto-zoom-font-size",
    fontSizePx,
    minFontSizePx: MIN_MOBILE_INPUT_FONT_PX,
  };
}

/**
 * Flags horizontal viewport overflow (`scrollWidth > clientWidth`).
 */
export function checkViewportOverflow(scrollWidth, clientWidth) {
  if (!Number.isFinite(scrollWidth) || !Number.isFinite(clientWidth)) {
    return { ok: false, overflowPx: 0, scrollWidth, clientWidth };
  }
  const overflowPx = Math.max(0, scrollWidth - clientWidth);
  return {
    ok: scrollWidth <= clientWidth,
    overflowPx,
    scrollWidth,
    clientWidth,
  };
}

/**
 * Flags visible interactive controls clipped off-screen horizontally or
 * overlapped by sticky header chrome.
 */
export function checkControlClipping(
  rect,
  viewportWidth,
  stickyTopBottom = 0,
  options = {},
) {
  const tolerance = options.tolerance ?? 0;
  const ignoreHorizontalClip = Boolean(options.insideHorizontalScroller);
  const clippedLeft = !ignoreHorizontalClip && rect.left < -tolerance;
  const clippedRight =
    !ignoreHorizontalClip && rect.right > viewportWidth + tolerance;
  const overlappedBySticky =
    !options.insideStickyHeader &&
    stickyTopBottom > 0 &&
    rect.bottom > tolerance &&
    rect.top < stickyTopBottom - tolerance;

  const reasons = [];
  if (clippedLeft) reasons.push("clipped-left");
  if (clippedRight) reasons.push("clipped-right");
  if (overlappedBySticky) reasons.push("sticky-overlap");

  return {
    ok: reasons.length === 0,
    reasons,
    clippedLeft,
    clippedRight,
    overlappedBySticky,
  };
}

function compareText(lhs, rhs) {
  return String(lhs ?? "").localeCompare(String(rhs ?? ""));
}

function sortFindings(findings) {
  return [...findings].sort(
    (a, b) =>
      compareText(a.route, b.route) ||
      compareText(a.viewport, b.viewport) ||
      compareText(a.severity, b.severity) ||
      compareText(a.category, b.category) ||
      compareText(a.selector, b.selector) ||
      compareText(a.message, b.message),
  );
}

function incrementCount(map, key) {
  const resolved = key || "unknown";
  map[resolved] = (map[resolved] ?? 0) + 1;
}

function formatRouteLine(route, entry) {
  const cats = Object.entries(entry.byCategory)
    .map(([cat, count]) => `${cat}=${count}`)
    .join(", ");
  return `  ${route}: ${entry.total} (${cats})`;
}

/**
 * Groups findings by route, category, and severity into a deterministic
 * JSON report and readable console summary.
 */
export function summarizeFindings(findings = []) {
  const sorted = sortFindings(findings);
  const bySeverity = {};
  const byCategory = {};
  const byRoute = {};

  for (const finding of sorted) {
    incrementCount(bySeverity, finding.severity);
    incrementCount(byCategory, finding.category);

    const routeKey = finding.route || "/";
    if (!byRoute[routeKey]) {
      byRoute[routeKey] = {
        total: 0,
        bySeverity: {},
        byCategory: {},
        findings: [],
      };
    }
    const bucket = byRoute[routeKey];
    bucket.total += 1;
    incrementCount(bucket.bySeverity, finding.severity);
    incrementCount(bucket.byCategory, finding.category);
    bucket.findings.push(finding);
  }

  const lines = [
    `UX Fuzzer Summary: ${sorted.length} finding(s) across ${Object.keys(byRoute).length} route(s)`,
  ];
  if (sorted.length === 0) {
    lines.push("  No UX fuzzer findings.");
  } else {
    const severityStr = Object.entries(bySeverity)
      .map(([k, v]) => `${k}=${v}`)
      .join(", ");
    lines.push(`  Severity: ${severityStr}`);
    for (const [route, entry] of Object.entries(byRoute)) {
      lines.push(formatRouteLine(route, entry));
    }
  }

  return {
    total: sorted.length,
    bySeverity,
    byCategory,
    byRoute,
    findings: sorted,
    text: lines.join("\n"),
  };
}

/**
 * Flags visible native `<select>` elements (excluding `.ts-hidden-select` and
 * TomSelect `.ts-hidden-accessible`) whose computed `appearance` is not `none`.
 */
export function checkNativeSelectAppearance(meta = {}) {
  const tag = String(meta.tagName ?? "").toLowerCase();
  if (tag !== "select") {
    return { ok: true, exempt: true, reason: "non-select", appearance: null };
  }
  const classes = normalizeClassList(meta);
  if (
    classes.includes("ts-hidden-select") ||
    classes.includes("ts-hidden-accessible")
  ) {
    return {
      ok: true,
      exempt: true,
      reason: "ts-hidden-select",
      appearance: null,
    };
  }
  const appearance = String(meta.appearance ?? "")
    .trim()
    .toLowerCase();
  const webkitAppearance = String(meta.webkitAppearance ?? "")
    .trim()
    .toLowerCase();
  const ok =
    appearance === "none" || (appearance === "" && webkitAppearance === "none");
  return {
    ok,
    exempt: false,
    reason: ok ? null : "native-select-arrow",
    appearance: appearance || webkitAppearance || "auto",
  };
}

/**
 * Flags `<svg><use href="#...">` references whose fragment target ID is absent
 * from the document's SVG symbol/element ID set.
 */
export function checkSvgUseTarget(href, definedIds) {
  const raw = String(href ?? "").trim();
  if (!raw) {
    return { ok: false, exempt: false, reason: "empty-href", targetId: null };
  }
  if (!raw.startsWith("#")) {
    return { ok: true, exempt: true, reason: "external-href", targetId: null };
  }
  const targetId = raw.slice(1);
  if (!targetId) {
    return {
      ok: false,
      exempt: false,
      reason: "empty-fragment",
      targetId: null,
    };
  }
  const hasSymbol =
    definedIds instanceof Set
      ? definedIds.has(targetId)
      : Array.isArray(definedIds)
        ? definedIds.includes(targetId)
        : false;
  return {
    ok: hasSymbol,
    exempt: false,
    reason: hasSymbol ? null : "broken-svg-use",
    targetId,
  };
}

function parseHexColor(trimmed) {
  const match = trimmed.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!match) return null;
  const hex = match[1];
  if (hex.length === 3 || hex.length === 4) {
    return {
      r: Number.parseInt(hex[0] + hex[0], 16),
      g: Number.parseInt(hex[1] + hex[1], 16),
      b: Number.parseInt(hex[2] + hex[2], 16),
      a: hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1,
    };
  }
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
    a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1,
  };
}

function parseAlphaToken(token) {
  if (token === undefined) return 1;
  const trimmed = String(token).trim();
  if (trimmed.endsWith("%")) {
    return Math.max(0, Math.min(1, Number.parseFloat(trimmed) / 100));
  }
  const val = Number.parseFloat(trimmed);
  return Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 1;
}

/**
 * Parses CSS `rgb()`, `rgba()`, `color(srgb ...)`, and hex color strings into `{ r, g, b, a }`.
 */
export function parseCssColor(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed || trimmed === "transparent") {
    return trimmed === "transparent" ? { r: 0, g: 0, b: 0, a: 0 } : null;
  }
  const hex = parseHexColor(trimmed);
  if (hex) return hex;

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.%]+))?\s*\)$/i,
  );
  if (rgbMatch) {
    return {
      r: Number.parseFloat(rgbMatch[1]),
      g: Number.parseFloat(rgbMatch[2]),
      b: Number.parseFloat(rgbMatch[3]),
      a: parseAlphaToken(rgbMatch[4]),
    };
  }

  const srgbMatch = trimmed.match(
    /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.%]+))?\s*\)$/i,
  );
  if (srgbMatch) {
    return {
      r: Number.parseFloat(srgbMatch[1]) * 255,
      g: Number.parseFloat(srgbMatch[2]) * 255,
      b: Number.parseFloat(srgbMatch[3]) * 255,
      a: parseAlphaToken(srgbMatch[4]),
    };
  }
  return null;
}

/**
 * Composites a foreground RGBA color (with optional extra element opacity) over an opaque background.
 */
export function compositeColor(fg, bg, opacity = 1) {
  const alpha = Math.max(0, Math.min(1, (fg?.a ?? 1) * opacity));
  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1,
  };
}

function linearizeChannel(channel255) {
  const s = Math.max(0, Math.min(1, channel255 / 255));
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * Computes WCAG 2.x relative luminance for an `{ r, g, b }` color.
 */
function relativeLuminance(rgb) {
  return (
    0.2126 * linearizeChannel(rgb.r) +
    0.7152 * linearizeChannel(rgb.g) +
    0.0722 * linearizeChannel(rgb.b)
  );
}

/**
 * Computes WCAG 2.x contrast ratio between two resolved `{ r, g, b }` colors.
 */
export function contrastRatio(lhs, rhs) {
  const l1 = relativeLuminance(lhs);
  const l2 = relativeLuminance(rhs);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Resolves a CSS ancestor background stack (innermost-first) over a fallback canvas color.
 */
export function resolveBackgroundStack(bgChain = [], fallback = "#131a2b") {
  let current = parseCssColor(fallback) ?? { r: 19, g: 26, b: 43, a: 1 };
  for (let i = bgChain.length - 1; i >= 0; i -= 1) {
    const layer = parseCssColor(bgChain[i]);
    if (layer && layer.a > 0) {
      current = compositeColor(layer, current);
    }
  }
  return current;
}

/**
 * Verifies dark-night contrast ratio (`>= 3.0` on controls, `>= 2.6` on placeholders).
 */
export function checkDarkModeContrast(fgInput, bgInput, options = {}) {
  const kind = options.kind === "placeholder" ? "placeholder" : "control";
  const minRatio =
    options.minRatio ??
    (kind === "placeholder"
      ? MIN_DARK_PLACEHOLDER_CONTRAST
      : MIN_DARK_CONTROL_CONTRAST);
  const fg = typeof fgInput === "string" ? parseCssColor(fgInput) : fgInput;
  const bg = Array.isArray(bgInput)
    ? resolveBackgroundStack(bgInput, options.fallbackBg)
    : typeof bgInput === "string"
      ? parseCssColor(bgInput)
      : bgInput;

  if (!fg || !bg) {
    return {
      ok: false,
      exempt: false,
      reason: "unparseable-color",
      ratio: 0,
      minRatio,
    };
  }

  const opacity = Number(options.opacity ?? 1);
  if (fg.a * opacity <= 0) {
    return {
      ok: true,
      exempt: true,
      reason: "transparent-foreground",
      ratio: null,
      minRatio,
    };
  }

  const resolvedFg = compositeColor(fg, bg, opacity);
  const ratio = contrastRatio(resolvedFg, bg);
  const ok = ratio >= minRatio;
  return {
    ok,
    exempt: false,
    reason: ok ? null : `low-contrast-${kind}`,
    ratio,
    minRatio,
  };
}

/**
 * Flags anchored headings (`h1..h6[id]`) whose `scroll-margin-top` is smaller
 * than the sticky header height (plus any sticky mobile outline clearance).
 */
export function checkAnchorScrollMargin(
  scrollMarginTopPx,
  stickyHeaderHeightPx,
  options = {},
) {
  const margin = Number(scrollMarginTopPx);
  const headerH = Math.max(0, Number(stickyHeaderHeightPx ?? 0));
  const extra = Math.max(0, Number(options.extraClearancePx ?? 0));
  const minClearancePx = headerH + extra;
  if (!Number.isFinite(margin) || !Number.isFinite(minClearancePx)) {
    return {
      ok: false,
      reason: "invalid-scroll-margin",
      scrollMarginTopPx: margin,
      minClearancePx,
      shortfallPx: minClearancePx,
    };
  }
  const ok = margin + 0.5 >= minClearancePx;
  return {
    ok,
    reason: ok ? null : "anchor-under-sticky-header",
    scrollMarginTopPx: margin,
    minClearancePx,
    shortfallPx: Math.max(0, minClearancePx - margin),
  };
}

function groupItemsIntoVisualRows(items) {
  const sorted = [...items].sort((a, b) => a.top - b.top || a.left - b.left);
  const rows = [];
  for (const item of sorted) {
    const itemMidY = item.top + item.height / 2;
    const targetRow = rows.find(
      (row) => itemMidY >= row.minTop && itemMidY <= row.maxBottom,
    );
    if (targetRow) {
      targetRow.items.push(item);
      targetRow.minTop = Math.min(targetRow.minTop, item.top);
      targetRow.maxBottom = Math.max(
        targetRow.maxBottom,
        item.top + item.height,
      );
    } else {
      rows.push({
        minTop: item.top,
        maxBottom: item.top + item.height,
        items: [item],
      });
    }
  }
  return rows;
}

/**
 * Flags sibling controls sitting on the same visual toolbar row whose rendered
 * heights differ by more than `maxDiffPx` (default `3px`).
 */
export function checkToolbarRowHeights(
  items = [],
  maxDiffPx = MAX_TOOLBAR_HEIGHT_DIFF_PX,
) {
  const valid = items.filter(
    (item) =>
      Number.isFinite(item?.height) &&
      Number.isFinite(item?.top) &&
      item.height > 0,
  );
  const rows = groupItemsIntoVisualRows(valid);
  const violations = [];
  for (const row of rows) {
    if (row.items.length < 2) continue;
    const heights = row.items.map((item) => item.height);
    const minHeight = Math.min(...heights);
    const maxHeight = Math.max(...heights);
    const diffPx = maxHeight - minHeight;
    if (diffPx > maxDiffPx + 0.05) {
      violations.push({
        diffPx,
        minHeight,
        maxHeight,
        selectors: row.items.map((item) => item.selector || "control"),
      });
    }
  }
  return {
    ok: violations.length === 0,
    maxDiffPx,
    rowsChecked: rows.filter((r) => r.items.length >= 2).length,
    violations,
  };
}

function measureAxisDrift(values) {
  if (values.length < 2) return 0;
  return Math.max(...values) - Math.min(...values);
}

/**
 * Verifies cross-tab banner vertical alignment (`/power/`, `/might/`, `/guile/`,
 * `/champions/`): breadcrumb and `<h1>` top coordinates must match within `maxDriftPx` (1px).
 */
export function checkCrossTabBannerDrift(
  samples = [],
  maxDriftPx = MAX_BANNER_DRIFT_PX,
) {
  if (samples.length < 2) {
    return {
      ok: false,
      reasons: ["insufficient-banner-samples"],
      breadcrumbDriftPx: 0,
      h1DriftPx: 0,
      maxDriftPx,
    };
  }
  const bcTops = samples.map((s) => s.breadcrumbTop);
  const h1Tops = samples.map((s) => s.h1Top);
  if (
    bcTops.some((v) => !Number.isFinite(v)) ||
    h1Tops.some((v) => !Number.isFinite(v))
  ) {
    return {
      ok: false,
      reasons: ["missing-banner-elements"],
      breadcrumbDriftPx: Number.POSITIVE_INFINITY,
      h1DriftPx: Number.POSITIVE_INFINITY,
      maxDriftPx,
    };
  }

  const breadcrumbDriftPx = measureAxisDrift(bcTops);
  const h1DriftPx = measureAxisDrift(h1Tops);
  const reasons = [];
  if (breadcrumbDriftPx > maxDriftPx + 0.05) {
    reasons.push("breadcrumb-y-drift");
  }
  if (h1DriftPx > maxDriftPx + 0.05) {
    reasons.push("h1-y-drift");
  }
  return {
    ok: reasons.length === 0,
    reasons,
    breadcrumbDriftPx,
    h1DriftPx,
    maxDriftPx,
  };
}

function rgbDistance(data, idx, bg) {
  const dr = data[idx] - bg[0];
  const dg = data[idx + 1] - bg[1];
  const db = data[idx + 2] - bg[2];
  return Math.hypot(dr, dg, db);
}

function isInsideButtonMask(x, y, cx, cy, maxR, isCircle) {
  if (!isCircle) return true;
  return Math.hypot(x - cx, y - cy) <= maxR;
}

function scanPaintedInkBounds(rgbaPixels, width, height, params) {
  const { inset, cx, cy, maxR, isCircle, bg, threshold } = params;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = -1;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = -1;
  let inkPixelCount = 0;

  for (let y = inset; y < height - inset; y += 1) {
    for (let x = inset; x < width - inset; x += 1) {
      if (!isInsideButtonMask(x, y, cx, cy, maxR, isCircle)) continue;
      const idx = (y * width + x) * 4;
      if (rgbDistance(rgbaPixels, idx, bg) <= threshold) continue;
      inkPixelCount += 1;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return { minX, maxX, minY, maxY, inkPixelCount };
}

/**
 * Checks painted-ink centering inside an icon-only button's RGBA pixel buffer.
 * Supports circular buttons (`isCircle: true`) so rounded borders and drop shadows
 * outside the interior circle do not skew the icon's painted bounding box.
 */
export function checkPaintedInkCentering(
  rgbaPixels,
  width,
  height,
  options = {},
) {
  const w = Math.floor(Number(width));
  const h = Math.floor(Number(height));
  if (!rgbaPixels || w <= 4 || h <= 4) {
    return {
      ok: false,
      reason: "invalid-image",
      dx: Number.POSITIVE_INFINITY,
      dy: Number.POSITIVE_INFINITY,
      inkPixelCount: 0,
    };
  }
  const inset = Math.max(1, Math.floor(options.insetPx ?? 2));
  const maxOffsetPx = options.maxOffsetPx ?? MAX_ICON_INK_OFFSET_PX;
  const threshold = options.threshold ?? 14;
  const isCircle = Boolean(options.isCircle);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const maxR = Math.min(cx, cy) - inset;

  const sIdx = (inset * w + Math.round(cx)) * 4;
  const bg = options.bgRgb ?? [
    rgbaPixels[sIdx],
    rgbaPixels[sIdx + 1],
    rgbaPixels[sIdx + 2],
  ];

  const { minX, maxX, minY, maxY, inkPixelCount } = scanPaintedInkBounds(
    rgbaPixels,
    w,
    h,
    { inset, cx, cy, maxR, isCircle, bg, threshold },
  );

  if (inkPixelCount === 0) {
    return {
      ok: false,
      reason: "no-painted-ink",
      dx: Number.POSITIVE_INFINITY,
      dy: Number.POSITIVE_INFINITY,
      inkPixelCount: 0,
    };
  }

  const inkCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const boxCenter = { x: cx, y: cy };
  const dx = Math.abs(inkCenter.x - boxCenter.x);
  const dy = Math.abs(inkCenter.y - boxCenter.y);
  const ok = dx <= maxOffsetPx + 0.05 && dy <= maxOffsetPx + 0.05;

  return {
    ok,
    reason: ok ? null : "icon-off-center",
    dx,
    dy,
    maxOffsetPx,
    inkPixelCount,
    inkBounds: { minX, maxX, minY, maxY },
    inkCenter,
    boxCenter,
  };
}

/**
 * Extracts sorted warning counts by category from a `summarizeFindings()` result.
 */
export function collectWarningCounts(summary = {}) {
  const counts = {};
  if (Array.isArray(summary.findings)) {
    for (const f of summary.findings) {
      if (f?.severity === "warn") {
        incrementCount(counts, f.category);
      }
    }
  } else if (summary.byCategory && typeof summary.byCategory === "object") {
    for (const [cat, count] of Object.entries(summary.byCategory)) {
      if (Number.isFinite(count) && count > 0) counts[cat] = count;
    }
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([a], [b]) => compareText(a, b)),
  );
}

/**
 * Build a stable UI-component signature for unique warning ratcheting.
 * Groups repeated instances of the same component selector on a route+viewport
 * so benign content additions (e.g. more hub links or table rows) do not trip
 * the ceiling, while new small controls or newly regressed routes do.
 */
function uniqueWarningSignature(finding) {
  const viewport = String(finding?.viewport ?? "");
  const route = String(finding?.route ?? "");
  const selector = String(finding?.selector ?? "");
  return `${viewport}|${route}|${selector}`;
}

/**
 * Extracts sorted unique `(viewport, route, selector)` warning counts by category.
 */
export function collectUniqueWarningCounts(summary = {}) {
  const buckets = new Map();
  if (Array.isArray(summary.findings)) {
    for (const f of summary.findings) {
      if (f?.severity !== "warn") continue;
      const cat = f.category || "unknown";
      const set = buckets.get(cat) ?? new Set();
      set.add(uniqueWarningSignature(f));
      buckets.set(cat, set);
    }
  } else if (
    summary.uniqueByCategory &&
    typeof summary.uniqueByCategory === "object"
  ) {
    for (const [cat, count] of Object.entries(summary.uniqueByCategory)) {
      if (Number.isFinite(count) && count > 0) {
        const set = new Set();
        for (let i = 0; i < count; i += 1) set.add(String(i));
        buckets.set(cat, set);
      }
    }
  }
  return Object.fromEntries(
    [...buckets.entries()]
      .sort(([a], [b]) => compareText(a, b))
      .map(([cat, set]) => [cat, set.size]),
  );
}

/**
 * Evaluates a single warning category map against its ceiling map.
 */
function compareBudgetMap(label, counts, ceilings, violations, reductions) {
  const allCategories = new Set([
    ...Object.keys(ceilings),
    ...Object.keys(counts),
  ]);
  for (const cat of [...allCategories].sort(compareText)) {
    const current = counts[cat] ?? 0;
    const ceiling = ceilings[cat] ?? 0;
    if (current > ceiling) {
      violations.push(
        `${label} category "${cat}" exceeded budget: ${current} > ${ceiling}`,
      );
    } else if (current < ceiling) {
      reductions.push(
        `${label} category "${cat}" can be tightened: ${current} < ${ceiling}`,
      );
    }
  }
}

/**
 * Evaluates UX fuzzer results against the zero-error rule and `ux-fuzzer-budget.json`
 * warning ceilings.
 *
 * Categories listed under `budget.uniqueWarnings` are ratcheted by unique
 * `(viewport, route, selector)` signature count (resilient to benign content
 * additions); all other warning categories use raw occurrence counts in
 * `budget.warnings`.
 */
export function evaluateUxFuzzerBudget(summary = {}, budget = {}) {
  const errorCount = summary?.bySeverity?.error ?? 0;
  const rawCounts = collectWarningCounts(summary);
  const allUniqueCounts = collectUniqueWarningCounts(summary);
  const uniqueCeilings = budget?.uniqueWarnings ?? {};
  const uniqueCategorySet = new Set(Object.keys(uniqueCeilings));

  const warningCounts = {};
  const uniqueWarningCounts = {};
  for (const [cat, count] of Object.entries(rawCounts)) {
    if (uniqueCategorySet.has(cat)) {
      uniqueWarningCounts[cat] = allUniqueCounts[cat] ?? 0;
    } else {
      warningCounts[cat] = count;
    }
  }

  const violations = [];
  const reductions = [];

  if (errorCount > 0) {
    violations.push(`UX fuzzer errors must be 0 (found ${errorCount})`);
  }

  compareBudgetMap(
    "Warning",
    warningCounts,
    budget?.warnings ?? {},
    violations,
    reductions,
  );
  if (uniqueCategorySet.size > 0) {
    compareBudgetMap(
      "Unique warning",
      uniqueWarningCounts,
      uniqueCeilings,
      violations,
      reductions,
    );
  }

  return {
    passed: violations.length === 0,
    errorCount,
    warningCounts,
    uniqueWarningCounts,
    violations,
    reductions,
  };
}

function parseRadiusToken(raw) {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  }
  if (typeof raw !== "string") return 0;
  let maxVal = 0;
  for (const part of raw.trim().split(/\s+/)) {
    if (!part) continue;
    const parsed = Number.parseFloat(part);
    if (Number.isFinite(parsed)) {
      maxVal = Math.max(maxVal, parsed);
    }
  }
  return maxVal;
}

function resolveMaxCornerRadius(borderRadiusPx) {
  if (Array.isArray(borderRadiusPx)) {
    return Math.max(0, ...borderRadiusPx.map(parseRadiusToken));
  }
  if (borderRadiusPx && typeof borderRadiusPx === "object") {
    const corners = [
      borderRadiusPx.borderTopLeftRadius ?? borderRadiusPx.topLeft ?? 0,
      borderRadiusPx.borderTopRightRadius ?? borderRadiusPx.topRight ?? 0,
      borderRadiusPx.borderBottomRightRadius ?? borderRadiusPx.bottomRight ?? 0,
      borderRadiusPx.borderBottomLeftRadius ?? borderRadiusPx.bottomLeft ?? 0,
    ];
    return Math.max(0, ...corners.map(parseRadiusToken));
  }
  return parseRadiusToken(borderRadiusPx);
}

function getPillControlExemption(width, height, meta) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return "non-visible";
  }
  const tag = String(meta?.tagName ?? "")
    .trim()
    .toLowerCase();
  const inputType = String(meta?.inputType ?? "")
    .trim()
    .toLowerCase();
  const role = String(meta?.role ?? "")
    .trim()
    .toLowerCase();

  if (tag === "input" && PILL_EXEMPT_INPUT_TYPES.has(inputType)) {
    return "checkbox-or-radio";
  }
  if (tag && !PILL_CONTROL_TAGS.has(tag) && !PILL_CONTROL_ROLES.has(role)) {
    return "non-control";
  }
  if (!(width > height * PILL_ASPECT_RATIO)) {
    return "square-or-circle";
  }
  return null;
}

/**
 * Flags visible rectangular interactive controls (`width > height * 1.25`) whose
 * computed corner radius forms a pill silhouette (`maxCornerRadius >= min(height / 2 - 1, 14)`).
 */
export function checkNoPillShapedControl(rect, borderRadiusPx, meta = {}) {
  const width = Number(rect?.width ?? 0);
  const height = Number(rect?.height ?? 0);
  const maxCornerRadius = resolveMaxCornerRadius(borderRadiusPx);
  const threshold = Math.min(height / 2 - 1, PILL_MAX_RADIUS_PX);
  const exemption = getPillControlExemption(width, height, meta);

  if (exemption) {
    return {
      ok: true,
      exempt: true,
      reason: exemption,
      width,
      height,
      maxCornerRadius,
      threshold,
    };
  }

  const isPill = maxCornerRadius > 0 && maxCornerRadius >= threshold;
  return {
    ok: !isPill,
    exempt: false,
    reason: isPill ? "pill-shaped-control" : null,
    width,
    height,
    maxCornerRadius,
    threshold,
  };
}
