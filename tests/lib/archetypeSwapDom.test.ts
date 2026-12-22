// @vitest-environment happy-dom

import {
  applyArchetypeSwap,
  type RenderedSwapFeature,
  snapshotClassPage,
} from "@spheres-wiki/pf1e/lib/archetypeSwapDom";
import {
  matchBaseFeature,
  sourceSubAbility,
  splitCellText,
} from "@spheres-wiki/pf1e/lib/archetypeSwapTable";
import { buildSpecialCell } from "@spheres-wiki/pf1e/lib/specialFeatureLink";
import { beforeEach, describe, expect, it } from "vitest";

const BASE = [
  { id: "bond-su", name: "Bond (Su)", level: 1 },
  { id: "training", name: "Training", level: 3 },
  { id: "trick", name: "Trick", level: 2 },
];

function card({ id, name, level }: (typeof BASE)[number]): string {
  return `<div class="class-feature" id="${id}" data-name="${name}" data-level="${level}" data-astro-cid-x>
    <h2 class="class-feature-heading" data-astro-cid-x><span>${name} <span>|</span><span class="class-feature-level"> ${level}</span></span><span class="talent-source">Core</span></h2>
    <div class="entry-description"><p>Base ${name} rules.</p></div>
  </div>`;
}

const link = (id: string, name: string) =>
  `<a href="#${id}" class="table-feature-link">${name}</a>`;

function tocEntry(id: string, name: string): string {
  return `<li class="toc-category" data-toc-section="${id}"><a href="#${id}" class="toc-cat-link"><span>${name}</span><span class="toc-cat-level">1st</span></a></li>`;
}

function renderPage(): void {
  const pageOrder = [BASE[0], BASE[2], BASE[1]];
  document.body.innerHTML = `
    <span id="class-val-hitDie">10</span>
    <span id="class-val-skillRanks">4</span>
    <nav class="sphere-mobile-toc-body">${pageOrder
      .map(
        (f) =>
          `<div><a href="#${f.id}" class="sphere-mobile-toc-link">${f.name}</a></div>`,
      )
      .join("")}</nav>
    <table class="class-progression-table">
      <thead><tr><th>Level</th><th>Base Attack Bonus</th><th>Fort Save</th><th>Special</th></tr></thead>
      <tbody>
        <tr><td>1st</td><td>+1</td><td>+0</td><td>${link("bond-su", "Bond (Su)")}</td></tr>
        <tr><td>2nd</td><td>+2</td><td>+0</td><td>${link("trick", "Trick")}</td></tr>
        <tr><td>3rd</td><td>+3</td><td>+1</td><td>${link("training", "Training")}</td></tr>
        <tr><td>4th</td><td>+4</td><td>+1</td><td>Bond +2 (acid, cold), trick</td></tr>
      </tbody>
    </table>
    <main>${pageOrder.map(card).join("")}</main>
    <ul class="toc-list">${pageOrder
      .map((f) => tocEntry(f.id, f.name))
      .join("")}</ul>`;
}

function feature(
  featureId: string,
  name: string,
  extra: Partial<RenderedSwapFeature> = {},
): RenderedSwapFeature {
  return {
    featureId,
    name,
    archetypeId: "arc",
    level: 1,
    replaces: [],
    alters: [],
    mutuallyExclusive: true,
    classOverrides: {},
    html: `<p>${name} rules.</p>`,
    ...extra,
  };
}

const archetypeName = () => "Arc";

/** Replace the last two Special cells with plain text. */
function renderSpecial(third: string, fourth: string): void {
  const cells = document.querySelectorAll(
    ".class-progression-table td:nth-child(4)",
  );
  cells[2].textContent = third;
  cells[3].textContent = fourth;
}

const texts = (selector: string) =>
  Array.from(document.querySelectorAll(selector), (node) =>
    (node.textContent ?? "").replace(/\s+/g, " ").trim(),
  );
const hrefs = (selector: string) =>
  Array.from(document.querySelectorAll(selector), (node) =>
    node.getAttribute("href"),
  );
