import { getImage } from "astro:assets";
import { sphereIconModules } from "virtual:spheres/icons";
import spriteSource from "../components/SpheresSvgSprite.astro?raw";

const originals = sphereIconModules;

// Per-asset framing from the previous SVG viewBoxes; these illustrations fill
// the frame while the other originals retain their one-unit inset.
const fullBleedArtwork = new Set([
  "artifice",
  "bluster",
  "body-control",
  "communication",
  "faction",
  "herbalism",
  "infiltration",
  "investigation",
  "navigation",
  "performance",
  "spellhacking",
  "study",
  "subterfuge",
  "survivalism",
  "vocation",
]);

export const vectorSphereIcons = Array.from(
  spriteSource.matchAll(/<symbol\s+id="si-([^"]+)"/g),
  (match) => match[1],
);

// Resolve 2x images once per build: 180px for 90px SphereBadges and 64px for
// 22-32px RefCard, Dual-Sphere, and quick-search icons.
export const sphereIcons = Object.fromEntries(
  await Promise.all(
    Object.entries(originals).map(async ([path, src]) => {
      const [image, smImage] = await Promise.all([
        getImage({
          src,
          width: Math.min(180, src.width),
          format: "webp",
          quality: 80,
        }),
        getImage({
          src,
          width: Math.min(64, src.width),
          format: "webp",
          quality: 80,
        }),
      ]);
      const name = path
        .slice(path.lastIndexOf("/") + 1)
        .replace(/\.[^.]+$/, "")
        .replaceAll("_", "-");
      return [
        name,
        {
          src: image.src,
          width: image.attributes.width,
          height: image.attributes.height,
          sm: {
            src: smImage.src,
            width: smImage.attributes.width,
            height: smImage.attributes.height,
          },
          inset: !fullBleedArtwork.has(name),
        },
      ];
    }),
  ),
);
