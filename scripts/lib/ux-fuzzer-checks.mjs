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