const visibleCards = () =>
  Array.from(document.querySelectorAll<HTMLElement>(".class-feature"))
    .filter((node) => node.style.display !== "none")
    .map((node) => node.id);
const special = () => texts(".class-progression-table td:nth-child(4)");

beforeEach(renderPage);

describe("applyArchetypeSwap", () => {
  it("shows two replacements of one base feature", () => {
    applyArchetypeSwap(
      document,
      [
        feature("early", "Early", { replaces: ["bond-su"] }),
        feature("late", "Late", { level: 9, replaces: ["bond-su"] }),
      ],
      archetypeName,
    );

    expect(visibleCards()).toEqual(["early", "trick", "training", "late"]);
    expect(texts("#early .entry-description")).toEqual(["Early rules."]);
    expect(texts("#late .entry-description")).toEqual(["Late rules."]);
    expect(texts("#late .archetype-annotation")).toEqual([
      "Arc Replaces: Bond (Su)",
    ]);
    expect(
      document.getElementById("late")?.hasAttribute("data-astro-cid-x"),
    ).toBe(true);
    expect(special()).toEqual(["Early", "Trick", "Training", "Early, trick"]);
    expect(hrefs(".toc-list a")).toEqual([
      "#early",
      "#trick",
      "#training",
      "#late",
    ]);
    expect(hrefs(".sphere-mobile-toc-body a")).toEqual(hrefs(".toc-list a"));
  });

  it("keeps altered rules and labels each modification", () => {
    applyArchetypeSwap(
      document,
      [
        feature("one", "One", { alters: ["training"] }),
        feature("two", "Two", { alters: ["training"] }),
      ],
      archetypeName,
    );

    expect(texts("#training .entry-description")).toEqual([
      "Base Training rules.",
    ]);
    expect(texts("#training .archetype-annotation")).toEqual([
      "Arc Alters this feature. See One below.",
      "Arc Alters this feature. See Two below.",
      "Arc Modification: One",
      "Arc Modification: Two",
    ]);
    expect(texts("#training .archetype-mod-body")).toEqual([
      "One rules.",
      "Two rules.",
    ]);
    expect(hrefs("#training .archetype-annotation a")).toEqual([
      "#one",
      "#two",
    ]);
    expect(texts("#one .archetype-mod-body")).toEqual(["One rules."]);
    expect(special()[2]).toBe("Training (Arc Altered)");
    expect(texts(".toc-altered-badge")).toEqual(["(Altered)"]);
  });

  it("marks the altered card of a feature that also replaces one", () => {
    applyArchetypeSwap(
      document,
      [
        feature("blade", "Blade", {
          replaces: ["bond-su"],
          alters: ["training"],
        }),
      ],
      archetypeName,
    );

    expect(texts("#training .archetype-mod-body")).toEqual(["See Blade."]);
    expect(hrefs("#training .archetype-mod-body a")).toEqual(["#blade"]);
    expect(hrefs(".class-progression-table a")).toEqual([
      "#blade",
      "#trick",
      "#training",
      "#blade",
    ]);
  });

  it("gives each block of one altering feature its own anchor", () => {
    applyArchetypeSwap(
      document,
      [feature("tweak", "Tweak", { alters: ["training", "trick"] })],
      archetypeName,
    );

    expect(hrefs(".archetype-annotation a")).toEqual([
      "#tweak--trick",
      "#tweak",
    ]);
    expect(document.querySelectorAll("#tweak, #tweak--trick")).toHaveLength(2);
  });

  it("names the replacer whose rules name the sub-ability", () => {
    renderSpecial("Bond (wings)", "Bond (bite), trick (fast)");
    document
      .querySelector(".class-progression-table a")
      ?.setAttribute("data-sub-ability", "Bond (wings)");
    applyArchetypeSwap(
      document,
      [
        feature("blade", "Blade", {
          replaces: ["bond-su"],
          html: "<p>Replaces bond (wings).</p>",
        }),
        feature("hide", "Hide", { level: 2, replaces: ["bond-su"] }),
        feature("ruse", "Ruse", { replaces: ["trick"] }),
      ],
      archetypeName,
    );

    expect(special()).toEqual(["Blade", "Ruse", "Blade", "Hide, Ruse"]);
  });

  it("keeps a base feature that is replaced at named levels only", () => {
    applyArchetypeSwap(
      document,
      [
        feature("luck", "Luck", {
          level: 2,
          replaces: ["trick"],
          html: "<p>This replaces the trick gained at 4th level.</p>",
        }),
      ],
      archetypeName,
    );

    expect(visibleCards()).toEqual(["bond-su", "trick", "luck", "training"]);
    expect(special()).toEqual([
      "Bond (Su)",
      "Trick",
      "Training",
      "Bond +2 (acid, cold), Luck",
    ]);
  });

  it("keeps a base feature when replacement uses cardinal 'at level N'", () => {
    applyArchetypeSwap(
      document,
      [
        feature("lurking", "Lurking Forces", {
          level: 4,
          replaces: ["trick"],
          html: "<p>This ability replaces the thaumaturge trick at level 4.</p>",
        }),
      ],
      archetypeName,
    );

    expect(visibleCards()).toEqual(["bond-su", "trick", "training", "lurking"]);
    expect(special()).toEqual([
      "Bond (Su)",
      "Trick",
      "Training",
      "Bond +2 (acid, cold), Lurking Forces",
    ]);
  });

  it("replaces a feature whose named levels are all its levels", () => {
    applyArchetypeSwap(
      document,
      [
        feature("luck", "Luck", {
          replaces: ["trick"],
          html: "<p>This replaces trick at 2nd and 4th levels.</p>",
        }),
      ],
      archetypeName,
    );

    expect(visibleCards()).toEqual(["bond-su", "luck", "training"]);
    expect(special()).toEqual([
      "Bond (Su)",
      "Luck",
      "Training",
      "Bond +2 (acid, cold), Luck",
    ]);
  });

  it("hides the other base features that one feature replaces", () => {
    applyArchetypeSwap(
      document,
      [
        feature("merge", "Merge", {
          replaces: ["bond-su", "trick"],
          classOverrides: {
            hitDie: "d8",
            skillRanks: "6 + Int modifier",
            babProgression: "half",
            fortSaveProgression: "good",
          },
        }),
      ],
      archetypeName,
    );

    expect(visibleCards()).toEqual(["merge", "training"]);
    expect(special()).toEqual(["Merge", "Merge", "Training", "Merge"]);
    expect(hrefs(".toc-list a")).toEqual(["#merge", "#training"]);
    expect(hrefs(".sphere-mobile-toc-body a")).toEqual(["#merge", "#training"]);
    expect(texts("#class-val-hitDie")).toEqual(["8"]);
    expect(texts("#class-val-skillRanks")).toEqual(["6"]);
    expect(texts(".class-progression-table td:nth-child(2)")).toEqual([
      "+0",
      "+1",
      "+1",
      "+2",
    ]);
    expect(texts(".class-progression-table td:nth-child(3)")).toEqual([
      "+2",
      "+3",
      "+3",
      "+4",
    ]);
  });

  it("removes base trait catalogs, base source labels, and TOC sub-links when replacing a slot", () => {
    const bondCard = document.getElementById("bond-su");
    bondCard?.insertAdjacentHTML(
      "beforeend",
      `<button class="trait-catalog-toggle">Traits</button><div class="trait-catalog-wrapper">Trait list</div>`,
    );
    document
      .querySelector('.toc-category[data-toc-section="bond-su"]')
      ?.insertAdjacentHTML(
        "beforeend",
        `<ul class="toc-sub-list"><li><a href="#t1">Trait 1</a></li></ul>`,
      );

    applyArchetypeSwap(
      document,
      [feature("swap", "Swap", { level: 5, replaces: ["bond-su"] })],
      archetypeName,
    );

    const swapped = document.getElementById("swap");
    expect(swapped?.querySelector(".trait-catalog-toggle")).toBeNull();
    expect(swapped?.querySelector(".trait-catalog-wrapper")).toBeNull();
    expect(swapped?.querySelector(".talent-source")).toBeNull();
    expect(swapped?.querySelector(".badge--archetype")?.textContent).toBe(
      "Arc",
    );
    expect(swapped?.dataset.level).toBe("5");
    expect(document.querySelector(".toc-sub-list")).toBeNull();
  });

  it("recomputes Base Attack Bonus cells when an active feature overrides babProgression", () => {
    document.body.innerHTML = `
      <table class="class-progression-table">
        <thead><tr><th>Level</th><th>Base Attack Bonus</th><th>Special</th></tr></thead>
        <tbody>
          <tr><td>1st</td><td>+0</td><td>${link("bond-su", "Bond (Su)")}</td></tr>
          <tr><td>2nd</td><td>+1</td><td>${link("trick", "Trick")}</td></tr>
          <tr><td>3rd</td><td>+2</td><td>${link("training", "Training")}</td></tr>
          <tr><td>4th</td><td>+3</td><td>—</td></tr>
        </tbody>
      </table>
      <main>${BASE.map(card).join("")}</main>`;

    applyArchetypeSwap(
      document,
      [
        feature("bab", "Reduced BAB", {
          classOverrides: { babProgression: "half" },
        }),
      ],
      archetypeName,
    );

    expect(texts(".class-progression-table td:nth-child(2)")).toEqual([
      "+0",
      "+1",
      "+1",
      "+2",
    ]);
    expect(
      document.querySelectorAll(".class-progression-table .override-text"),
    ).toHaveLength(4);
  });

  it("appends classSkills delta sentences beneath the retained base class skill list without inline crimson styles", () => {
    document.body.innerHTML = `
      <p><strong>Class Skills:</strong> <span id="class-val-classSkills">Acrobatics, Bluff, Spellcraft</span></p>
      <main>${BASE.map(card).join("")}</main>`;

    const delta =
      "The spirit mender removes Acrobatics from her list of class skills and adds Heal to her list of class skills.";
    const restore = snapshotClassPage(document);
    applyArchetypeSwap(
      document,
      [
        feature("skills", "Class Skills", {
          classOverrides: { classSkills: delta },
        }),
      ],
      archetypeName,
    );

    const skillsEl = document.getElementById("class-val-classSkills");
    expect(skillsEl?.textContent).toContain("Acrobatics, Bluff, Spellcraft");
    const note = skillsEl?.querySelector<HTMLElement>(".class-override-note");
    expect(note?.textContent).toBe(delta);
    expect(note?.getAttribute("style")).toBeNull();

    restore();
    expect(skillsEl?.textContent).toBe("Acrobatics, Bluff, Spellcraft");
    expect(skillsEl?.querySelector(".class-override-note")).toBeNull();
  });

  it("restores the server markup", () => {
    const before = document.body.innerHTML;
    const restore = snapshotClassPage(document);
    applyArchetypeSwap(
      document,
      [
        feature("early", "Early", { replaces: ["bond-su", "trick"] }),
        feature("new", "New"),
        feature("tweak", "Tweak", { alters: ["training"] }),
      ],
      archetypeName,
    );
    restore();

    expect(visibleCards()).toEqual(["bond-su", "trick", "training"]);
    expect(special()).toEqual([
      "Bond (Su)",
      "Trick",
      "Training",
      "Bond +2 (acid, cold), trick",
    ]);
    expect(document.querySelectorAll(".archetype-annotation")).toHaveLength(0);
    expect(document.body.innerHTML.replaceAll(' style=""', "")).toBe(before);
  });
});

