/**
 * Remark plugin: strip trailing inline `*Source: ...*` attribution paragraphs
 * from entry markdown bodies (SPEC V42). Source attribution is rendered from
 * frontmatter metadata instead.
 */
const SOURCE_PREFIX_RE = /^\s*Source:/i;

function isBlankText(node: any): boolean {
  return node?.type === "text" && /^\s*$/.test(node.value ?? "");
}

function isSourceEmphasis(node: any): boolean {
  if (node?.type !== "emphasis") return false;
  const firstChild = node.children?.[0];
  return (
    firstChild?.type === "text" && SOURCE_PREFIX_RE.test(firstChild.value ?? "")
  );
}

function isSourceParagraph(node: any): boolean {
  if (node?.type !== "paragraph" || !Array.isArray(node.children)) {
    return false;
  }
  const meaningful = node.children.filter((child: any) => !isBlankText(child));
  return meaningful.length === 1 && isSourceEmphasis(meaningful[0]);
}

export default function remarkStripBodySource() {
  return (tree: any) => {
    if (!Array.isArray(tree?.children)) return;
    while (
      tree.children.length > 0 &&
      isSourceParagraph(tree.children[tree.children.length - 1])
    ) {
      tree.children.pop();
    }
  };
}
