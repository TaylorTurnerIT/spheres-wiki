// Pure browser- and CLI-safe color-science math library (zero external dependencies).
// Covers sRGB/linear conversions, CSS sRGB mixing, WCAG 2.1 contrast,
// Bjorn Ottosson OKLab/OKLCH, CIE Lab + CIEDE2000, APCA 0.0.98G-4g,
// and Machado 2009 color-vision-deficiency (CVD) simulation.

export type RgbTuple = [number, number, number];
export type LabTuple = [number, number, number];

export interface OklchColor {
  L: number;
  C: number;
  H: number;
}

export type CvdType = "protanopia" | "deuteranopia" | "tritanopia";
type CvdRow = readonly [number, number, number];
type CvdMatrix = readonly [CvdRow, CvdRow, CvdRow];

const DEG_TO_RAD = Math.PI / 180;
const POW25_7 = 25 ** 7;

/**
 * Machado et al. (2009) severity-1.0 dichromacy matrices applied in linear RGB.
 */
export const CVD_MATRICES: Record<CvdType, CvdMatrix> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

/**
 * Parse a 3-digit (#rgb) or 6-digit (#rrggbb) hex string into [r, g, b] in 0..255.
 */
export function parseHex(hex: string): RgbTuple {
  if (typeof hex !== "string") {
    throw new Error(`Invalid hex color: ${String(hex)}`);
  }
  const trimmed = hex.trim();
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const raw = trimmed.slice(1);
  const full = raw.length === 3 ? raw.replace(/./g, "$&$&") : raw;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

/**
 * Format an [r, g, b] triplet (0..255) as a lowercase #rrggbb hex string.
 */
export function formatHex(rgb: readonly [number, number, number]): string {
  return `#${rgb
    .map((v) => clampByte(v).toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * Convert an 8-bit sRGB channel (0..255) to linear-light sRGB (0..1).
 */
export function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Convert a linear-light sRGB channel (0..1) to an 8-bit sRGB channel (0..255).
 */
export function linearToSrgb(v: number): number {
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
}

/**
 * Linearly interpolate two sRGB colors matching CSS `color-mix(in srgb, a share, b (1 - share))`.
 */
export function mixSrgb(
  a: readonly [number, number, number],
  share: number,
  b: readonly [number, number, number],
): RgbTuple {
  const otherShare = 1 - share;
  return [
    a[0] * share + b[0] * otherShare,
    a[1] * share + b[1] * otherShare,
    a[2] * share + b[2] * otherShare,
  ];
}

/**
 * WCAG 2.1 relative luminance for an [r, g, b] sRGB triplet.
 */
export function relativeLuminance(
  rgb: readonly [number, number, number],
): number {
  return (
    0.2126 * srgbToLinear(rgb[0]) +
    0.7152 * srgbToLinear(rgb[1]) +
    0.0722 * srgbToLinear(rgb[2])
  );
}

/**
 * WCAG 2.1 contrast ratio between two sRGB colors (range 1..21).
 */
export function wcagContrast(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const lumA = relativeLuminance(a);
  const lumB = relativeLuminance(b);
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Convert sRGB [r, g, b] to OKLCH { L, C, H } using Bjorn Ottosson's exact matrices.
 */
export function rgbToOklch(rgb: readonly [number, number, number]): OklchColor {
  const r = srgbToLinear(rgb[0]);
  const g = srgbToLinear(rgb[1]);
  const b = srgbToLinear(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  const H = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { L, C, H };
}

/**
 * Convert OKLCH (L, C, H) to rounded sRGB [r, g, b].
 * Returns null if any linear channel falls outside [-1e-4, 1.0001].
 */
export function oklchToRgb(L: number, C: number, H: number): RgbTuple | null {
  const rad = H * DEG_TO_RAD;
  const a = C * Math.cos(rad);
  const b = C * Math.sin(rad);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  if (
    rLin < -1e-4 ||
    rLin > 1.0001 ||
    gLin < -1e-4 ||
    gLin > 1.0001 ||
    bLin < -1e-4 ||
    bLin > 1.0001
  ) {
    return null;
  }
  return [
    Math.round(linearToSrgb(clamp01(rLin))),
    Math.round(linearToSrgb(clamp01(gLin))),
    Math.round(linearToSrgb(clamp01(bLin))),
  ];
}

function xyzToLabComponent(t: number): number {
  return t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
}

/**
 * Convert sRGB [r, g, b] to CIE L*a*b* (D65) [L, a, b].
 */
export function rgbToLab(rgb: readonly [number, number, number]): LabTuple {
  const r = srgbToLinear(rgb[0]);
  const g = srgbToLinear(rgb[1]);
  const b = srgbToLinear(rgb[2]);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const fx = xyzToLabComponent(x);
  const fy = xyzToLabComponent(y);
  const fz = xyzToLabComponent(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labHueDeg(b: number, a: number): number {
  if (a === 0 && b === 0) return 0;
  return (Math.atan2(b, a) / DEG_TO_RAD + 360) % 360;
}

function deltaHuePrime(h1: number, h2: number, cProd: number): number {
  if (cProd === 0) return 0;
  const diff = h2 - h1;
  if (diff > 180) return diff - 360;
  if (diff < -180) return diff + 360;
  return diff;
}

function meanHuePrime(h1: number, h2: number, cProd: number): number {
  const sum = h1 + h2;
  if (cProd === 0) return sum;
  if (Math.abs(h1 - h2) <= 180) return sum / 2;
  return sum < 360 ? (sum + 360) / 2 : (sum - 360) / 2;
}

/**
 * CIEDE2000 perceptual color difference between two CIE L*a*b* triplets.
 */
export function deltaE2000(
  lab1: readonly [number, number, number],
  lab2: readonly [number, number, number],
): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const cBar7 = cBar ** 7;
  const gFactor = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + POW25_7)));
  const a1Prime = (1 + gFactor) * a1;
  const a2Prime = (1 + gFactor) * a2;
  const c1Prime = Math.hypot(a1Prime, b1);
  const c2Prime = Math.hypot(a2Prime, b2);
  const cProd = c1Prime * c2Prime;
  const h1Prime = labHueDeg(b1, a1Prime);
  const h2Prime = labHueDeg(b2, a2Prime);

  const dL = L2 - L1;
  const dC = c2Prime - c1Prime;
  const dh = deltaHuePrime(h1Prime, h2Prime, cProd);
  const dH = 2 * Math.sqrt(cProd) * Math.sin((dh / 2) * DEG_TO_RAD);

  const lMean = (L1 + L2) / 2;
  const cMean = (c1Prime + c2Prime) / 2;
  const hMean = meanHuePrime(h1Prime, h2Prime, cProd);

  const tFactor =
    1 -
    0.17 * Math.cos((hMean - 30) * DEG_TO_RAD) +
    0.24 * Math.cos(2 * hMean * DEG_TO_RAD) +
    0.32 * Math.cos((3 * hMean + 6) * DEG_TO_RAD) -
    0.2 * Math.cos((4 * hMean - 63) * DEG_TO_RAD);
  const dTheta = 30 * Math.exp(-(((hMean - 275) / 25) ** 2));
  const cMean7 = cMean ** 7;
  const rC = 2 * Math.sqrt(cMean7 / (cMean7 + POW25_7));
  const lDiff = lMean - 50;
  const sL = 1 + (0.015 * lDiff * lDiff) / Math.sqrt(20 + lDiff * lDiff);
  const sC = 1 + 0.045 * cMean;
  const sH = 1 + 0.015 * cMean * tFactor;
  const rT = -Math.sin(2 * dTheta * DEG_TO_RAD) * rC;

  const termL = dL / sL;
  const termC = dC / sC;
  const termH = dH / sH;
  return Math.sqrt(
    termL * termL + termC * termC + termH * termH + rT * termC * termH,
  );
}

const APCA_BLK_CLAMP = 1414 / 1000;

/**
 * APCA 0.0.98G-4g luminance Y with black soft-clamp.
 */
export function apcaLuminance(rgb: readonly [number, number, number]): number {
  const y =
    0.2126729 * (rgb[0] / 255) ** 2.4 +
    0.7151522 * (rgb[1] / 255) ** 2.4 +
    0.072175 * (rgb[2] / 255) ** 2.4;
  return y < 0.022 ? y + (0.022 - y) ** APCA_BLK_CLAMP : y;
}

function scaleApcaDarkOnLight(bgY: number, txtY: number): number {
  const sapc = (bgY ** 0.56 - txtY ** 0.57) * 1.14;
  return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
}

function scaleApcaLightOnDark(bgY: number, txtY: number): number {
  const sapc = (bgY ** 0.65 - txtY ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
}

/**
 * APCA 0.0.98G-4g signed lightness contrast (Lc).
 * Positive for dark text on light background, negative for light text on dark background.
 */
export function apcaContrast(
  textRgb: readonly [number, number, number],
  bgRgb: readonly [number, number, number],
): number {
  const txtY = apcaLuminance(textRgb);
  const bgY = apcaLuminance(bgRgb);
  if (Math.abs(bgY - txtY) < 0.0005) return 0;
  return bgY > txtY
    ? scaleApcaDarkOnLight(bgY, txtY)
    : scaleApcaLightOnDark(bgY, txtY);
}

/**
 * Simulate Machado 2009 severity-1.0 color vision deficiency in linear RGB.
 */
export function simulateCvd(
  rgb: readonly [number, number, number],
  type: CvdType,
): RgbTuple {
  const matrix = CVD_MATRICES[type];
  if (!matrix) {
    throw new Error(`Unknown CVD type: ${String(type)}`);
  }
  const linear: RgbTuple = [
    srgbToLinear(rgb[0]),
    srgbToLinear(rgb[1]),
    srgbToLinear(rgb[2]),
  ];
  return [
    linearToSrgb(
      clamp01(
        matrix[0][0] * linear[0] +
          matrix[0][1] * linear[1] +
          matrix[0][2] * linear[2],
      ),
    ),
    linearToSrgb(
      clamp01(
        matrix[1][0] * linear[0] +
          matrix[1][1] * linear[1] +
          matrix[1][2] * linear[2],
      ),
    ),
    linearToSrgb(
      clamp01(
        matrix[2][0] * linear[0] +
          matrix[2][1] * linear[1] +
          matrix[2][2] * linear[2],
      ),
    ),
  ];
}

/**
 * Shortest circular arc between two hue angles in degrees, within [0, 180].
 */
export function hueDistance(a: number, b: number): number {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180);
}
