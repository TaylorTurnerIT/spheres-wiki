// Spheres Wiki Markdown rendering pipeline + sphere base-ability marker splitting.
import {
  createMarkdownRenderer,
  type FragmentHeading,
  stripBodySource,
} from "@/core/lib/renderBody";
import remarkEntryLinks from "@/spheres/lib/remarkEntryLinks";

export { type FragmentHeading, stripBodySource };

const spheresRenderer = createMarkdownRenderer(remarkEntryLinks);

export const renderMarkdownFragment = spheresRenderer.renderMarkdownFragment;
export const renderMarkdownWithHeadings =
  spheresRenderer.renderMarkdownWithHeadings;
export const renderEntryDetailBody = spheresRenderer.renderEntryDetailBody;
export const renderEmbeddedMarkdownBody =
  spheresRenderer.renderEmbeddedMarkdownBody;
export const renderPrerequisitesHtml = spheresRenderer.renderPrerequisitesHtml;

type BodySegment =
  { type: "markdown"; text: string } | { type: "base-ability"; id: string };

// Matches a standalone paragraph that is only [SomeName] — the base ability marker.
// Legacy migrated spheres can place an H2 immediately after the marker
// (`[Ability]## Shared Rules`), so the lookahead accepts that form too.
// Case-insensitive so authors can write [Shapeshift] or [shapeshift].
const MARKER_RE = /^\[([\p{L}][^\]\r\n]*)\](?=\s*(?:##|$))/gmu;

function markerId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function findBaseAbilityByMarker<T extends { id: string; name: string }>(
  baseAbilities: T[],
  segId: string,
): T | undefined {
  return (
    baseAbilities.find((entry) => entry.id === segId) ??
    baseAbilities.find((entry) => markerId(entry.name) === segId)
  );
}

export function splitBodyOnMarkers(body: string | undefined): BodySegment[] {
  if (!body) return [];
  const segments: BodySegment[] = [];
  MARKER_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MARKER_RE.exec(body)) !== null) {
    const before = body.slice(lastIndex, match.index).trim();
    if (before) segments.push({ type: "markdown", text: before });
    segments.push({
      type: "base-ability",
      id: markerId(match[1]),
    });
    lastIndex = match.index + match[0].length;
  }

  const after = body.slice(lastIndex).trim();
  if (after) segments.push({ type: "markdown", text: after });

  return segments;
}
