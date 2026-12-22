import { getImage } from "astro:assets";
import {
  encodeQuickManifestEntries,
  type QuickManifestTuple,
} from "@spheres-wiki/core/lib/searchManifest";
import {
  sphereIcons,
  vectorSphereIcons,
} from "@spheres-wiki/spheres/lib/sphereIconAssets";
import type { ImageMetadata } from "astro";
import { buildSearchManifest } from "@/spheres/lib/searchManifest";
import { SPHERES_QUICK_MANIFEST_TYPES } from "@/spheres/searchConfig";

const QUICK_MANIFEST_TYPES = SPHERES_QUICK_MANIFEST_TYPES;

const classImageModules = import.meta.glob<{ default: ImageMetadata }>(
  "../../assets/class-images/*.png",
  { eager: true },
);

let optimizedClassImagesPromise: Promise<Record<string, string>> | null = null;

function getOptimizedClassImages(): Promise<Record<string, string>> {
  optimizedClassImagesPromise ??= Promise.all(
    Object.entries(classImageModules)
      .map(
        ([filePath, mod]) =>
          [
            filePath.split("/").pop()?.split(".")[0] ?? "",
            mod.default,
          ] as const,
      )
      .filter(([slug]) => Boolean(slug))
      .map(async ([slug, src]) => {
        const optimized = await getImage({
          src,
          width: Math.min(64, src.width),
          height: Math.min(64, src.height),
          fit: "inside",
          format: "webp",
          quality: 80,
        });
        return [slug, optimized.src] as const;
      }),
  ).then((entries) => Object.fromEntries(entries));
  return optimizedClassImagesPromise;
}

const compactSphereIcons: Record<string, { src: string; inset?: boolean }> =
  Object.fromEntries(
    Object.entries(
      sphereIcons as Record<
        string,
        { src: string; sm?: { src: string }; inset?: boolean }
      >,
    ).map(([name, icon]) => {
      const iconSrc = icon.sm?.src ?? icon.src;
      return [
        name,
        icon.inset ? { src: iconSrc, inset: true } : { src: iconSrc },
      ];
    }),
  );

const fallbackVectorIcons = vectorSphereIcons.filter(
  (name) => !Object.hasOwn(compactSphereIcons, name),
);

interface QuickSearchManifestPayload {
  v: 2;
  s: string[];
  entries: QuickManifestTuple[];
  sphereIcons: Record<string, { src: string; inset?: boolean }>;
  vectorIcons: string[];
  classImages: Record<string, string>;
}

export const GET = async () => {
  const [fullManifest, classImages] = await Promise.all([
    buildSearchManifest(),
    getOptimizedClassImages(),
  ]);
  const quickEntries = fullManifest
    .filter((entry) => QUICK_MANIFEST_TYPES.has(entry.type))
    .map(({ summary: _summary, book: _book, ...rest }) => rest);
  const packed = encodeQuickManifestEntries(quickEntries);
  const payload: QuickSearchManifestPayload = {
    v: 2,
    s: packed.s,
    entries: packed.entries,
    sphereIcons: compactSphereIcons,
    vectorIcons: fallbackVectorIcons,
    classImages,
  };
  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
