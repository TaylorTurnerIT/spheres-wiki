import fs from "node:fs";
import path from "node:path";
import { Window } from "happy-dom";

function checkNativeImage(image, label) {
  const loading = image.getAttribute("loading");
  const eagerHeading = loading === "eager" && image.closest("h1");
  if (loading !== "lazy" && !eagerHeading) {
    throw new Error(`${label} images must be lazy except for the page heading`);
  }
  if (
    !(
      Number(image.getAttribute("width")) > 0 &&
      Number(image.getAttribute("height")) > 0
    )
  ) {
    throw new Error(`${label} images must reserve their intrinsic dimensions`);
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
