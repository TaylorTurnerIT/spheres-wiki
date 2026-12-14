/**
 * Remark plugin: strip trailing inline `*Source: ...*` attribution lines or
 * paragraphs from entry markdown bodies (SPEC V42). Source attribution is
 * rendered from frontmatter metadata instead.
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

function stripTrailingSourceInParagraph(node: any): boolean {
  if (node?.type !== "paragraph" || !Array.isArray(node.children)) {
    return false;
  }
  while (node.children.length > 0 && isBlankText(node.children.at(-1))) {
    node.children.pop();
  }
  if (!isSourceEmphasis(node.children.at(-1))) return false;
  node.children.pop();
  const prev = node.children.at(-1);
  if (prev?.type === "text") {
    prev.value = prev.value.replace(/\r?\n[ \t]*$/, "");
  }
  return node.children.every((child: any) => isBlankText(child));
}

export default function remarkStripBodySource() {
  return (tree: any) => {
    if (!Array.isArray(tree?.children)) return;
    while (tree.children.length > 0) {
      const last = tree.children.at(-1);
      const nowEmpty = stripTrailingSourceInParagraph(last);
      if (nowEmpty) tree.children.pop();
      else break;
    }
  };
}
