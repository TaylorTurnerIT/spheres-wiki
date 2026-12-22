import { encodeCompactSearchManifest } from "@spheres-wiki/core/lib/searchManifest";
import { buildSearchManifest } from "@/spheres/lib/searchManifest";

export const GET = async () => {
  const manifest = await buildSearchManifest();
  const compact = encodeCompactSearchManifest(manifest);
  return new Response(JSON.stringify(compact), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
