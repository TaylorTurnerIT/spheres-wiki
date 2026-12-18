import { SEARCH_SUMMARY_SHARD_SIZE } from "@spheres-wiki/core/lib/searchManifestDecoder";
import { buildSearchManifest } from "@/spheres/lib/searchManifest";

export async function getStaticPaths() {
  const manifest = await buildSearchManifest();
  const shardCount = Math.ceil(manifest.length / SEARCH_SUMMARY_SHARD_SIZE);
  return Array.from({ length: shardCount }, (_, index) => ({
    params: { shard: String(index) },
  }));
}

export const GET = async ({ params }: { params: { shard?: string } }) => {
  const shardIndex = Number.parseInt(params.shard ?? "0", 10);
  const manifest = await buildSearchManifest();
  const start = shardIndex * SEARCH_SUMMARY_SHARD_SIZE;
  const end = start + SEARCH_SUMMARY_SHARD_SIZE;
  const summaries = manifest
    .slice(start, end)
    .map((entry) => entry.summary ?? "");

  return new Response(JSON.stringify(summaries), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
