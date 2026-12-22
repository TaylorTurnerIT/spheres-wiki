import {
  BROWSE_SSR_CAP,
  browseTailResponse,
} from "@spheres-wiki/core/lib/browseRow";
import { resolveEntryStore } from "@/spheres/entryStore";
import { buildTagDetails, type TagDetail } from "@/spheres/lib/tagDetail";
import type { TagEntry } from "@/spheres/types";

/**
 * Tail rows for tag detail pages with > BROWSE_SSR_CAP entries, served via
 * browseTailResponse() and appended by lib/browseFilterClient on idle so large
 * system-tag pages (e.g. talent, basic, feat, magic-item) stay within HTML
 * performance budgets.
 */
export async function getStaticPaths() {
  const details = await buildTagDetails();
  const store = await resolveEntryStore();
  return [...details.values()]
    .filter((detail) => detail.rows.length > BROWSE_SSR_CAP)
    .map((detail) => ({
      params: { tag: detail.tag.id },
      props: { detail, tagMap: store.tags },
    }));
}

export const GET = async ({
  props,
}: {
  props: { detail: TagDetail; tagMap: ReadonlyMap<string, TagEntry> };
}) => {
  return browseTailResponse(props.detail.rows, props.tagMap);
};
