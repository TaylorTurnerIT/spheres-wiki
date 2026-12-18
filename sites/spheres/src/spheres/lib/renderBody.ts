// Spheres Wiki Markdown rendering pipeline + sphere base-ability marker splitting.
import {
  createMarkdownRenderer,
  type FragmentHeading,
  stripBodySource,
} from "@spheres-wiki/core/lib/renderBody";
import {
  findBaseAbilityByMarker,
  splitBodyOnMarkers,
} from "@spheres-wiki/spheres/lib/sphereMarkers";
import remarkEntryLinks from "@/spheres/lib/remarkEntryLinks";

export {
  type FragmentHeading,
  findBaseAbilityByMarker,
  splitBodyOnMarkers,
  stripBodySource,
};

const spheresRenderer = createMarkdownRenderer(remarkEntryLinks);

export const renderMarkdownFragment = spheresRenderer.renderMarkdownFragment;
export const renderMarkdownWithHeadings =
  spheresRenderer.renderMarkdownWithHeadings;
export const renderEntryDetailBody = spheresRenderer.renderEntryDetailBody;
export const renderEmbeddedMarkdownBody =
  spheresRenderer.renderEmbeddedMarkdownBody;
export const renderPrerequisitesHtml = spheresRenderer.renderPrerequisitesHtml;
