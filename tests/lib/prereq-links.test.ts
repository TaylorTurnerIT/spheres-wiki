import path from "node:path";
import {
  createEntryResolvers,
  createRemarkEntryLinks,
} from "@spheres-wiki/core/lib/remarkEntryLinks";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import {
  getEntryUrl,
  getEntryUrlByName,
  resolveEditionForFile,
} from "../../sites/spheres/src/spheres/lib/entryDatabase";
import remarkEntryLinks, {
  autoLinkPrerequisites,
  type EntryResolvers,
  parsePrerequisiteText,
} from "../../sites/spheres/src/spheres/lib/remarkEntryLinks";

// ---------------------------------------------------------------------------
// Stub resolvers — no filesystem, instant, deterministic
// ---------------------------------------------------------------------------

const SPHERES: Record<string, string> = {
  alchemy: "/might/alchemy/",
  destruction: "/power/destruction/",
  enhancement: "/power/enhancement/",
};

const TALENTS: Record<string, string> = {
  blast: "/power/destruction/blast/",
  "aligned blast": "/power/destruction/aligned-blast/",
  "energy blast": "/power/destruction/energy-blast/",
  "aligned liquid": "/might/alchemy/aligned-liquid/",
  "billowing poison": "/might/alchemy/billowing-poison/",
  "two-handed combat": "/might/equipment/two-handed-combat/",
  "fool’s retreat": "/might/athletics/fool-s-retreat/",
  "grey hawk's gambit": "/power/time/grey-hawks-gambit/",
};

const stubResolvers: EntryResolvers = {
  resolveSphere: (name, _base) => SPHERES[name.toLowerCase()] ?? null,
  resolveTalent: (name, _base) => TALENTS[name.toLowerCase()] ?? null,
  resolveFeat: (_name, _base) => null,
};

function filterLinks(nodes: any[] | null): any[] {
  return (nodes ?? []).filter((n: any) => n.type === "link");
}

describe("V33 — serial comma in a real prerequisite list", () => {
  it("links Tracker Chip after ', or'", () => {
    const links = filterLinks(
      parsePrerequisiteText(
        "Tech sphere (Commset, Remote Control, or Tracker Chip).",
        "/",
      ),
    );
    expect(links.map((link) => link.url)).toContain(
      "/might/tech/tracker-chip/",
    );
  }, 15000);
});

describe("V85 — distinct same-name talents", () => {
  const pairs = [
    ["Death", "Curse", "curse-death"],
    ["Fate", "Curse", "curse"],
    ["Mana", "Bulwark", "bulwark-mana"],
    ["Protection", "Bulwark", "bulwark"],
  ];

  it.each(pairs)(
    "resolves %s's %s within its sphere",
    (sphere, name, id) => {
      const expected = `/power/${sphere.toLowerCase()}/${id}/`;
      expect(
        getEntryUrlByName("talent", name, "/", "power", sphere.toLowerCase()),
      ).toBe(expected);
      const links = filterLinks(
        parsePrerequisiteText(`${sphere} sphere (${name}).`, "/"),
      );
      expect(links.map((link) => link.url)).toContain(expected);
    },
    15000,
  );

  it("links Greater Curse's nested ghost-strike prerequisite without changing its text", () => {
    const text = "Death sphere (Curse (ghost strike)), caster level 15th.";
    const nodes = parsePrerequisiteText(text, "/");
    expect(filterLinks(nodes).map((link) => link.url)).toContain(
      "/power/death/curse-death/",
    );
    expect(
      nodes
        ?.map((node) =>
          node.type === "text" ? node.value : node.children[0].value,
        )
        .join(""),
    ).toBe(text);
  });

  it("does not borrow a same-name talent from a different qualified sphere", () => {
    const links = filterLinks(
      parsePrerequisiteText("Death sphere (Bulwark).", "/"),
    );
    expect(links.map((link) => link.url)).toEqual(["/power/death/"]);
  });

  it("retains legitimate secondary-sphere references", () => {
    const links = filterLinks(
      parsePrerequisiteText("Nature sphere (Natural Enhancement).", "/"),
    );
    expect(links.map((link) => link.url)).toContain(
      "/power/enhancement/natural-enhancement/",
    );
    expect(
      getEntryUrlByName("feat", "Strategic Terrain", "/", "champions"),
    ).toBe("/champions/feats/champion/strategic-terrain/");
  });

  it("retains declared universal-sphere references", () => {
    expect(
      getEntryUrlByName("feat", "Manabond Versatility", "/", "power", "death"),
    ).toBe(getEntryUrl("feat", "manabond-versatility", "/", "power"));
  });

  it("prefers an exact registered name with parentheses to stripping its qualifier", () => {
    const parenthesizedResolvers: EntryResolvers = {
      resolveSphere: (name, base) =>
        name.toLowerCase() === "boxing" ? `${base}might/boxing/` : null,
      resolveTalent: (name, base) => {
        const lower = name.toLowerCase();
        if (lower === "elongated step (stance)") {
          return `${base}might/boxing/elongated-step/`;
        }
        if (lower === "elongated step") {
          return `${base}might/boxing/elongated-step-stripped/`;
        }
        return null;
      },
      resolveFeat: () => null,
    };
    const links = filterLinks(
      parsePrerequisiteText(
        "Boxing sphere (Elongated Step (stance)).",
        "/",
        parenthesizedResolvers,
      ),
    );
    expect(links).toContainEqual({
      type: "link",
      url: "/might/boxing/elongated-step/",
      children: [{ type: "text", value: "Elongated Step (stance)" }],
    });
  });
});

