import { BROWSE_SSR_CAP, browseTailResponse } from "@/core/lib/browseRow";
import { resolveEntries } from "@/lib/resolveEntries";
import { buildTagDetails, type TagDetail } from "@/lib/tagDetail";
import type { TagEntry } from "@/lib/types";

/**
 * Tail rows for tag detail pages with > BROWSE_SSR_CAP entries, served via
 * browseTailResponse() and appended by lib/browseFilterClient on idle so large
 * system-tag pages (e.g. talent, basic, feat, magic-item) stay within HTML
 * performance budgets.
 */
export async function getStaticPaths() {
  const details = await buildTagDetails();
  const { tagMap } = await resolveEntries();
  return [...details.values()]
    .filter((detail) => detail.rows.length > BROWSE_SSR_CAP)
    .map((detail) => ({
      params: { tag: detail.tag.id },
      props: { detail, tagMap },
    }));
}

export const GET = async ({
  props,
}: {
  props: { detail: TagDetail; tagMap: Map<string, TagEntry> };
}) => {
  return browseTailResponse(props.detail.rows, props.tagMap);
};
