import fs from "node:fs";
import path from "node:path";
import { Window } from "happy-dom";

const ABOVE_THE_FOLD_EAGER_SELECTOR = "h1, .sphere-badge-grid, .sphere-cols";
const COMPACT_SPHERE_ICON_MAX_WIDTH = 64;

function checkNativeImage(image, label) {
  const loading = image.getAttribute("loading");
  const decoding = image.getAttribute("decoding");
  const inAboveFoldContainer = Boolean(
    image.closest(ABOVE_THE_FOLD_EAGER_SELECTOR),
  );
  const eagerAllowed = loading === "eager" && inAboveFoldContainer;
  if (loading !== "lazy" && !eagerAllowed) {
    throw new Error(
      `${label} images must be lazy except inside the page heading or above-the-fold sphere grids`,
    );
  }
  if (loading === "eager" && decoding === "async") {
    throw new Error(
      `${label} eager images must not use decoding="async" (prevents post-paint pop-in)`,
    );
  }
  const width = Number(image.getAttribute("width"));
  const height = Number(image.getAttribute("height"));
  if (!(width > 0 && height > 0)) {
    throw new Error(`${label} images must reserve their intrinsic dimensions`);
  }
  if (image.closest(".sphere-cols") && width > COMPACT_SPHERE_ICON_MAX_WIDTH) {
    throw new Error(
      `${label} compact ref-card icons must use <= ${COMPACT_SPHERE_ICON_MAX_WIDTH}px variants (found ${width}px)`,
    );
  }
}

/**
 * Parameterized icon/artwork payload verifier over built HTML and `distDir` (Gate C5).
 *
 * @public
 * @param {string} html
 * @param {string} distDir
 * @param {{
 *   label?: string;
 *   spriteSelector?: string;
 *   templateSelector?: string;
 *   imageSelector?: string;
 *   assetPrefix?: string;
 *   allowEmpty?: boolean;
 * }} [options]
 */
export function verifyImagePayloads(html, distDir, options = {}) {
  const label = options.label ?? "Icon";
  const spriteSelector = options.spriteSelector ?? "[data-sphere-sprite] image";
  const templateSelector =
    options.templateSelector ?? "template[data-sphere-icon-template]";
  const imageSelector = options.imageSelector ?? "img[data-sphere-image]";
  const assetPrefix = options.assetPrefix ?? "/_astro/";

  const window = new Window({
    settings: {
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
      disableIframePageLoading: true,
    },
  });
  window.document.body.innerHTML = html;
  const document = window.document;
  if (spriteSelector && document.querySelector(spriteSelector)) {
    window.close();
    throw new Error(`${label} sprite must not contain eager SVG raster images`);
  }

  const templates = templateSelector
    ? [...document.querySelectorAll(templateSelector)]
    : [];
  const icons = [
    ...document.querySelectorAll(imageSelector),
    ...templates.flatMap((template) => [
      ...template.content.querySelectorAll(imageSelector),
    ]),
  ];

  const sources = new Set();
  try {
    for (const icon of icons) {
      checkNativeImage(icon, label);
      sources.add(icon.getAttribute("src"));
    }
  } finally {
    window.close();
  }

  if (sources.size === 0 && !options.allowEmpty) {
    throw new Error(`${label} templates contain no images`);
  }

  const resolvedDist = path.resolve(distDir);
  const images = [...sources].map((source) => {
    if (!source?.startsWith(assetPrefix)) {
      throw new Error(`${label} image must use a local built asset: ${source}`);
    }
    const asset = path.resolve(distDir, source.slice(1));
    if (!asset.startsWith(`${resolvedDist}/`)) {
      throw new Error(`${label} image escapes dist: ${source}`);
    }
    return { source, bytes: fs.statSync(asset).size };
  });

  return {
    images,
    count: images.length,
    bytes: images.reduce((total, image) => total + image.bytes, 0),
  };
}

/** Measure the optimized Spheres raster URLs emitted by native images and inert templates. */
export function measureSphereImages(html, distDir) {
  return verifyImagePayloads(html, distDir, {
    label: "Sphere",
    spriteSelector: "[data-sphere-sprite] image",
    templateSelector: "template[data-sphere-icon-template]",
    imageSelector: "img[data-sphere-image]",
    assetPrefix: "/_astro/",
    allowEmpty: false,
  });
}