// ---------------------------------------------------------------------------
// parsePrerequisiteText — unit tests (no I/O)
// ---------------------------------------------------------------------------

describe("parsePrerequisiteText — sphere linking", () => {
  it("links a single sphere name", () => {
    const nodes = parsePrerequisiteText("Alchemy sphere.", "/", stubResolvers);
    expect(nodes).not.toBeNull();
    const link = nodes?.find((n: any) => n.type === "link");
    expect(link).toBeDefined();
    expect(link.url).toBe("/might/alchemy/");
    expect(link.children[0].value).toBe("Alchemy sphere");
  });

  it("returns null when no sphere/talent matches anything", () => {
    const nodes = parsePrerequisiteText("None.", "/", stubResolvers);
    expect(nodes).toBeNull();
  });

  it("does not link unknown sphere names", () => {
    const nodes = parsePrerequisiteText(
      "Telekinesis sphere.",
      "/",
      stubResolvers,
    );
    expect(nodes).toBeNull();
  });
});

describe("parsePrerequisiteText — parenthetical talent refs", () => {
  it("links a single talent in parens after sphere", () => {
    const nodes = parsePrerequisiteText(
      "Destruction sphere (Blast).",
      "/",
      stubResolvers,
    );
    expect(nodes).not.toBeNull();
    const links = nodes?.filter((n: any) => n.type === "link") ?? [];
    expect(links).toHaveLength(2);
    expect(links[0].url).toBe("/power/destruction/");
    expect(links[1].url).toBe("/power/destruction/blast/");
    expect(links[1].children[0].value).toBe("Blast");
  });

  const talentListCases = [
    {
      name: "comma-separated talent list",
      text: "Destruction sphere (Aligned Blast, Energy Blast).",
      expectedUrls: [
        "/power/destruction/aligned-blast/",
        "/power/destruction/energy-blast/",
      ],
    },
    {
      name: "or-separated talent list",
      text: "Destruction sphere (Aligned Blast or Energy Blast).",
      expectedUrls: [
        "/power/destruction/aligned-blast/",
        "/power/destruction/energy-blast/",
      ],
    },
    {
      name: "mixed comma+or talent list (A, B or C)",
      text: "Destruction sphere (Aligned Blast, Energy Blast or Blast).",
      expectedUrls: [
        "/power/destruction/aligned-blast/",
        "/power/destruction/energy-blast/",
        "/power/destruction/blast/",
      ],
    },
    {
      name: "talent list with a serial comma (A, B, or C)",
      text: "Destruction sphere (Aligned Blast, Energy Blast, or Blast).",
      expectedUrls: [
        "/power/destruction/aligned-blast/",
        "/power/destruction/energy-blast/",
        "/power/destruction/blast/",
      ],
    },
    {
      name: "talent list with a serial comma (A, B, and C)",
      text: "Destruction sphere (Aligned Blast, Energy Blast, and Blast).",
      expectedUrls: [
        "/power/destruction/aligned-blast/",
        "/power/destruction/energy-blast/",
        "/power/destruction/blast/",
      ],
    },
  ];

  for (const { name, text, expectedUrls } of talentListCases) {
    it(`links ${name}`, () => {
      const nodes = parsePrerequisiteText(text, "/", stubResolvers);
      expect(nodes).not.toBeNull();
      const urls = filterLinks(nodes).map((l: any) => l.url);
      for (const expectedUrl of expectedUrls) {
        expect(urls).toContain(expectedUrl);
      }
    });
  }

  it("skips non-talent parens: (Any)", () => {
    const nodes = parsePrerequisiteText(
      "Destruction sphere (Any).",
      "/",
      stubResolvers,
    );
    // sphere itself should link; (Any) should not
    const links = filterLinks(nodes);
    expect(links.every((l: any) => l.children[0].value !== "Any")).toBe(true);
  });

  it("skips non-talent parens: (formulae)", () => {
    // lowercase — neither sphere regex nor talent lookup matches it
    const nodes = parsePrerequisiteText(
      "Alchemy sphere (formulae).",
      "/",
      stubResolvers,
    );
    const links = filterLinks(nodes);
    expect(links.every((l: any) => l.children[0].value !== "formulae")).toBe(
      true,
    );
  });

  it("skips non-talent parens: (toxin)", () => {
    const nodes = parsePrerequisiteText(
      "Alchemy sphere (toxin).",
      "/",
      stubResolvers,
    );
    const links = filterLinks(nodes);
    expect(links.every((l: any) => l.children[0].value !== "toxin")).toBe(true);
  });
});