describe("plain table cells", () => {
  const names = new Map([
    ["channel", "Channel"],
    ["channel-energy", "Channel Energy (Su)"],
  ]);

  it("splits on commas outside parentheses", () => {
    expect(splitCellText("Bond (+3, 2x), Trick")).toEqual([
      "Bond (+3, 2x)",
      "Trick",
    ]);
  });

  it("finds the sub-ability that the source table names", () => {
    const source =
      "Dragon bond (advanced bite) dragon caller (medium), drake talent";
    expect(sourceSubAbility(source, "bond", "Dragon Bond (Su)")).toBe(
      "Dragon bond (advanced bite)",
    );
    expect(sourceSubAbility(source, "talent", "Drake Talent")).toBeUndefined();
    expect(sourceSubAbility(undefined, "bond", "Dragon Bond")).toBeUndefined();
  });

  it("matches the longest base feature name as a whole word", () => {
    expect(matchBaseFeature("Channel energy 2d6", names)).toBe(
      "channel-energy",
    );
    expect(matchBaseFeature("Channeling", names)).toBeUndefined();
  });

  it("matches plural base feature names and curly apostrophes against table entries", () => {
    const pluralNames = new Map([
      ["bonus-feats", "Bonus Feats"],
      ["wraith-haunts", "Wraith Haunts"],
      ["thiefs-mark", "Thief’s Mark (Ex)"],
    ]);
    expect(matchBaseFeature("Bonus feat", pluralNames)).toBe("bonus-feats");
    expect(matchBaseFeature("Wraith haunt", pluralNames)).toBe("wraith-haunts");
    expect(matchBaseFeature("thief's mark +1", pluralNames)).toBe(
      "thiefs-mark",
    );
  });

  it("merges recurring specialSource base features and unlinked entries without duplicating L1 summaries", () => {
    const baseNames = new Map([
      ["technician-inventions", "Inventions"],
      ["technician-danger-sense", "Danger Sense (Ex)"],
      ["shifter-spell-pool", "Spell Pool"],
    ]);
    const techCell = buildSpecialCell(
      [{ id: "technician-danger-sense", name: "Danger Sense (Ex)" }],
      "Danger sense +1, invention (2), improvements (3)",
      baseNames,
    );
    expect(techCell).toContain('href="#technician-danger-sense"');
    expect(techCell).toContain('href="#technician-inventions"');
    expect(techCell).toContain(">invention (2)</a>");
    expect(techCell).toContain("improvements (3)");

    const shifterCell = buildSpecialCell(
      [{ id: "shifter-spell-pool", name: "Spell Pool" }],
      "Spell pool, spell points",
      baseNames,
    );
    expect(shifterCell).not.toContain("spell points");

    const advisorCell = buildSpecialCell(
      [{ id: "advisor-lessons", name: "Advisor Lessons" }],
      "Factotum +1, lesson",
      new Map([["advisor-lessons", "Advisor Lessons"]]),
    );
    expect(advisorCell).not.toContain("lesson<");
    expect(advisorCell).not.toMatch(/,\s*lesson$/);
    expect(advisorCell).toContain("Factotum +1");

    const escapedCell = buildSpecialCell(
      [],
      "<script>alert(1)</script>",
      new Map(),
    );
    expect(escapedCell).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("keeps both non-exclusive archetypes when stacking replacements at different levels", () => {
    applyArchetypeSwap(
      document,
      [
        feature("alpha", "Alpha", {
          archetypeId: "one",
          level: 1,
          replaces: ["bond-su"],
          mutuallyExclusive: false,
        }),
        feature("beta", "Beta", {
          archetypeId: "two",
          level: 3,
          replaces: ["bond-su"],
          mutuallyExclusive: false,
        }),
      ],
      (id) => id.toUpperCase(),
    );

    expect(special()[3]).toBe("Alpha, Beta, trick");
  });

  it("matches SHORT_BASE_ALIASES in matchBaseFeature and links specialSource when featsAtLevel is empty", () => {
    const names = new Map([
      ["reaper-reaper-cult", "Reaper Cult"],
      ["eliciter-emotions", "Emotions"],
    ]);
    expect(matchBaseFeature("Cult (ability)", names)).toBe(
      "reaper-reaper-cult",
    );
    const cell = buildSpecialCell([], "Emotion", names);
    expect(cell).toContain('href="#eliciter-emotions"');
    expect(cell).toContain(">Emotion</a>");
  });

  it("keeps dedicated progression-column features like Magic Talents when only level 1 is replaced", () => {
    document.body.innerHTML = `
      <table class="class-progression-table">
        <thead><tr><th>Level</th><th>Special</th><th>Magic Talents</th></tr></thead>
        <tbody>
          <tr><td>1st</td><td class="col-special"><a href="#casting" class="table-feature-link">Casting</a></td><td>0 (+2)</td></tr>
          <tr><td>2nd</td><td class="col-special">—</td><td>1</td></tr>
          <tr><td>3rd</td><td class="col-special">—</td><td>1</td></tr>
          <tr><td>4th</td><td class="col-special">—</td><td>2</td></tr>
        </tbody>
      </table>
      <div class="class-features-section">
        ${card({ id: "casting", name: "Casting", level: 1 })}
        ${card({ id: "magic-talents", name: "Magic Talents", level: 1 })}
      </div>
    `;
    applyArchetypeSwap(
      document,
      [
        feature("resizer-size", "Size Focus", {
          archetypeId: "resizer",
          level: 1,
          replaces: ["magic-talents"],
          html: "<p>This ability replaces the magic talent gained at 1st level.</p>",
        }),
      ],
      (id) => id,
    );
    const mtCard = document.getElementById("magic-talents");
    expect(mtCard?.style.display).not.toBe("none");
  });

  it("prefers a level-bound replacer over an unbound compatible replacer at that exact level", () => {
    applyArchetypeSwap(
      document,
      [
        feature("unbound-bf", "Bonus Feats", {
          archetypeId: "casting-raveler",
          level: 1,
          replaces: ["bond-su"],
          compatibleWith: ["card-caster"],
          html: "<p>This replaces bond.</p>",
        }),
        feature("bound-l4", "Deckmaster", {
          archetypeId: "card-caster",
          level: 4,
          replaces: ["bond-su"],
          compatibleWith: ["casting-raveler"],
          html: "<p>This replaces the bond gained at 4th level.</p>",
        }),
      ],
      (id) => id,
    );
    expect(special()[0]).toBe("Bonus Feats");
    expect(special()[3]).toBe("Deckmaster, trick");
  });

  it("updates linked class feature headings on swap and restores the original base link", () => {
    document.body.innerHTML = `
      <main>
        <div class="class-feature" id="bond-su" data-name="Bond (Su)" data-level="1">
          <h2 class="class-feature-heading">
            <span><a class="class-feature-name-link" href="/power/classes/shifter/features/bond-su/">Bond (Su)</a> <span class="class-feature-sep">|</span><span class="class-feature-level"> 1st</span></span>
            <span class="talent-source">Core</span>
          </h2>
          <div class="entry-description"><p>Base Bond rules.</p></div>
        </div>
      </main>
    `;
    const restore = snapshotClassPage(document);

    applyArchetypeSwap(
      document,
      [
        feature("shadow-bond", "Shadow Bond", {
          archetypeId: "shadow-arc",
          level: 1,
          replaces: ["bond-su"],
          href: "/power/classes/shifter/shadow-arc/shadow-bond/",
        }),
        feature("extra-gift", "Extra Gift", {
          archetypeId: "shadow-arc",
          level: 2,
          replaces: ["bond-su"],
        }),
      ],
      () => "Shadow Arc",
    );

    const swappedLink = document.querySelector<HTMLAnchorElement>(
      "#shadow-bond .class-feature-name-link",
    );
    expect(swappedLink?.textContent).toBe("Shadow Bond");
    expect(swappedLink?.getAttribute("href")).toBe(
      "/power/classes/shifter/shadow-arc/shadow-bond/",
    );

    // Features without an href replace the anchor cleanly with plain text
    expect(
      document.querySelector("#extra-gift .class-feature-name-link"),
    ).toBeNull();
    expect(
      texts("#extra-gift .class-feature-heading > span:first-child"),
    ).toEqual(["Extra Gift | 2nd"]);

    restore();
    const restoredLink = document.querySelector<HTMLAnchorElement>(
      "#bond-su .class-feature-name-link",
    );
    expect(restoredLink?.textContent).toBe("Bond (Su)");
    expect(restoredLink?.getAttribute("href")).toBe(
      "/power/classes/shifter/features/bond-su/",
    );
  });

  it("parses single-level data-level attributes when picking the lowest-level base slot", () => {
    document.body.innerHTML = `
      <main>
        ${card({ id: "high-lvl", name: "High Feature", level: 5 })}
        ${card({ id: "low-lvl", name: "Low Feature", level: 1 })}
      </main>
    `;

    applyArchetypeSwap(
      document,
      [
        feature("swap-slot", "Swap Slot", {
          level: 1,
          replaces: ["high-lvl", "low-lvl"],
        }),
      ],
      archetypeName,
    );

    // low-lvl (data-level="1") must be chosen over high-lvl (data-level="5")
    expect(visibleCards()).toEqual(["swap-slot"]);
    const highCard = document.getElementById("high-lvl");
    expect(highCard?.style.display).toBe("none");
    expect(document.getElementById("low-lvl")).toBeNull();
  });

  it("handles mixed single-level, multi-level, empty, and malformed data-level attributes safely", () => {
    document.body.innerHTML = `
      <main>
        <div class="class-feature" id="bad-lvl" data-name="Bad" data-level="{not-json">
          <h2 class="class-feature-heading"><span>Bad |<span class="class-feature-level"> —</span></span></h2>
        </div>
        <div class="class-feature" id="empty-lvl" data-name="Empty" data-level="">
          <h2 class="class-feature-heading"><span>Empty |<span class="class-feature-level"> —</span></span></h2>
        </div>
        <div class="class-feature" id="multi-lvl" data-name="Multi" data-level="[3,7]">
          <h2 class="class-feature-heading"><span>Multi |<span class="class-feature-level"> 3rd, 7th</span></span></h2>
        </div>
        <div class="class-feature" id="single-lvl" data-name="Single" data-level="2">
          <h2 class="class-feature-heading"><span>Single |<span class="class-feature-level"> 2nd</span></span></h2>
        </div>
      </main>
    `;

    applyArchetypeSwap(
      document,
      [
        feature("early-slot", "Early Slot", {
          level: 2,
          replaces: ["bad-lvl", "empty-lvl", "multi-lvl", "single-lvl"],
        }),
      ],
      archetypeName,
    );

    // single-lvl (2) beats multi-lvl (3), empty-lvl (99), and bad-lvl (99).
    expect(visibleCards()).toEqual(["early-slot"]);
    expect(document.getElementById("single-lvl")).toBeNull();
    expect(document.getElementById("multi-lvl")?.style.display).toBe("none");
    expect(document.getElementById("bad-lvl")?.style.display).toBe("none");
  });

  it("escapes special characters in rail TOC data-toc-section selectors", () => {
    document.body.innerHTML = `
      <main>
        <div class="class-feature" id='weird"id' data-name="Weird" data-level="1">
          <h2 class="class-feature-heading"><span>Weird |<span class="class-feature-level"> 1st</span></span></h2>
        </div>
      </main>
      <ul class="toc-list">
        <li class="toc-category" data-toc-section='weird"id'><a href='#weird"id' class="toc-cat-link"><span>Weird</span><span class="toc-cat-level">1st</span></a></li>
      </ul>
    `;

    expect(() =>
      applyArchetypeSwap(
        document,
        [feature("clean-id", "Clean", { replaces: ['weird"id'] })],
        archetypeName,
      ),
    ).not.toThrow();
    expect(
      document.querySelector('.toc-category[data-toc-section="clean-id"]'),
    ).not.toBeNull();
  });
});
