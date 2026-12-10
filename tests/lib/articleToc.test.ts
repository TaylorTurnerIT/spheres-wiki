import { describe, expect, it } from "vitest";
import { buildTocTree, EXCLUDE_SENTINEL } from "../../src/lib/articleToc";

describe("buildTocTree", () => {
  it("returns an empty array for no headings", () => {
    expect(buildTocTree([])).toEqual([]);
  });

  it("builds a flat list when all headings share one depth", () => {
    const headings = [
      { depth: 2, slug: "a", text: "A" },
      { depth: 2, slug: "b", text: "B" },
    ];
    expect(buildTocTree(headings)).toEqual([
      { id: "a", label: "A", depth: 2, children: [] },
      { id: "b", label: "B", depth: 2, children: [] },
    ]);
  });

  it("nests a deeper heading under the nearest shallower ancestor", () => {
    const headings = [
      { depth: 2, slug: "cat", text: "Cat" },
      { depth: 3, slug: "sub", text: "Sub" },
    ];
    expect(buildTocTree(headings)).toEqual([
      {
        id: "cat",
        label: "Cat",
        depth: 2,
        children: [{ id: "sub", label: "Sub", depth: 3, children: [] }],
      },
    ]);
  });

  it("nests across a depth jump (h2 -> h5) with no intermediate levels", () => {
    const headings = [
      { depth: 2, slug: "cat", text: "Cat" },
      { depth: 5, slug: "entry", text: "Entry" },
    ];
    expect(buildTocTree(headings)).toEqual([
      {
        id: "cat",
        label: "Cat",
        depth: 2,
        children: [{ id: "entry", label: "Entry", depth: 3, children: [] }],
      },
    ]);
  });

  it("flattens all H3+ headings to one child level under the nearest H1/H2", () => {
    const headings = [
      { depth: 2, slug: "cat", text: "Cat" },
      { depth: 5, slug: "entry-1", text: "Entry 1" },
      { depth: 6, slug: "entry-1-sub", text: "Entry 1 Sub" },
      { depth: 5, slug: "entry-2", text: "Entry 2" },
    ];
    const tree = buildTocTree(headings);
    // All H3+ normalized to depth 3 — siblings, not nested under each other
    expect(tree[0].children).toEqual([
      { id: "entry-1", label: "Entry 1", depth: 3, children: [] },
      { id: "entry-1-sub", label: "Entry 1 Sub", depth: 3, children: [] },
      { id: "entry-2", label: "Entry 2", depth: 3, children: [] },
    ]);
  });

  it("treats consecutive H3+ headings as peers, H1/H2 as roots", () => {
    const headings = [
      { depth: 3, slug: "top", text: "Top" },
      { depth: 4, slug: "mid", text: "Mid" },
      { depth: 5, slug: "leaf", text: "Leaf" },
      { depth: 2, slug: "new-root", text: "New Root" },
    ];
    const tree = buildTocTree(headings);
    // Without an H1/H2 ancestor, H3+ items are all roots (depth 3).
    // Each subsequent H3+ item replaces the previous as root because
    // they share the same normalized depth.
    expect(tree.map((n) => n.id)).toEqual(["top", "mid", "leaf", "new-root"]);
  });

  it("skips a heading flagged with the exclude sentinel", () => {
    const headings = [
      { depth: 2, slug: "kept", text: "Kept" },
      { depth: 2, slug: "skipped", text: `${EXCLUDE_SENTINEL}Skipped` },
    ];
    expect(buildTocTree(headings)).toEqual([
      { id: "kept", label: "Kept", depth: 2, children: [] },
    ]);
  });

  it("does not let an excluded heading break nesting for headings after it", () => {
    const headings = [
      { depth: 2, slug: "cat", text: "Cat" },
      { depth: 3, slug: "excluded-sub", text: `${EXCLUDE_SENTINEL}Excluded` },
      { depth: 3, slug: "kept-sub", text: "Kept Sub" },
    ];
    const tree = buildTocTree(headings);
    expect(tree[0].children).toEqual([
      { id: "kept-sub", label: "Kept Sub", depth: 3, children: [] },
    ]);
  });

  it("promotes shallowest H3 headings to top-level roots when no H2 headings exist", () => {
    const headings = [
      { depth: 3, slug: "general-rules", text: "General Rules" },
      { depth: 4, slug: "opposed-checks", text: "Opposed Checks" },
      { depth: 5, slug: "prolonged-checks", text: "Prolonged Checks" },
      { depth: 3, slug: "skill-uses", text: "Skill Uses" },
      { depth: 4, slug: "acrobatics", text: "Acrobatics" },
    ];
    expect(buildTocTree(headings)).toEqual([
      {
        id: "general-rules",
        label: "General Rules",
        depth: 2,
        children: [
          {
            id: "opposed-checks",
            label: "Opposed Checks",
            depth: 3,
            children: [],
          },
          {
            id: "prolonged-checks",
            label: "Prolonged Checks",
            depth: 3,
            children: [],
          },
        ],
      },
      {
        id: "skill-uses",
        label: "Skill Uses",
        depth: 2,
        children: [
          { id: "acrobatics", label: "Acrobatics", depth: 3, children: [] },
        ],
      },
    ]);
  });

  it("promotes H4/H5-only articles and ignores excluded shallower headings when computing min depth", () => {
    const headings = [
      { depth: 2, slug: "hidden-root", text: `${EXCLUDE_SENTINEL}Hidden` },
      { depth: 4, slug: "stimulant-a", text: "Stimulant A" },
      { depth: 5, slug: "stimulant-a-note", text: "Note" },
      { depth: 4, slug: "stimulant-b", text: "Stimulant B" },
    ];
    expect(buildTocTree(headings)).toEqual([
      {
        id: "stimulant-a",
        label: "Stimulant A",
        depth: 2,
        children: [
          { id: "stimulant-a-note", label: "Note", depth: 3, children: [] },
        ],
      },
      {
        id: "stimulant-b",
        label: "Stimulant B",
        depth: 2,
        children: [],
      },
    ]);
  });
});