describe("parsePrerequisiteText — bare talent names", () => {
  it("links bare talent with no sphere prefix", () => {
    const nodes = parsePrerequisiteText("Blast.", "/", stubResolvers);
    expect(nodes).not.toBeNull();
    const link = nodes?.find((n: any) => n.type === "link");
    expect(link).toBeDefined();
    expect(link.url).toBe("/power/destruction/blast/");
  });

  it("does not link stopwords: Any", () => {
    const nodes = parsePrerequisiteText("Any talent.", "/", stubResolvers);
    expect(nodes).toBeNull();
  });

  it("keeps hyphens and apostrophes in talent names", () => {
    const nodes = parsePrerequisiteText(
      "Two-Handed Combat, Fool’s Retreat, and Grey Hawk's Gambit.",
      "/",
      stubResolvers,
    );
    const links = filterLinks(nodes);

    expect(links.map((link: any) => link.children[0].value)).toEqual([
      "Two-Handed Combat",
      "Fool’s Retreat",
      "Grey Hawk's Gambit",
    ]);
  });
});

describe("parsePrerequisiteText — text structure", () => {
  it("preserves non-linked text as text nodes", () => {
    const nodes = parsePrerequisiteText(
      "Alchemy sphere, 5 ranks.",
      "/",
      stubResolvers,
    );
    expect(nodes).not.toBeNull();
    const textNodes = nodes?.filter((n: any) => n.type === "text") ?? [];
    const textContent = textNodes.map((n: any) => n.value).join("");
    expect(textContent).toContain(", 5 ranks.");
  });

  it("produces no link when resolvers return nothing", () => {
    const nullResolvers: EntryResolvers = {
      resolveSphere: () => null,
      resolveTalent: () => null,
      resolveFeat: () => null,
    };
    const nodes = parsePrerequisiteText(
      "Alchemy sphere (Blast).",
      "/",
      nullResolvers,
    );
    expect(nodes).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// autoLinkPrerequisites — node preservation (F-005 regression guard)
// ---------------------------------------------------------------------------

describe("autoLinkPrerequisites — preserves non-text children", () => {
  it("preserves an existing link node inside the prereq paragraph", () => {
    // Simulate: **Prerequisites:** [Blast](@talent:blast) and Alchemy sphere.
    const existingLink = {
      type: "link",
      url: "/power/destruction/blast/",
      children: [{ type: "text", value: "Blast" }],
    };
    const paraNode = {
      children: [
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisites:" }],
        },
        { type: "text", value: " " },
        existingLink,
        { type: "text", value: " and Alchemy sphere." },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    // The existing link must still be present and unchanged
    const links = paraNode.children.filter((n: any) => n.type === "link");
    expect(links.some((l: any) => l.url === "/power/destruction/blast/")).toBe(
      true,
    );
    // The Alchemy sphere text node should also produce a link
    expect(links.some((l: any) => l.url === "/might/alchemy/")).toBe(true);
  });

  it("preserves emphasis nodes between text nodes", () => {
    const emNode = {
      type: "emphasis",
      children: [{ type: "text", value: "note" }],
    };
    const paraNode = {
      children: [
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisites:" }],
        },
        { type: "text", value: " Alchemy sphere, " },
        emNode,
        { type: "text", value: " Blast." },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    expect(paraNode.children.some((n: any) => n.type === "emphasis")).toBe(
      true,
    );
  });
});

describe("autoLinkPrerequisites — round 6 label and boundary cases", () => {
  it("links colon outside bold and preserves ': '", () => {
    const paraNode = {
      children: [
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisites" }],
        },
        { type: "text", value: ": Alchemy sphere." },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    expect(filterLinks(paraNode.children).map((l: any) => l.url)).toEqual([
      "/might/alchemy/",
    ]);
    expect(paraNode.children[1]).toEqual({ type: "text", value: ": " });
  });

  it("handles glued title/flavor line before prerequisites and stops before trailing body line", () => {
    const paraNode = {
      children: [
        { type: "strong", children: [{ type: "text", value: "Overturn" }] },
        { type: "text", value: "\n" },
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisite:" }],
        },
        { type: "text", value: " Alchemy sphere.\nBlast in body prose." },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    expect(filterLinks(paraNode.children).map((l: any) => l.url)).toEqual([
      "/might/alchemy/",
    ]);
    expect(paraNode.children.at(-1)).toEqual({
      type: "text",
      value: "\nBlast in body prose.",
    });
  });

  it("stops linking at a same-line trailing section label", () => {
    const paraNode = {
      children: [
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisites:" }],
        },
        { type: "text", value: " Alchemy sphere. " },
        { type: "strong", children: [{ type: "text", value: "Benefit:" }] },
        { type: "text", value: " Blast." },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    expect(filterLinks(paraNode.children).map((l: any) => l.url)).toEqual([
      "/might/alchemy/",
    ]);
  });

  it("supports line-start no-colon Prerequisites and stops at newline before Description", () => {
    const paraNode = {
      children: [
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisites" }],
        },
        { type: "text", value: " Alchemy sphere\n" },
        {
          type: "strong",
          children: [{ type: "text", value: "Description" }],
        },
        { type: "text", value: "\nBlast." },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    expect(filterLinks(paraNode.children).map((l: any) => l.url)).toEqual([
      "/might/alchemy/",
    ]);
  });

  it("preserves inline non-colon bold and continues linking after it", () => {
    const inlineBold = {
      type: "strong",
      children: [{ type: "text", value: "aquatic feature" }],
    };
    const paraNode = {
      children: [
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisite:" }],
        },
        { type: "text", value: ' Alchemy sphere, "' },
        inlineBold,
        { type: "text", value: '", Blast.' },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    expect(paraNode.children).toContain(inlineBold);
    expect(filterLinks(paraNode.children).map((l: any) => l.url)).toEqual([
      "/might/alchemy/",
      "/power/destruction/blast/",
    ]);
  });

  it("does not trigger auto-linking on inline Prerequisites without a colon", () => {
    const paraNode = {
      children: [
        { type: "text", value: "See " },
        {
          type: "strong",
          children: [{ type: "text", value: "Prerequisites" }],
        },
        { type: "text", value: " Alchemy sphere for details." },
      ],
    };

    autoLinkPrerequisites(paraNode, "/", stubResolvers);

    expect(filterLinks(paraNode.children)).toEqual([]);
  });
});

describe("remarkEntryLinks — end-to-end prerequisite paragraph pass", () => {
  const renderMd = async (md: string) =>
    String(
      await unified()
        .use(remarkParse)
        .use(remarkEntryLinks, { base: "/" })
        .use(remarkRehype)
        .use(rehypeStringify)
        .process(md),
    );

  it("links colon-outside-bold and glued flavor/body paragraphs without linking trailing body prose", async () => {
    const colonOutsideBoldHtml = await renderMd(
      "**Prerequisites**: Alchemy sphere.",
    );
    expect(colonOutsideBoldHtml).toContain(
      '<strong>Prerequisites</strong>: <a href="/might/alchemy/">Alchemy sphere</a>.',
    );

    const gluedHtml = await renderMd(
      "**Overturn**\n**Prerequisite:** Alchemy sphere.\nWhen you use Duplicate to create a replica.",
    );
    expect(gluedHtml).toContain(
      '<a href="/might/alchemy/">Alchemy sphere</a>.',
    );
    expect(gluedHtml).toContain("When you use Duplicate to create a replica.");
    expect(gluedHtml).not.toContain('href="/power/creation/duplicate/"');
  });
});

// ---------------------------------------------------------------------------
// Integration: real content DB (slow — hits filesystem once)
// ---------------------------------------------------------------------------

describe("entryDatabase — real content lookup", () => {
  it("returns a URL for Alchemy sphere at root and custom subpaths", () => {
    const url = getEntryUrlByName("sphere", "Alchemy", "/");
    expect(url).toBe("/might/alchemy/");
    expect(getEntryUrlByName("sphere", "Alchemy", "/preview/")).toBe(
      "/preview/might/alchemy/",
    );
  });

  it("is case-insensitive", () => {
    const lower = getEntryUrlByName("sphere", "alchemy", "/");
    const upper = getEntryUrlByName("sphere", "Alchemy", "/");
    expect(lower).not.toBeNull();
    expect(lower).toBe(upper);
  });

  it("returns null for unknown sphere", () => {
    expect(getEntryUrlByName("sphere", "NonexistentSphere", "/")).toBeNull();
  });

  it("returns null for talent name 'Any'", () => {
    expect(getEntryUrlByName("talent", "Any", "/")).toBeNull();
  });

  it("getEntryUrl works for known talent id", () => {
    const url = getEntryUrl("talent", "aligned-liquid", "/");
    if (url !== null) {
      expect(url.startsWith("/")).toBe(true);
    }
    // aligned-liquid may or may not be present; test documents behavior
  });

  it("disambiguates Original vs Ultimate Power entries in getEntryUrl and getEntryUrlByName", () => {
    expect(getEntryUrl("sphere", "alteration", "/", "power", "original")).toBe(
      "/power/alteration-sop/",
    );
    expect(getEntryUrl("sphere", "alteration", "/", "power", "ultimate")).toBe(
      "/power/alteration/",
    );
    expect(getEntryUrl("sphere", "alteration", "/", "power")).toBe(
      "/power/alteration/",
    );
    expect(getEntryUrl("sphere", "blood", "/", "power", "original")).toBe(
      "/power/blood-tssh/",
    );
    expect(getEntryUrl("sphere", "duelist", "/", "might", "original")).toBe(
      "/might/duelist/",
    );
    expect(getEntryUrl("sphere", "fate", "/", "power", "original")).toBe(
      "/power/fate-sop/",
    );
    // Falls back to Ultimate when no Original equivalent exists
    expect(getEntryUrl("sphere", "mana", "/", "power", "original")).toBe(
      "/power/mana/",
    );
    // Edition-neutral Power entries resolve cleanly for Original
    expect(
      getEntryUrl("feat", "manabond-versatility", "/", "power", "original"),
    ).toBe("/power/feats/mana/manabond-versatility/");

    // Name lookups
    expect(
      getEntryUrlByName(
        "sphere",
        "Blood",
        "/",
        undefined,
        undefined,
        "original",
      ),
    ).toBe("/power/blood-tssh/");
    expect(
      getEntryUrlByName(
        "sphere",
        "Blood",
        "/",
        undefined,
        undefined,
        "ultimate",
      ),
    ).toBe("/power/blood/");
    expect(
      getEntryUrlByName(
        "talent",
        "Blood Control",
        "/",
        "power",
        "blood-tssh",
        "original",
      ),
    ).toBe("/power/blood-tssh/blood-control-tssh/");
    expect(
      getEntryUrlByName(
        "talent",
        "Blood Control",
        "/",
        "power",
        "blood",
        "original",
      ),
    ).toBe("/power/blood-tssh/blood-control-tssh/");
    expect(
      getEntryUrlByName(
        "talent",
        "Blood Control",
        "/",
        "power",
        "blood",
        "ultimate",
      ),
    ).toBe("/power/blood/blood-control/");
    expect(
      getEntryUrlByName(
        "talent",
        "Size Change",
        "/",
        "power",
        "alteration-sop",
        "original",
      ),
    ).toBe("/power/alteration-sop/size-change-sop/");
  });

  it("derives edition from VFile paths and auto-links Original prerequisites cleanly", async () => {
    const origPath = path.resolve(
      "sites/spheres/src/content/spheres-of-power/power/spheres/alteration/talents/size-change.md",
    );
    const mixedOrigPath = path.resolve(
      "sites/spheres/src/content/spheres-apocrypha-apex-shifter/power/spheres/alteration/talents/elemental-transformation-dedicated.md",
    );
    const ultPath = path.resolve(
      "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/alteration/talents/size-change.md",
    );
    const mightPath = path.resolve(
      "sites/spheres/src/content/spheres-of-might/might/spheres/alchemy/alchemy.md",
    );

    expect(resolveEditionForFile(origPath)).toBe("original");
    expect(resolveEditionForFile(mixedOrigPath)).toBe("original");
    expect(resolveEditionForFile(ultPath)).toBe("ultimate");
    expect(resolveEditionForFile(mightPath)).toBeUndefined();

    const processWithFile = async (md: string, filePath: string) =>
      String(
        await unified()
          .use(remarkParse)
          .use(remarkEntryLinks, { base: "/" })
          .use(remarkRehype)
          .use(rehypeStringify)
          .process({ value: md, path: filePath }),
      );

    const origHtml = await processWithFile(
      "See [Alteration](@power:sphere:alteration) and [Duelist](@might:sphere:duelist).\n\n**Prerequisites:** Blood sphere (Blood Control), Alteration sphere (Size Change).",
      origPath,
    );
    expect(origHtml).toContain('href="/power/alteration-sop/"');
    expect(origHtml).toContain('href="/might/duelist/"');
    expect(origHtml).toContain('href="/power/blood-tssh/"');
    expect(origHtml).toContain('href="/power/blood-tssh/blood-control-tssh/"');
    expect(origHtml).toContain('href="/power/alteration-sop/size-change-sop/"');

    const ultHtml = await processWithFile(
      "See [Alteration](@power:sphere:alteration).\n\n**Prerequisites:** Blood sphere (Blood Control), Alteration sphere (Size Change).",
      ultPath,
    );
    expect(ultHtml).toContain('href="/power/alteration/"');
    expect(ultHtml).toContain('href="/power/blood/"');
    expect(ultHtml).toContain('href="/power/blood/blood-control/"');
    expect(ultHtml).toContain('href="/power/alteration/size-change/"');
  });

  it("handles unscoped same-name lookups with edition context across systems without misrouting shared, Might, or Guile entries", () => {
    // Bully exists in Original Power, Ultimate Power, and Guile
    expect(
      getEntryUrlByName(
        "talent",
        "Bully",
        "/",
        undefined,
        undefined,
        "original",
      ),
    ).toBe("/power/alteration-sop/bully-tssh/");
    expect(
      getEntryUrlByName(
        "talent",
        "Bully",
        "/",
        undefined,
        undefined,
        "ultimate",
      ),
    ).toBe("/power/alteration/bully/");
    expect(
      getEntryUrlByName("talent", "Bully", "/", "guile", undefined, "original"),
    ).toBe("/guile/bluster/bully/");

    // Unscoped Power sphere prefers Original over Ultimate under edition: "original"
    expect(
      getEntryUrlByName(
        "sphere",
        "Alteration",
        "/",
        undefined,
        undefined,
        "original",
      ),
    ).toBe("/power/alteration-sop/");
    expect(
      getEntryUrlByName(
        "sphere",
        "Alteration",
        "/",
        undefined,
        undefined,
        "ultimate",
      ),
    ).toBe("/power/alteration/");

    // Unscoped Might and Guile entries are unaffected by edition: "original"
    expect(
      getEntryUrlByName(
        "sphere",
        "Alchemy",
        "/",
        undefined,
        undefined,
        "original",
      ),
    ).toBe("/might/alchemy/");
    expect(
      getEntryUrlByName(
        "sphere",
        "Bluster",
        "/",
        undefined,
        undefined,
        "original",
      ),
    ).toBe("/guile/bluster/");
    expect(
      getEntryUrlByName(
        "talent",
        "Aligned Liquid",
        "/",
        undefined,
        undefined,
        "original",
      ),
    ).toBe("/might/alchemy/aligned-liquid/");
  });

  it("guards prefixInternalPath boundaries, protocol-relative URLs, unknown raw HTML @-hrefs, resolveTalent URLs, and multi-# fragments", async () => {
    const plugin = createRemarkEntryLinks({
      entryTypes: ["sphere"],
      getEntryUrl: (type, id, base) =>
        type === "sphere" && id === "dark" ? `${base}power/dark/` : null,
      getEntryUrlByName: () => null,
    });

    const render = async (md: string, base = "/wiki/") =>
      String(
        await unified()
          .use(remarkParse)
          .use(plugin, { base })
          .use(remarkRehype, { allowDangerousHtml: true })
          .use(rehypeStringify, { allowDangerousHtml: true })
          .process(md),
      );

    // Path boundary and protocol-relative handling
    expect(await render("[Bad](//evil.example/x)")).toContain(
      'href="//evil.example/x"',
    );
    expect(await render("[Other](/wiki-other/page)")).toContain(
      'href="/wiki/wiki-other/page"',
    );
    expect(await render("[Same](/wiki/page)")).toContain('href="/wiki/page"');
    expect(await render("[Query](/wiki?tab=1)")).toContain(
      'href="/wiki?tab=1"',
    );

    // Unknown raw HTML @-prefix stays untouched instead of throwing
    expect(await render('<a href="@unknown:foo">Unknown</a>')).toContain(
      'href="@unknown:foo"',
    );
    await expect(
      render('<a href="@sphere:missing">Missing</a>'),
    ).rejects.toThrow(
      "[remarkEntryLinks] Unresolved entry link: @sphere:missing",
    );

    // Multi-# fragments are preserved instead of truncated by split("#", 2)
    expect(await render("[Deep](@sphere:dark#sec#sub)", "/")).toContain(
      'href="/power/dark/#sec#sub"',
    );

    // resolveTalent strips query/fragment and requires at least 2 segments
    const seen: Array<{ system?: string; sphere?: string }> = [];
    const resolvers = createEntryResolvers(
      (_type, _name, _base, system, sphere) => {
        seen.push({ system, sphere });
        return null;
      },
      undefined,
      "power",
    );
    resolvers.resolveTalent("T", "/", "/might/alchemy/?ref=1#top");
    resolvers.resolveTalent("T", "/", "/blood/");
    expect(seen).toEqual([
      { system: "might", sphere: "alchemy" },
      { system: "power", sphere: undefined },
    ]);
  });
});
