import {
  sphereIcons,
  vectorSphereIcons,
} from "@spheres-wiki/spheres/lib/sphereIconAssets";
import {
  buildSearchManifest,
  type ManifestEntry,
} from "@/spheres/lib/searchManifest";
import { SPHERES_QUICK_MANIFEST_TYPES } from "@/spheres/searchConfig";

const QUICK_MANIFEST_TYPES = SPHERES_QUICK_MANIFEST_TYPES;

const classImageModules = import.meta.glob<{ default: { src: string } }>(
  "../../assets/class-images/*.png",
  { eager: true },
);

const classImages: Record<string, string> = Object.fromEntries(
  Object.entries(classImageModules)
    .map(([filePath, mod]) => [
      filePath.split("/").pop()?.split(".")[0] ?? "",
      mod.default.src,
    ])
    .filter(([slug]) => Boolean(slug)),
);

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
  entries: ManifestEntry[];
  sphereIcons: Record<string, { src: string; inset?: boolean }>;
  vectorIcons: string[];
  classImages: Record<string, string>;
}

export const GET = async () => {
  const fullManifest = await buildSearchManifest();
  const payload: QuickSearchManifestPayload = {
    entries: fullManifest
      .filter((entry) => QUICK_MANIFEST_TYPES.has(entry.type))
      .map(({ summary: _summary, book: _book, ...rest }) => rest),
    sphereIcons: compactSphereIcons,
    vectorIcons: fallbackVectorIcons,
    classImages,
  };
  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
