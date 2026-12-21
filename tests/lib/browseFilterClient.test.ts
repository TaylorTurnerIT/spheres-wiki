// @vitest-environment happy-dom

import {
  BROWSE_SSR_CAP,
  type BrowseRow,
  browseTailResponse,
} from "@spheres-wiki/core/lib/browseRow";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { initSpheresClientEntryPolicy } from "../../sites/spheres/src/spheres/clientEntryPolicy";

vi.mock("@spheres-wiki/core/lib/tomSelectInit", () => ({
  createTomSelect: () => ({ destroy: vi.fn(), setValue: vi.fn() }),
}));

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function jsonRes(body: unknown) {
  return {
    ok: true,
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

let idleCallback: IdleRequestCallback = () => {};

beforeAll(async () => {
  initSpheresClientEntryPolicy();
  await import("@spheres-wiki/core/lib/browseFilterClient");
});

beforeEach(() => {
  history.replaceState({}, "", "/feats/");
  window.requestIdleCallback = vi.fn((cb) => {
    idleCallback = cb;
    return 1;
  });
  document.body.innerHTML = `
    <div data-browse-root="feats" data-tail-url="/feats/data.json" data-search-text-url="/feats/search-text.json">
      <h1 id="feats-heading" data-browse-noun="Feats">Browse All Feats</h1>
      <input id="feats-search" />
      <input id="feats-desc" type="checkbox" />
      <select id="feats-system"><option value=""></option></select>
      <select id="feats-category"><option value=""></option></select>
      <select id="feats-tags" multiple></select>
      <button id="feats-reset" type="button">Reset</button>
      <div id="feats-empty" hidden><span class="browse-empty-msg"></span></div>
      <div id="feats-table">
        <table>
          <thead>
            <tr>
              <th data-sort-col="name" data-sort-type="text" aria-sort="none">
                <button type="button" data-sort-trigger="name">Name</button>
              </th>
            </tr>
          </thead>
          <tbody class="browse-letter-group" data-letter="A">
            <tr class="browse-row power" data-name="alpha" data-search="alpha" data-system="power" data-category="general" data-tags="" data-href="/power/feats/general/alpha/">
              <td>Alpha</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p data-browse-tail-status>Loading remaining feats…</p>
    </div>
  `;
});

afterEach(() => {
  document.dispatchEvent(new Event("astro:before-swap"));
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("browseFilterClient non-2xx handling (#23)", () => {
  it("keeps SSR rows on non-2xx tail fetch and retries on click", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 502 })
      .mockResolvedValueOnce(
        jsonRes({
          cap: 1,
          total: 2,
          labels: {},
          tail: [
            {
              n: "Beta Feat",
              u: "/power/feats/general/beta/",
              sys: "power",
              k: "power",
              sl: "Spheres of Power",
              cat: "general",
              cl: "General",
              t: [],
              p: "",
              m: "Summary",
              q: "beta feat",
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    const status = document.querySelector<HTMLElement>(
      "[data-browse-tail-status]",
    );
    if (!status) throw new Error("Missing browse tail status element");
    expect(status.dataset.state).toBe("error");
    expect(status.textContent).toContain("retry");
    expect(document.querySelectorAll(".browse-row")).toHaveLength(1);

    status.click();
    await vi.waitFor(() => {
      expect(status.dataset.state).toBe("done");
    });
    expect(status.hidden).toBe(true);
    expect(status.textContent).toBe("");
    expect(document.querySelectorAll(".browse-row")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries feat description fetch after a non-2xx error", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce(
        jsonRes({
          "/power/feats/general/alpha/": "special fire keyword",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const desc = document.querySelector<HTMLInputElement>("#feats-desc");
    if (!desc) throw new Error("Missing description checkbox");
    desc.checked = true;
    desc.dispatchEvent(new Event("change"));
    await flush();

    // First fetch failed; toggling again must retry instead of caching empty {}
    desc.checked = false;
    desc.dispatchEvent(new Event("change"));
    await flush();
    desc.checked = true;
    desc.dispatchEvent(new Event("change"));
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("hides disabled publisher and april-fools rows across SSR and tail loads (#90)", async () => {
    localStorage.setItem("pref:hidden-publishers", '["studio-m"]');
    localStorage.setItem("pref:show-april-fools", "false");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonRes({
          cap: 1,
          total: 3,
          labels: {},
          tail: [
            {
              n: "Baron Feat",
              u: "/power/feats/general/baron-feat/",
              sys: "power",
              k: "power",
              sl: "Spheres of Power",
              cat: "general",
              cl: "General",
              t: [],
              p: "",
              m: "Studio M",
              q: "baron feat",
              pr: "pub:studio-m",
            },
            {
              n: "Jester Feat",
              u: "/might/feats/combat/jester-feat/",
              sys: "might",
              k: "might",
              sl: "Spheres of Might",
              cat: "combat",
              cl: "Combat",
              t: [],
              p: "",
              m: "Joke",
              q: "jester feat",
              pr: "pub:drop-dead-studios april-fools",
            },
          ],
        }),
      ),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    const status = document.querySelector<HTMLElement>(
      "[data-browse-tail-status]",
    );
    await vi.waitFor(() => {
      expect(status?.dataset.state).toBe("done");
    });

    const visibleRows = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-row"),
    ).filter((r) => !r.hidden);
    expect(visibleRows).toHaveLength(1);
    expect(visibleRows[0]?.dataset.name).toBe("alpha");
    expect(status?.hidden).toBe(true);
    expect(status?.textContent).toBe("");
  });

  it("enforces mutually exclusive Power edition filtering across feat browse rows", async () => {
    const tbody = document.querySelector(".browse-letter-group");
    if (!tbody) throw new Error("Missing browse letter group");
    tbody.innerHTML = `
      <tr class="browse-row power" data-name="alpha ultimate" data-search="alpha ultimate" data-system="power" data-provenance="pub:drop-dead-studios edition:ultimate" data-category="general" data-tags="" data-href="/power/feats/general/alpha-ult/"><td>Alpha Ultimate</td></tr>
      <tr class="browse-row power" data-name="alpha original" data-search="alpha original" data-system="power" data-provenance="pub:drop-dead-studios edition:original" data-category="general" data-tags="" data-href="/power/feats/general/alpha-orig/"><td>Alpha Original</td></tr>
      <tr class="browse-row champ" data-name="alpha champions" data-search="alpha champions" data-system="champions" data-provenance="pub:drop-dead-studios" data-category="general" data-tags="" data-href="/champions/feats/general/alpha-champ/"><td>Alpha Champions</td></tr>
    `;

    // Default Ultimate mode
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    let visibleNames = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-row"),
    )
      .filter((r) => !r.hidden)
      .map((r) => r.dataset.name);
    expect(visibleNames).toEqual(["alpha ultimate", "alpha champions"]);

    // Original mode
    document.dispatchEvent(new Event("astro:before-swap"));
    localStorage.setItem("pref:power-edition", "original");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    visibleNames = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-row"),
    )
      .filter((r) => !r.hidden)
      .map((r) => r.dataset.name);
    expect(visibleNames).toEqual(["alpha original", "alpha champions"]);
  });

  it("re-applies active sort order after lazy-loaded tail rows are appended", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonRes({
          cap: 1,
          total: 3,
          labels: {},
          tail: [
            {
              n: "Aardvark Feat",
              u: "/power/feats/general/aardvark-feat/",
              sys: "power",
              k: "power",
              sl: "Spheres of Power",
              cat: "general",
              cl: "General",
              t: [],
              p: "",
              m: "Summary A",
              q: "aardvark feat",
            },
            {
              n: "Zebra Feat",
              u: "/power/feats/general/zebra-feat/",
              sys: "power",
              k: "power",
              sl: "Spheres of Power",
              cat: "general",
              cl: "General",
              t: [],
              p: "",
              m: "Summary Z",
              q: "zebra feat",
            },
          ],
        }),
      ),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    // User switches to descending sort before the tail finishes loading
    const nameSort = document.querySelector<HTMLButtonElement>(
      '[data-sort-trigger="name"]',
    );
    if (!nameSort) throw new Error("Missing name sort button");
    nameSort.click();
    nameSort.click();

    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await vi.waitFor(() => {
      expect(
        document.querySelector<HTMLElement>("[data-browse-tail-status]")
          ?.dataset.state,
      ).toBe("done");
    });

    const letters = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-letter-group"),
    ).map((group) => group.dataset.letter);
    const names = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-row"),
    ).map((row) => row.dataset.name);

    expect(letters).toEqual(["Z", "A"]);
    expect(names).toEqual(["zebra feat", "alpha", "aardvark feat"]);
    expect(
      document
        .querySelector('[data-sort-col="name"]')
        ?.getAttribute("aria-sort"),
    ).toBe("descending");
  });
});

describe("browseFilterClient continuous table, jump strip, and reset bar", () => {
  function mountNavigation(): void {
    document.querySelector("#feats-table")?.insertAdjacentHTML(
      "beforebegin",
      `<div id="feats-active-bar" hidden>
         <button id="feats-active-reset" type="button">Reset filters</button>
       </div>
       <nav id="feats-jump">
         <button type="button" data-letter-jump="A">A</button>
         <button type="button" data-letter-jump="B">B</button>
         <button type="button" data-letter-jump="Q">Q</button>
       </nav>`,
    );
  }

  function stubTail(): void {
    const row = (name: string) => ({
      n: name,
      u: `/power/feats/general/${name.toLowerCase().replace(" ", "-")}/`,
      sys: "power",
      k: "power",
      sl: "Spheres of Power",
      cat: "general",
      cl: "General",
      t: [],
      p: "",
      m: "Summary",
      q: name.toLowerCase(),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonRes({
          cap: 1,
          total: 3,
          labels: {},
          tail: [row("Beta One"), row("Beta Two")],
        }),
      ),
    );
  }

  /** Record which elements the client scrolls into view. */
  function spyOnScroll(): Element[] {
    const scrolled: Element[] = [];
    vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(
      function (this: HTMLElement) {
        scrolled.push(this);
      },
    );
    return scrolled;
  }

  const jumpButton = (letter: string) =>
    document.querySelector<HTMLButtonElement>(
      `[data-letter-jump="${letter}"]`,
    ) as HTMLButtonElement;

  it("loads the tail on jump, adds rows without dividers, and disables empty letters", async () => {
    mountNavigation();
    stubTail();
    const scrolled = spyOnScroll();

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    // Letters beyond the server-rendered rows stay usable before the tail loads.
    expect(jumpButton("B").disabled).toBe(false);

    jumpButton("B").click();
    await new Promise((resolve) => setTimeout(resolve, 60));

    const group = document.querySelector('[data-letter="B"]');
    // The table is continuous: a letter group holds entry rows only.
    expect(document.querySelector("[data-letter-header]")).toBeNull();
    expect(group?.querySelectorAll("tr:not(.browse-row)")).toHaveLength(0);
    // Two alignments on the same row: before and after nearby rows render.
    const first = group?.querySelector(".browse-row");
    expect(scrolled).toEqual([first, first]);
    // Focus follows the jump so keyboard users continue from that row.
    expect(document.activeElement).toBe(
      group?.querySelector(".browse-name-link"),
    );
    expect(jumpButton("B").disabled).toBe(false);
    expect(jumpButton("Q").disabled).toBe(true);
    vi.restoreAllMocks();
  });

  it("jumps to the first row of a letter that the filters leave visible", async () => {
    mountNavigation();
    stubTail();
    const scrolled = spyOnScroll();
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    jumpButton("B").click();
    await new Promise((resolve) => setTimeout(resolve, 20));

    const search = document.getElementById("feats-search") as HTMLInputElement;
    search.value = "two";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    // Let the first jump finish its second alignment before recording.
    await new Promise((resolve) => setTimeout(resolve, 60));
    scrolled.length = 0;
    jumpButton("B").click();
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(
      new Set(scrolled.map((el) => (el as HTMLElement).dataset.name)),
    ).toEqual(new Set(["beta two"]));
    expect(document.activeElement?.textContent).toBe("Beta Two");
    vi.restoreAllMocks();
  });

  it("shows the reset bar only while a filter is active and results are non-empty", async () => {
    mountNavigation();
    stubTail();
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const bar = document.getElementById("feats-active-bar") as HTMLElement;
    const empty = document.getElementById("feats-empty") as HTMLElement;
    const search = document.getElementById("feats-search") as HTMLInputElement;
    expect(bar.hidden).toBe(true);

    search.value = "alpha";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(bar.hidden).toBe(false);
    expect(empty.hidden).toBe(true);
    expect(jumpButton("A").disabled).toBe(false);

    search.value = "zzz";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(bar.hidden).toBe(true);
    expect(empty.hidden).toBe(false);
    expect(jumpButton("A").disabled).toBe(true);

    document.getElementById("feats-active-reset")?.click();
    expect(search.value).toBe("");
    expect(bar.hidden).toBe(true);
    expect(empty.hidden).toBe(true);
    expect(jumpButton("A").disabled).toBe(false);
  });
});

describe("browseFilterClient mobile A–Z scrubbing", () => {
  const LETTERS = ["A", "B", "M"];
  /** Rail spans y 100–400, one 100px slot per letter. */
  const Y = { A: 150, B: 250, M: 350 };
  let scrolled: string[] = [];
  let narrow = true;

  function rect(top: number, bottom: number): DOMRect {
    return { top, bottom } as DOMRect;
  }

  function mountRail(): void {
    const buttons = LETTERS.map(
      (l) => `<button type="button" data-letter-jump="${l}">${l}</button>`,
    ).join("");
    document
      .querySelector("#feats-table")
      ?.insertAdjacentHTML(
        "beforebegin",
        `<nav id="feats-jump">${buttons}</nav><div id="feats-jump-loupe" hidden></div>`,
      );
    rail().getBoundingClientRect = () => rect(100, 400);
    LETTERS.forEach((letter, i) => {
      button(letter).getBoundingClientRect = () =>
        rect(100 + i * 100, 200 + i * 100);
    });
  }

  function tailResponse() {
    const row = (name: string) => ({
      n: name,
      u: `/power/feats/general/${name.toLowerCase()}/`,
      sys: "power",
      k: "power",
      sl: "Spheres of Power",
      cat: "general",
      cl: "General",
      t: [],
      p: "",
      m: "Summary",
      q: name.toLowerCase(),
    });
    return jsonRes({
      cap: 1,
      total: 3,
      labels: {},
      tail: [row("Beta"), row("Mu")],
    });
  }

  const rail = () => document.getElementById("feats-jump") as HTMLElement;
  const loupe = () =>
    document.getElementById("feats-jump-loupe") as HTMLElement;
  const button = (letter: string) =>
    document.querySelector<HTMLButtonElement>(
      `[data-letter-jump="${letter}"]`,
    ) as HTMLButtonElement;
  const activeLetters = () =>
    Array.from(
      rail().querySelectorAll<HTMLElement>('[data-active="true"]'),
      (el) => el.dataset.letterJump,
    );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

  function pointer(type: string, clientY: number, target: Element = rail()) {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      isPrimary: true,
      button: 0,
      clientY,
    });
    target.dispatchEvent(event);
    return event;
  }

  async function start(fetchMock = vi.fn().mockResolvedValue(tailResponse())) {
    mountRail();
    vi.stubGlobal("fetch", fetchMock);
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    return fetchMock;
  }

  beforeEach(() => {
    scrolled = [];
    narrow = true;
    vi.spyOn(window, "matchMedia").mockImplementation(
      () => ({ matches: narrow }) as MediaQueryList,
    );
    vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(
      function (this: HTMLElement) {
        scrolled.push(this.dataset.name ?? "");
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the loupe, follows the drag, and cleans up on release", async () => {
    const fetchMock = await start();

    const down = pointer("pointerdown", Y.A, button("A"));
    expect(down.defaultPrevented).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(loupe().hidden).toBe(false);
    expect(loupe().textContent).toBe("A");
    expect(loupe().style.getPropertyValue("--loupe-y")).toBe("150px");
    expect(activeLetters()).toEqual(["A"]);
    await settle();
    expect(new Set(scrolled)).toEqual(new Set(["alpha"]));

    scrolled = [];
    pointer("pointermove", Y.M);
    expect(loupe().textContent).toBe("M");
    expect(activeLetters()).toEqual(["M"]);
    await settle();
    expect(new Set(scrolled)).toEqual(new Set(["mu"]));

    // Movement inside one letter moves the loupe but does not scroll again.
    scrolled = [];
    pointer("pointermove", Y.M + 10);
    await settle();
    expect(loupe().style.getPropertyValue("--loupe-y")).toBe("360px");
    expect(scrolled).toEqual([]);
    // The drag never takes focus.
    expect(document.activeElement).toBe(document.body);

    pointer("pointerup", Y.M);
    expect(loupe().hidden).toBe(true);
    expect(activeLetters()).toEqual([]);
    pointer("pointermove", Y.B);
    expect(loupe().hidden).toBe(true);
  });

  it("clamps the loupe inside the rail", async () => {
    await start();
    pointer("pointerdown", 0);
    expect(loupe().textContent).toBe("A");
    expect(loupe().style.getPropertyValue("--loupe-y")).toBe("122px");
    pointer("pointermove", 999);
    expect(loupe().textContent).toBe("M");
    expect(loupe().style.getPropertyValue("--loupe-y")).toBe("378px");
    pointer("pointercancel", 999);
    expect(loupe().hidden).toBe(true);
    expect(activeLetters()).toEqual([]);
  });

  it("scrolls only to the newest letter once a slow tail arrives", async () => {
    let release: (value: unknown) => void = () => {};
    const fetchMock = await start(
      vi.fn().mockReturnValue(
        new Promise((resolve) => {
          release = resolve;
        }),
      ),
    );

    pointer("pointerdown", Y.B);
    pointer("pointermove", Y.M);
    pointer("pointerup", Y.M);
    await settle();
    expect(scrolled).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    release(tailResponse());
    await settle();
    expect(new Set(scrolled)).toEqual(new Set(["mu"]));
  });

  it("ignores the click after a gesture but keeps keyboard activation", async () => {
    await start();
    pointer("pointerdown", Y.B, button("B"));
    pointer("pointerup", Y.B, button("B"));
    await settle();

    scrolled = [];
    button("B").dispatchEvent(
      new MouseEvent("click", { bubbles: true, detail: 1 }),
    );
    await settle();
    expect(scrolled).toEqual([]);

    // Enter and Space send a click with no click count.
    button("B").click();
    await settle();
    expect(new Set(scrolled)).toEqual(new Set(["beta"]));
    expect(document.activeElement?.textContent).toBe("Beta");
  });

  it("leaves the horizontal desktop strip to plain clicks", async () => {
    narrow = false;
    await start();
    const down = pointer("pointerdown", Y.B, button("B"));
    expect(down.defaultPrevented).toBe(false);
    expect(loupe().hidden).toBe(true);
    pointer("pointerup", Y.B, button("B"));
    button("B").dispatchEvent(
      new MouseEvent("click", { bubbles: true, detail: 1 }),
    );
    await settle();
    expect(new Set(scrolled)).toEqual(new Set(["beta"]));
  });

  it("removes the pointer listeners on astro:before-swap", async () => {
    const fetchMock = await start();
    document.dispatchEvent(new Event("astro:before-swap"));

    const down = pointer("pointerdown", Y.M);
    pointer("pointermove", Y.B);
    await settle();

    expect(down.defaultPrevented).toBe(false);
    expect(loupe().hidden).toBe(true);
    expect(activeLetters()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(scrolled).toEqual([]);
  });
});

describe("browseFilterClient catalog endpoints and column sort", () => {
  const columns = [
    { key: "name", label: "Name", kind: "name" },
    { key: "category", label: "Category", kind: "text" },
    { key: "tags", label: "Tags", kind: "tags" },
    { key: "slot", label: "Slot", kind: "text" },
    { key: "price", label: "Price", kind: "text", sortType: "price" },
    { key: "cl", label: "CL", kind: "text", sortType: "number" },
    { key: "summary", label: "Summary", kind: "summary" },
  ];

  const tailRow = (
    name: string,
    price?: number,
    overrides: Partial<{ slot: string; cl: string; category: string }> = {},
  ) => ({
    n: name,
    u: `/power/magic-items/charm/${name.toLowerCase()}/`,
    sys: "power",
    k: "power",
    sl: "Power",
    cat: "charm",
    cl: "Charms",
    t: ["magic-item", "charm-item", "scaling"],
    dtg: ["magic-item", "scaling"],
    c: {
      category: overrides.category ?? "Charm",
      slot: overrides.slot ?? "Neck <tag>",
      price: price === undefined ? "Artifact" : `${price} gp`,
      cl: overrides.cl ?? "3rd",
    },
    p: "",
    m: "",
    q: name.toLowerCase(),
    ...(price === undefined ? {} : { pv: price }),
  });

  let fetchMock = vi.fn();

  beforeEach(async () => {
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.setAttribute("data-tail-url", "/items/data.json");
    root?.setAttribute("data-search-text-url", "/items/search-text.json");
    const heading = document.getElementById("feats-heading");
    heading?.setAttribute("data-browse-noun", "Magic Items");
    document
      .getElementById("feats-table")
      ?.setAttribute("data-columns", JSON.stringify(columns));
    const table = document.querySelector("#feats-table table");
    if (table) {
      table.querySelector("thead")?.remove();
      const thead = document.createElement("thead");
      const tr = document.createElement("tr");
      for (const col of columns) {
        const th = document.createElement("th");
        th.dataset.sortCol = col.key;
        th.dataset.sortType = col.sortType ?? "text";
        th.setAttribute("aria-sort", "none");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.sortTrigger = col.key;
        btn.textContent = col.label;
        th.appendChild(btn);
        tr.appendChild(th);
      }
      thead.appendChild(tr);
      table.prepend(thead);
    }
    const alphaRow = document.querySelector<HTMLElement>(".browse-row");
    if (alphaRow) {
      alphaRow.setAttribute("data-price", "500");
      alphaRow.innerHTML =
        '<td class="browse-cell browse-cell-name"><span class="browse-cell-label">Name</span>Alpha</td>' +
        '<td class="browse-cell browse-cell-category"><span class="browse-cell-label">Category</span>Wondrous</td>' +
        '<td class="browse-cell browse-cell-tags"><span class="browse-cell-label">Tags</span><span class="browse-tag-list"><a class="talent-tag">Power</a></span></td>' +
        '<td class="browse-cell browse-cell-slot"><span class="browse-cell-label">Slot</span>Belt</td>' +
        '<td class="browse-cell browse-cell-price"><span class="browse-cell-label">Price</span>500 gp</td>' +
        '<td class="browse-cell browse-cell-cl"><span class="browse-cell-label">CL</span>10th</td>' +
        '<td class="browse-cell browse-cell-summary"><span class="browse-cell-label">Summary</span><span class="browse-blank">—</span></td>';
    }
    document
      .getElementById("feats-table")
      ?.insertAdjacentHTML(
        "beforebegin",
        '<nav id="feats-jump"><button type="button" data-letter-jump="A">A</button></nav>',
      );
    fetchMock = vi.fn().mockResolvedValue(
      jsonRes({
        cap: 1,
        total: 4,
        labels: {},
        tail: [
          tailRow("Bauble", 900, { slot: "Wrists", cl: "18th" }),
          tailRow("Crown", undefined, { slot: "", cl: "Varies" }),
          tailRow("Dice", 100, { slot: "Neck <tag>", cl: "3rd" }),
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
  });

  const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
  const names = () =>
    Array.from(
      document.querySelectorAll<HTMLElement>(".browse-row"),
      (row) => row.dataset.name,
    );
  const ariaSort = (colKey: string) =>
    document
      .querySelector(`[data-sort-col="${colKey}"]`)
      ?.getAttribute("aria-sort");

  async function clickSort(colKey: string): Promise<void> {
    const btn = document.querySelector<HTMLButtonElement>(
      `[data-sort-trigger="${colKey}"]`,
    );
    if (!btn) throw new Error(`Missing sort trigger for ${colKey}`);
    btn.click();
    await settle();
  }

  it("loads the whole tail from the catalog's URL before a price column sort", async () => {
    expect(ariaSort("name")).toBe("none");
    expect(ariaSort("price")).toBe("none");

    await clickSort("price");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/items/data.json");
    expect(names()).toEqual(["dice", "alpha", "bauble", "crown"]);
    expect(ariaSort("price")).toBe("ascending");
    expect(ariaSort("name")).toBe("none");
    expect(
      document.querySelectorAll(".browse-flat-group .browse-row"),
    ).toHaveLength(4);
    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".browse-letter-group"),
        (group) => group.hidden,
      ).every(Boolean),
    ).toBe(true);
    expect(
      document.querySelector<HTMLButtonElement>("[data-letter-jump]")?.disabled,
    ).toBe(true);

    await clickSort("price");
    expect(names()).toEqual(["bauble", "alpha", "dice", "crown"]);
    expect(ariaSort("price")).toBe("descending");

    await clickSort("price");
    expect(names()).toEqual(["alpha", "bauble", "crown", "dice"]);
    expect(ariaSort("price")).toBe("none");
    expect(ariaSort("name")).toBe("none");
    expect(
      document.querySelector<HTMLElement>(".browse-flat-group")?.hidden,
    ).toBe(true);
    expect(
      document.querySelectorAll(".browse-flat-group .browse-row"),
    ).toHaveLength(0);
    expect(
      document.querySelector<HTMLButtonElement>("[data-letter-jump]")?.disabled,
    ).toBe(false);
  });

  it("cycles the name column through ascending, descending, and back to unsorted", async () => {
    expect(ariaSort("name")).toBe("none");

    await clickSort("name");
    expect(names()).toEqual(["alpha", "bauble", "crown", "dice"]);
    expect(ariaSort("name")).toBe("ascending");

    await clickSort("name");
    expect(names()).toEqual(["dice", "crown", "bauble", "alpha"]);
    expect(ariaSort("name")).toBe("descending");

    await clickSort("name");
    expect(names()).toEqual(["alpha", "bauble", "crown", "dice"]);
    expect(ariaSort("name")).toBe("none");
  });

  it("sorts text and numeric columns with blanks last and updates aria-sort", async () => {
    await clickSort("slot");
    expect(names()).toEqual(["alpha", "dice", "bauble", "crown"]);
    expect(ariaSort("slot")).toBe("ascending");
    expect(ariaSort("name")).toBe("none");

    await clickSort("slot");
    expect(names()).toEqual(["bauble", "dice", "alpha", "crown"]);
    expect(ariaSort("slot")).toBe("descending");

    await clickSort("cl");
    expect(names()).toEqual(["dice", "alpha", "bauble", "crown"]);
    expect(ariaSort("cl")).toBe("ascending");
    expect(ariaSort("slot")).toBe("none");

    await clickSort("cl");
    expect(names()).toEqual(["bauble", "alpha", "dice", "crown"]);
    expect(ariaSort("cl")).toBe("descending");

    await clickSort("cl");
    expect(names()).toEqual(["alpha", "bauble", "crown", "dice"]);
    expect(ariaSort("cl")).toBe("none");
    expect(ariaSort("name")).toBe("none");
  });

  /** Whether each letter group was hidden when it first entered the table. */
  function watchNewLetterGroups(): Record<string, boolean> {
    const added: Record<string, boolean> = {};
    const table = document.querySelector<HTMLElement>("#feats-table table");
    if (!table) throw new Error("missing table");
    const append = table.appendChild.bind(table);
    vi.spyOn(table, "appendChild").mockImplementation(
      <T extends Node>(node: T): T => {
        const group = node as unknown as HTMLElement;
        const letter = group.dataset?.letter;
        if (letter && !group.isConnected) added[letter] = group.hidden;
        return append(node) as T;
      },
    );
    return added;
  }

  it("keeps new letter groups hidden while a price sort loads the tail", async () => {
    const added = watchNewLetterGroups();
    await clickSort("price");

    expect(added).toEqual({ B: true, C: true, D: true });
  });

  it("shows new letter groups when the tail loads under a name sort", async () => {
    const added = watchNewLetterGroups();
    document.querySelector<HTMLButtonElement>("[data-letter-jump]")?.click();
    await settle();

    expect(added).toEqual({ B: false, C: false, D: false });
  });

  it("filters the price order and restores the letter groups afterwards", async () => {
    await clickSort("price");
    const search = document.getElementById("feats-search") as HTMLInputElement;
    search.value = "dice";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    const flat = document.querySelector<HTMLElement>(".browse-flat-group");
    expect(flat?.hidden).toBe(false);
    expect(flat?.querySelectorAll(".browse-row:not([hidden])")).toHaveLength(1);

    search.value = "";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    await clickSort("name");

    expect(flat?.hidden).toBe(true);
    expect(flat?.children).toHaveLength(0);
    expect(names()).toEqual(["alpha", "bauble", "crown", "dice"]);
    expect(ariaSort("name")).toBe("ascending");
    expect(ariaSort("price")).toBe("none");
    expect(
      document.querySelector<HTMLButtonElement>("[data-letter-jump]")?.disabled,
    ).toBe(false);
  });

  it("keeps non-default column sort accurate when unmounted tail rows materialize after clearing a filter", async () => {
    const search = document.getElementById("feats-search") as HTMLInputElement;
    search.value = "bauble";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    await settle();

    // Only SSR "alpha" and matching tail "bauble" are mounted; "crown" & "dice" remain unmounted.
    expect(document.querySelector('[data-name="dice"]')).toBeNull();
    expect(document.querySelector('[data-name="crown"]')).toBeNull();

    // Sort by price while filtered, then clear the search filter.
    await clickSort("price");
    search.value = "";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));

    // All 4 rows are now materialized and sorted ascending by price inside the flat group.
    expect(names()).toEqual(["dice", "alpha", "bauble", "crown"]);
    expect(
      document.querySelectorAll(".browse-flat-group .browse-row:not([hidden])"),
    ).toHaveLength(4);
  });

  it("renders tail rows with declarative columns, escaped cells, and zero fake tag pills", async () => {
    await clickSort("price");
    const row = document.querySelector<HTMLElement>('[data-name="dice"]');
    expect(row?.dataset.price).toBe("100");
    expect(row?.dataset.tags).toBe("magic-item charm-item scaling");
    expect(row?.querySelectorAll("td")).toHaveLength(7);
    expect(row?.querySelector(".browse-cell-category")?.textContent).toContain(
      "Charm",
    );
    expect(row?.querySelector(".browse-cell-slot")?.textContent).toContain(
      "Neck <tag>",
    );
    expect(row?.querySelector(".browse-cell-price")?.textContent).toContain(
      "100 gp",
    );
    expect(row?.querySelector(".browse-cell-cl")?.textContent).toContain("3rd");
    expect(row?.querySelectorAll(".browse-meta-badge")).toHaveLength(0);
    expect(
      Array.from(row?.querySelectorAll("[data-tag]") ?? [], (el) =>
        el.getAttribute("data-tag"),
      ),
    ).toEqual(["magic-item", "scaling"]);
    expect(
      document.querySelector<HTMLElement>('[data-name="crown"]')?.dataset.price,
    ).toBeUndefined();
  });

  it("fetches description text from the catalog's URL", async () => {
    const desc = document.getElementById("feats-desc") as HTMLInputElement;
    desc.checked = true;
    desc.dispatchEvent(new Event("change"));
    await settle();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/items/search-text.json");
  });

  it("renders tail cellTooltips buttons with escaped multiline data-tooltip", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonRes({
        cap: 1,
        total: 3,
        labels: {},
        tooltips: {
          "bonus-weapon": {
            title: 'Weapon "Bonus" Pricing',
            text: "Line 1\n+1: 2,000 gp · +6: 72,000 gp",
            ariaLabel: "Weapon Bonus Pricing table",
          },
        },
        tail: [
          {
            ...tailRow("Vorpal"),
            c: {
              category: "Weapon Special Ability",
              price: "+3 bonus",
              cl: "18th",
            },
            ct: { price: "bonus-weapon" },
          },
          tailRow("Dice", 100),
        ],
      }),
    );
    document.dispatchEvent(new Event("astro:before-swap"));
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    await clickSort("price");
    const vorpalTip = document.querySelector<HTMLButtonElement>(
      '[data-name="vorpal"] .browse-detail-tip',
    );
    expect(vorpalTip).not.toBeNull();
    expect(vorpalTip?.dataset.tooltip).toBe(
      "Line 1\n+1: 2,000 gp · +6: 72,000 gp",
    );
    expect(vorpalTip?.dataset.tooltipTitle).toBe('Weapon "Bonus" Pricing');
    expect(vorpalTip?.getAttribute("aria-label")).toBe(
      "Weapon Bonus Pricing table",
    );
    expect(vorpalTip?.querySelector("svg.info-icon")).not.toBeNull();
    expect(
      document.querySelector('[data-name="dice"] .browse-detail-tip'),
    ).toBeNull();
  });
});

describe("browseTailResponse tooltip deduplication", () => {
  const row = (
    id: string,
    detailTooltip?: BrowseRow["detailTooltip"],
  ): BrowseRow => ({
    key: `/power/magic-items/weapon-special-ability/${id}/`,
    id,
    name: id,
    system: "power",
    cssKey: "power",
    category: "weapon-special-ability",
    categoryLabel: "Weapon Special Abilities",
    sourceBook: "core",
    sourceBookTitle: "Core",
    provenance: "core",
    tags: ["magic-item", "weapon-special-ability"],
    detail: "+1 bonus",
    ...(detailTooltip ? { detailTooltip } : {}),
    summary: "",
    href: `/power/magic-items/weapon-special-ability/${id}/`,
  });

  it("omits tooltips when no tail row carries detailTooltip", async () => {
    const rows = Array.from({ length: BROWSE_SSR_CAP + 1 }, (_, i) =>
      row(`item-${i}`),
    );
    const json = await browseTailResponse(rows, new Map()).json();
    expect(json).not.toHaveProperty("tooltips");
    expect(json.tail[0]).not.toHaveProperty("dt");
  });

  it("deduplicates tooltips by key and emits dt on matching tail rows", async () => {
    const tip = {
      key: "bonus-weapon",
      title: "Weapon Bonus Pricing",
      text: "Table text",
      ariaLabel: "Weapon Bonus Pricing table",
    };
    const rows = [
      ...Array.from({ length: BROWSE_SSR_CAP }, (_, i) =>
        row(`head-${i}`, tip),
      ),
      row("tail-a", tip),
      row("tail-b", tip),
      row("tail-plain"),
    ];
    const json = await browseTailResponse(rows, new Map()).json();
    expect(Object.keys(json.tooltips)).toEqual(["bonus-weapon"]);
    expect(json.tooltips["bonus-weapon"]).toEqual({
      title: "Weapon Bonus Pricing",
      text: "Table text",
      ariaLabel: "Weapon Bonus Pricing table",
    });
    expect(json.tail[0].dt).toBe("bonus-weapon");
    expect(json.tail[1].dt).toBe("bonus-weapon");
    expect(json.tail[2]).not.toHaveProperty("dt");
  });
});

describe("browseFilterClient generalized catalogs (optional controls, hashMode, tail loading)", () => {
  it("works without system/category/tags/desc controls and makes no tail/desc fetches when URLs are absent", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    document.body.innerHTML = `
      <div data-browse-root="tags">
        <h1 id="tags-heading" data-browse-noun="Tags">Browse All Tags</h1>
        <input id="tags-search" />
        <button id="tags-reset" type="button">Reset</button>
        <div id="tags-empty" hidden><span class="browse-empty-msg"></span></div>
        <div id="tags-table">
          <table>
            <tbody class="browse-letter-group" data-letter="F">
              <tr class="browse-row" data-name="fire" data-search="fire power might" data-system="power might" data-category="general" data-tags="" data-href="/tags/fire/">
                <td>Fire</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    localStorage.setItem("pref:hidden-publishers", '["drop-dead-studios"]');

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await flush();

    expect(fetchMock).not.toHaveBeenCalled();
    // Provenance-free rows stay visible regardless of publisher filters
    const row = document.querySelector<HTMLElement>('[data-name="fire"]');
    expect(row?.hidden).toBe(false);
  });

  it("parses legacy #pages-power-rules hash when search is empty and formats headings without noun duplication", async () => {
    history.replaceState({}, "", "/pages/#pages-power-rules");
    document.body.innerHTML = `
      <div data-browse-root="pages" data-hash-mode="pages">
        <h1 id="pages-heading" data-browse-noun="Pages">Browse All Pages</h1>
        <input id="pages-search" />
        <select id="pages-system"><option value="power">Spheres of Power</option></select>
        <select id="pages-category">
          <option value="rules">Rules &amp; Subsystems</option>
          <option value="prestige-classes">Prestige Classes</option>
        </select>
        <button id="pages-reset" type="button">Reset</button>
        <div id="pages-empty" hidden><span class="browse-empty-msg"></span></div>
        <div id="pages-table">
          <table>
            <tbody class="browse-letter-group" data-letter="S">
              <tr class="browse-row power" data-name="spellcrafting" data-search="spellcrafting" data-system="power" data-category="rules" data-tags="" data-href="/power/articles/spellcrafting/"><td>Spellcrafting</td></tr>
            </tbody>
            <tbody class="browse-letter-group" data-letter="B">
              <tr class="browse-row power" data-name="bokor" data-search="bokor" data-system="power" data-category="prestige-classes" data-tags="" data-href="/power/classes/bokor/"><td>Bokor</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    expect(document.getElementById("pages-heading")?.textContent).toBe(
      "Browse Rules & Subsystems Pages",
    );
    expect(
      document.querySelector<HTMLElement>('[data-name="spellcrafting"]')
        ?.hidden,
    ).toBe(false);
    expect(
      document.querySelector<HTMLElement>('[data-name="bokor"]')?.hidden,
    ).toBe(true);
    expect(window.location.search).toBe("?system=power&category=rules");

    const category = document.getElementById(
      "pages-category",
    ) as HTMLSelectElement;
    category.value = "prestige-classes";
    category.dispatchEvent(new Event("change"));
    // Triggering apply via reset/search isn't needed if TomSelect isn't wired; check heading logic directly via search + category value
    const search = document.getElementById("pages-search") as HTMLInputElement;
    search.value = "bokor";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(document.getElementById("pages-heading")?.textContent).toBe(
      "Browse Prestige Classes",
    );
  });

  it("shows loading message instead of empty-state flash when searching before tail loads", async () => {
    let resolveFetch: (v: unknown) => void = () => {};
    const fetchMock = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const search = document.getElementById("feats-search") as HTMLInputElement;
    search.value = "zephyr";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const empty = document.getElementById("feats-empty") as HTMLElement;
    const emptyMsg = empty.querySelector(".browse-empty-msg") as HTMLElement;
    expect(empty.hidden).toBe(false);
    expect(emptyMsg.textContent).toBe("Loading remaining feats…");

    resolveFetch(
      jsonRes({
        cap: 1,
        total: 2,
        labels: {},
        tail: [
          {
            n: "Zephyr Strike",
            u: "/power/feats/general/zephyr-strike/",
            sys: "power",
            k: "power",
            sl: "Spheres of Power",
            cat: "general",
            cl: "General",
            t: [],
            p: "",
            m: "Summary",
            q: "zephyr strike",
          },
        ],
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(empty.hidden).toBe(true);
    expect(
      document.querySelector<HTMLElement>('[data-name="zephyr strike"]')
        ?.hidden,
    ).toBe(false);
  });

  it("clears the loading empty message when the tail fetch fails instead of staying stuck", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce(
        jsonRes({ cap: 1, total: 1, labels: {}, tail: [] }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const status = document.querySelector<HTMLElement>(
      "[data-browse-tail-status]",
    ) as HTMLElement;

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const search = document.getElementById("feats-search") as HTMLInputElement;
    search.value = "nomatch";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    await flush();

    const empty = document.getElementById("feats-empty") as HTMLElement;
    const emptyMsg = empty.querySelector(".browse-empty-msg") as HTMLElement;
    expect(empty.hidden).toBe(false);
    expect(emptyMsg.textContent).toBe(
      "No feats match your search and filters.",
    );
    expect(status.dataset.state).toBe("error");

    // Subsequent filter edits do not re-stick on loading or spam failed fetches.
    search.value = "stillnomatch";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(emptyMsg.textContent).toBe(
      "No feats match your search and filters.",
    );

    // Clicking the error status retries cleanly.
    status.click();
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(status.dataset.state).toBe("done");
    });
  });

  it("shows live visible counts and resets sort back to asc on resetFilters", async () => {
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.removeAttribute("data-tail-url");
    const tbody = document.querySelector(".browse-letter-group");
    if (!tbody) throw new Error("Missing tbody");
    tbody.innerHTML = `
      <tr class="browse-row power" data-name="alpha" data-search="alpha" data-system="power" data-category="general" data-tags="" data-href="/power/feats/general/alpha/"><td>Alpha</td></tr>
      <tr class="browse-row power" data-name="beta" data-search="beta" data-system="power" data-category="general" data-tags="" data-href="/power/feats/general/beta/"><td>Beta</td></tr>
    `;
    document.querySelector("#feats-table")?.insertAdjacentHTML(
      "beforebegin",
      `<p id="feats-count"></p>
       <div id="feats-active-bar" hidden>
         <span id="feats-active-text"></span>
         <button id="feats-active-reset" type="button">Reset filters</button>
       </div>`,
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const countEl = document.getElementById("feats-count") as HTMLElement;
    const activeBar = document.getElementById(
      "feats-active-bar",
    ) as HTMLElement;
    const activeText = document.getElementById(
      "feats-active-text",
    ) as HTMLElement;
    const nameSort = document.querySelector<HTMLButtonElement>(
      '[data-sort-trigger="name"]',
    ) as HTMLButtonElement;
    const search = document.getElementById("feats-search") as HTMLInputElement;

    expect(countEl.hidden).toBe(false);
    expect(countEl.textContent).toBe("Showing 2 feats");
    expect(activeBar.hidden).toBe(true);

    nameSort.click();
    await flush();
    expect(
      document
        .querySelector('[data-sort-col="name"]')
        ?.getAttribute("aria-sort"),
    ).toBe("ascending");

    nameSort.click();
    await flush();
    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".browse-row"),
        (r) => r.dataset.name,
      ),
    ).toEqual(["beta", "alpha"]);
    expect(
      document
        .querySelector('[data-sort-col="name"]')
        ?.getAttribute("aria-sort"),
    ).toBe("descending");

    search.value = "alpha";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(countEl.hidden).toBe(true);
    expect(activeBar.hidden).toBe(false);
    expect(activeText.textContent).toBe("Showing 1 of 2 feats");

    document.getElementById("feats-active-reset")?.click();
    expect(
      document
        .querySelector('[data-sort-col="name"]')
        ?.getAttribute("aria-sort"),
    ).toBe("none");
    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".browse-row"),
        (r) => r.dataset.name,
      ),
    ).toEqual(["alpha", "beta"]);
    expect(countEl.hidden).toBe(false);
    expect(countEl.textContent).toBe("Showing 2 feats");
  });

  it("keeps static headings intact when data-static-heading is set", async () => {
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.removeAttribute("data-tail-url");
    root?.setAttribute("data-browse-noun", "Entries");
    const heading = document.getElementById("feats-heading") as HTMLElement;
    heading.removeAttribute("data-browse-noun");
    heading.setAttribute("data-static-heading", "true");
    heading.textContent = "Combat";

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(heading.textContent).toBe("Combat");
  });

  it("defers eager idle tail fetch when data-tail-defer is set and loads on demand", async () => {
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.setAttribute("data-tail-defer", "true");
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonRes({
        cap: 1,
        total: 2,
        labels: {},
        tail: [
          {
            n: "Zeta Talent",
            u: "/power/alteration/zeta/",
            sys: "power",
            k: "power",
            sl: "Spheres of Power",
            cat: "talent",
            cl: "Talent",
            t: [],
            p: "Alteration",
            m: "Ultimate Spheres of Power",
            q: "zeta talent",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();

    const nameSort = document.querySelector<HTMLButtonElement>(
      '[data-sort-trigger="name"]',
    ) as HTMLButtonElement;
    nameSort.click();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".browse-row"),
        (r) => r.dataset.name,
      ),
    ).toEqual(["alpha", "zeta talent"]);

    nameSort.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".browse-row"),
        (r) => r.dataset.name,
      ),
    ).toEqual(["zeta talent", "alpha"]);
  });

  it("keeps the # letter group at the end when tail letters append in asc mode", async () => {
    const table = document.querySelector("#feats-table table");
    if (!table) throw new Error("Missing table");
    const hashGroup = document.createElement("tbody");
    hashGroup.className = "browse-letter-group";
    hashGroup.dataset.letter = "#";
    hashGroup.innerHTML = `<tr class="browse-row might" data-name="100,000 arrows" data-search="100,000 arrows" data-system="might" data-category="talent" data-tags="" data-href="/might/barrage/100-000-arrows/"><td>100,000 Arrows</td></tr>`;
    table.appendChild(hashGroup);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonRes({
        cap: 2,
        total: 4,
        labels: {},
        tail: [
          {
            n: "Delta Strike",
            u: "/might/duelist/delta/",
            sys: "might",
            k: "might",
            sl: "Spheres of Might",
            cat: "talent",
            cl: "Talent",
            t: [],
            p: "Duelist",
            m: "Spheres of Might",
            q: "delta strike",
          },
          {
            n: "Zeta Strike",
            u: "/might/duelist/zeta/",
            sys: "might",
            k: "might",
            sl: "Spheres of Might",
            cat: "talent",
            cl: "Talent",
            t: [],
            p: "Duelist",
            m: "Spheres of Might",
            q: "zeta strike",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".browse-letter-group"),
        (g) => g.dataset.letter,
      ),
    ).toEqual(["A", "D", "Z", "#"]);
  });

  it("shows and clears inline status when description text fetch fails then recovers", async () => {
    const descStatusEl = document.createElement("p");
    descStatusEl.id = "feats-desc-status";
    descStatusEl.setAttribute("role", "status");
    descStatusEl.hidden = true;
    const browseRoot = document.querySelector("[data-browse-root]");
    if (!browseRoot) throw new Error("Missing browse root");
    browseRoot.appendChild(descStatusEl);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce(
        jsonRes({
          "/power/feats/general/alpha/": "special keyword",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const desc = document.querySelector<HTMLInputElement>("#feats-desc");
    if (!desc) throw new Error("Missing desc checkbox");
    desc.checked = true;
    desc.dispatchEvent(new Event("change"));
    await flush();
    expect(descStatusEl.hidden).toBe(false);
    expect(descStatusEl.textContent).toContain("Couldn't load descriptions");

    desc.checked = false;
    desc.dispatchEvent(new Event("change"));
    await flush();
    expect(descStatusEl.hidden).toBe(true);
    expect(descStatusEl.textContent).toBe("");

    desc.checked = true;
    desc.dispatchEvent(new Event("change"));
    await flush();
    expect(descStatusEl.hidden).toBe(true);
  });

  it("filters tail rows in memory on active search without mounting non-matching groups, then materializes them when cleared", async () => {
    document.querySelector("#feats-table")?.insertAdjacentHTML(
      "beforebegin",
      `<p id="feats-count" data-total-count="4">Showing 1 of 4 feats</p>
       <div id="feats-active-bar" hidden>
         <span id="feats-active-text"></span>
         <button id="feats-active-reset" type="button">Reset filters</button>
       </div>
       <nav id="feats-jump">
         <button type="button" data-letter-jump="A">A</button>
         <button type="button" data-letter-jump="B">B</button>
         <button type="button" data-letter-jump="V">V</button>
         <button type="button" data-letter-jump="Z">Z</button>
       </nav>`,
    );
    localStorage.setItem("pref:hidden-publishers", '["studio-m"]');

    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonRes({
        cap: 1,
        total: 6,
        labels: {},
        tail: [
          {
            n: "Beta Bolt",
            u: "/power/feats/general/beta/",
            sys: "power",
            k: "power",
            sl: "Spheres of Power",
            cat: "general",
            cl: "General",
            t: [],
            p: "",
            m: "Beta",
            q: "beta bolt",
          },
          {
            n: "Hidden Studio M",
            u: "/power/feats/general/hidden-studio-m/",
            sys: "power",
            k: "power",
            sl: "Spheres of Power",
            cat: "general",
            cl: "General",
            t: [],
            p: "",
            m: "Excluded",
            q: "hidden studio m",
            pr: "pub:studio-m",
          },
          {
            n: "Vampire Bite",
            u: "/power/feats/general/vampire-bite/",
            sys: "power",
            k: "power",
            sl: "Spheres of Power",
            cat: "general",
            cl: "General",
            t: [],
            p: "",
            m: "Vampire",
            q: "vampire bite",
          },
          {
            n: "Vital Strike",
            u: "/power/feats/general/vital-strike/",
            sys: "power",
            k: "power",
            sl: "Spheres of Power",
            cat: "general",
            cl: "General",
            t: [],
            p: "",
            m: "Vital",
            q: "vital strike",
          },
          {
            n: "Vortex",
            u: "/power/feats/general/vortex/",
            sys: "power",
            k: "power",
            sl: "Spheres of Power",
            cat: "general",
            cl: "General",
            t: [],
            p: "",
            m: "Vortex",
            q: "vortex",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const added = new Map<string, boolean>();
    const table = document.querySelector<HTMLElement>("#feats-table table");
    if (!table) throw new Error("Missing feats table");
    const append = table.appendChild.bind(table);
    vi.spyOn(table, "appendChild").mockImplementation(
      <T extends Node>(node: T): T => {
        const group = node as unknown as HTMLElement;
        const letter = group.dataset?.letter;
        if (letter && !group.isConnected) added.set(letter, group.hidden);
        return append(node) as T;
      },
    );

    const search = document.querySelector<HTMLInputElement>("#feats-search");
    if (!search) throw new Error("Missing search input");
    search.value = "vital";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    await flush();

    // Only the matching letter group and row are constructed & appended.
    expect(added.has("B")).toBe(false);
    expect(added.get("V")).toBe(false);
    expect(
      document.querySelector('.browse-row[data-name="beta bolt"]'),
    ).toBeNull();
    expect(
      document.querySelector('.browse-row[data-name="vampire bite"]'),
    ).toBeNull();
    expect(
      document.querySelector('.browse-row[data-name="vortex"]'),
    ).toBeNull();
    expect(
      document.querySelector<HTMLElement>(
        '.browse-row[data-name="vital strike"]',
      )?.hidden,
    ).toBe(false);
    // Exact eligible count includes unmounted eligible tail rows and excludes
    // the preference-hidden row (1 SSR + 4 eligible tail = 5 eligible).
    expect(document.getElementById("feats-active-text")?.textContent).toBe(
      "Showing 1 of 5 feats",
    );
    expect(
      document.querySelector<HTMLButtonElement>('[data-letter-jump="B"]')
        ?.disabled,
    ).toBe(true);
    expect(
      document.querySelector<HTMLButtonElement>('[data-letter-jump="V"]')
        ?.disabled,
    ).toBe(false);

    // Clearing the filter materializes remaining eligible tail rows in exact
    // alphabetical order (both across letter groups and inside letter V).
    document.getElementById("feats-active-reset")?.click();
    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".browse-letter-group"),
        (g) => g.dataset.letter,
      ),
    ).toEqual(["A", "B", "V"]);
    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(
          '.browse-letter-group[data-letter="V"] .browse-row',
        ),
        (r) => r.dataset.name,
      ),
    ).toEqual(["vampire bite", "vital strike", "vortex"]);
    expect(
      document.querySelector('.browse-row[data-name="hidden studio m"]'),
    ).toBeNull();
    expect(document.getElementById("feats-count")?.textContent).toBe(
      "Showing 5 feats",
    );
    expect(
      document.querySelector<HTMLButtonElement>('[data-letter-jump="B"]')
        ?.disabled,
    ).toBe(false);
    vi.restoreAllMocks();
  });

  it("skips redundant DOM hidden mutations on default unfiltered initial load while still applying URL filters and preferences", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(jsonRes({ cap: 2, total: 2, labels: {}, tail: [] })),
    );
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.setAttribute("data-tail-defer", "true");
    document
      .querySelector("#feats-table")
      ?.insertAdjacentHTML(
        "beforebegin",
        '<p id="feats-count" data-total-count="300">Showing 2 of 300 feats</p>',
      );
    const tbody = document.querySelector<HTMLElement>(".browse-letter-group");
    if (!tbody) throw new Error("Missing tbody");
    const search = document.getElementById("feats-search") as HTMLInputElement;
    tbody.innerHTML = `
      <tr class="browse-row power" data-name="alpha" data-search="alpha" data-system="power" data-provenance="pub:drop-dead-studios edition:ultimate" data-category="general" data-tags="" data-href="/power/feats/general/alpha/"><td>Alpha</td></tr>
      <tr class="browse-row might" data-name="alacrity" data-search="alacrity" data-system="might" data-provenance="pub:drop-dead-studios" data-category="combat" data-tags="" data-href="/might/feats/combat/alacrity/"><td>Alacrity</td></tr>
    `;

    const hiddenWrites: string[] = [];
    const watchHidden = (el: HTMLElement, label: string) => {
      const proto = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        "hidden",
      );
      if (!proto?.get || !proto.set) return;
      Object.defineProperty(el, "hidden", {
        configurable: true,
        get() {
          return proto.get?.call(this);
        },
        set(value: boolean) {
          hiddenWrites.push(`${label}=${value}`);
          proto.set?.call(this, value);
        },
      });
    };
    document.querySelectorAll<HTMLElement>(".browse-row").forEach((row) => {
      watchHidden(row, row.dataset.name ?? "row");
    });
    watchHidden(tbody, "group-A");
    const replaceStateSpy = vi.spyOn(history, "replaceState");

    // 1. Default unfiltered load with zero default-hidden rows: zero mutations.
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(hiddenWrites).toEqual([]);
    expect(replaceStateSpy).not.toHaveBeenCalled();

    // 2. Active URL filter bypasses fast-path and hides non-matching row immediately.
    document.dispatchEvent(new Event("astro:before-swap"));
    history.replaceState({}, "", "/feats/?q=alpha");
    replaceStateSpy.mockClear();
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(hiddenWrites).toContain("alacrity=true");
    expect(
      document.querySelector<HTMLElement>('[data-name="alpha"]')?.hidden,
    ).toBe(false);
    expect(
      document.querySelector<HTMLElement>('[data-name="alacrity"]')?.hidden,
    ).toBe(true);

    // 3. Non-default preferences bypass fast-path and filter immediately.
    document.dispatchEvent(new Event("astro:before-swap"));
    history.replaceState({}, "", "/feats/");
    search.value = "";
    tbody.hidden = false;
    tbody.querySelectorAll<HTMLElement>(".browse-row").forEach((r) => {
      r.hidden = false;
    });
    hiddenWrites.length = 0;
    localStorage.setItem("pref:hidden-publishers", '["drop-dead-studios"]');
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(
      document.querySelector<HTMLElement>('[data-name="alpha"]')?.hidden,
    ).toBe(true);
    expect(
      document.querySelector<HTMLElement>('[data-name="alacrity"]')?.hidden,
    ).toBe(true);

    // 4. Default Polished mode hides only edition:original rows without touching
    // already-visible Ultimate/Might rows.
    document.dispatchEvent(new Event("astro:before-swap"));
    localStorage.clear();
    search.value = "";
    tbody.hidden = false;
    tbody.innerHTML = `
      <tr class="browse-row power" data-name="alpha" data-search="alpha" data-system="power" data-provenance="pub:drop-dead-studios edition:ultimate" data-category="general" data-tags="" data-href="/power/feats/general/alpha/"><td>Alpha</td></tr>
      <tr class="browse-row power" data-name="alpha orig" data-search="alpha orig" data-system="power" data-provenance="pub:drop-dead-studios edition:original" data-category="general" data-tags="" data-href="/power/feats/general/alpha-orig/"><td>Alpha Orig</td></tr>
    `;
    hiddenWrites.length = 0;
    document.querySelectorAll<HTMLElement>(".browse-row").forEach((row) => {
      watchHidden(row, row.dataset.name ?? "row");
    });
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(hiddenWrites).toEqual(["alpha orig=true"]);
    expect(document.getElementById("feats-count")?.textContent).toBe(
      "Showing 1 of 300 feats",
    );
    replaceStateSpy.mockRestore();
  });

  it("shows a preferences empty state with link and hides Reset when preferences hide all rows", async () => {
    const browseRoot = document.querySelector("[data-browse-root]");
    if (!browseRoot) throw new Error("Missing browse root");
    browseRoot.setAttribute("data-tail-url", "");
    const row = document.querySelector<HTMLElement>(".browse-row");
    if (!row) throw new Error("Missing browse row");
    row.dataset.provenance = "pub:diamond-recreational-studios";
    localStorage.setItem(
      "pref:hidden-publishers",
      JSON.stringify(["diamond-recreational-studios"]),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const empty = document.querySelector<HTMLElement>("#feats-empty");
    const msg = empty?.querySelector<HTMLElement>(".browse-empty-msg");
    const reset = document.querySelector<HTMLButtonElement>("#feats-reset");
    const prefLink = empty?.querySelector<HTMLAnchorElement>(
      ".browse-empty-pref-link",
    );

    expect(empty?.hidden).toBe(false);
    expect(msg?.textContent).toContain("Content Preferences");
    expect(prefLink?.hidden).toBe(false);
    expect(prefLink?.getAttribute("href")).toContain("/preferences/");
    expect(reset?.hidden).toBe(true);
  });

  it("decodes compact v2 browseTailResponse with data-label cells, lazy search text, and stable total counts", async () => {
    const tableWrap = document.getElementById("feats-table") as HTMLElement;
    tableWrap.setAttribute(
      "data-systems",
      JSON.stringify({
        power: {
          label: "Spheres of Power",
          shortLabel: "Power",
          cssKey: "power",
          route: "/power/",
        },
      }),
    );
    tableWrap.setAttribute("data-books", JSON.stringify(["Ultimate Spheres"]));
    tableWrap.insertAdjacentHTML(
      "beforebegin",
      '<p id="feats-count" data-total-count="302">Showing 1 of 302 feats</p>',
    );
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.setAttribute("data-tail-defer", "true");
    const ssrRow = document.querySelector<HTMLElement>(".browse-row");
    if (ssrRow) {
      ssrRow.removeAttribute("data-search");
      ssrRow.removeAttribute("data-href");
      ssrRow.setAttribute("data-b", "0");
      ssrRow.setAttribute("data-x", "alteration");
      ssrRow.innerHTML =
        '<td class="browse-cell browse-cell-name"><a href="/power/feats/general/alpha/" class="browse-name-link">Alpha</a></td>';
    }

    const catalogRows: BrowseRow[] = [
      ...Array.from({ length: BROWSE_SSR_CAP }, (_, i) => ({
        key: `/power/feats/general/head-${i}/`,
        id: `head-${i}`,
        name: `Head ${i}`,
        system: "power",
        cssKey: "power",
        category: "general",
        categoryLabel: "General",
        sourceBook: "usop",
        sourceBookTitle: "Ultimate Spheres",
        provenance: "pub:drop-dead-studios",
        tags: ["feat"],
        detail: "",
        summary: "Head summary",
        href: `/power/feats/general/head-${i}/`,
      })),
      {
        key: "/power/feats/general/zodiac-bolt/",
        id: "zodiac-bolt",
        name: "Zodiac Bolt",
        system: "power",
        cssKey: "power",
        category: "general",
        categoryLabel: "General",
        sourceBook: "arcforge",
        sourceBookTitle: "Arcforge Compendium",
        provenance: "pub:legendary-games",
        tags: ["feat", "magic-feat"],
        displayTags: ["magic-feat"],
        sphereLabel: "Destruction",
        detail: "Caster level 5th",
        summary: "Starlight blast",
        href: "/power/feats/general/zodiac-bolt/",
      },
    ];
    const tagMap = new Map([
      ["feat", { label: "Feat" }],
      ["magic-feat", { label: "Magic Feat" }],
    ]);
    const tailJson = await browseTailResponse(catalogRows, tagMap).json();
    expect(tailJson.v).toBe(2);
    expect(tailJson.books).toContain("Arcforge Compendium");

    const fetchMock = vi.fn().mockResolvedValueOnce(jsonRes(tailJson));
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    // Deferred tail preserves accurate total count without churning to "1+".
    const countEl = document.getElementById("feats-count") as HTMLElement;
    expect(countEl.textContent).toBe("Showing 1 of 302 feats");
    expect(fetchMock).not.toHaveBeenCalled();

    // Lazy search matches interned book title on tail row after filter triggers tail load.
    const search = document.getElementById("feats-search") as HTMLInputElement;
    search.value = "arcforge";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    await flush();

    const tailRowEl = document.querySelector<HTMLElement>(
      '.browse-row[data-name="zodiac bolt"]',
    );
    expect(tailRowEl).not.toBeNull();
    expect(tailRowEl?.hidden).toBe(false);
    expect(tailRowEl?.hasAttribute("data-search")).toBe(false);
    expect(tailRowEl?.hasAttribute("data-href")).toBe(false);
    expect(tailRowEl?.querySelector(".browse-cell-label")).toBeNull();
    expect(
      tailRowEl?.querySelector(".browse-cell-name")?.hasAttribute("data-label"),
    ).toBe(false);
    expect(
      tailRowEl?.querySelector(".browse-cell-tags")?.getAttribute("data-label"),
    ).toBe("Tags");
    expect(
      document.querySelector<HTMLElement>('.browse-row[data-name="alpha"]')
        ?.hidden,
    ).toBe(true);
  });

  it("defers TomSelect hydration when placeholders are present until interaction or URL filter", async () => {
    const tomMod = await import("@spheres-wiki/core/lib/tomSelectInit");
    const spy = vi.spyOn(tomMod, "createTomSelect");
    spy.mockClear();

    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.removeAttribute("data-tail-url");
    document
      .getElementById("feats-system")
      ?.insertAdjacentHTML(
        "beforebegin",
        '<div class="ts-wrapper single ts-placeholder-wrapper" id="feats-system-placeholder"><div class="ts-control"><input readonly /></div></div>',
      );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(spy).not.toHaveBeenCalled();
    expect(document.getElementById("feats-system-placeholder")).not.toBeNull();

    // Pointer hover triggers lazy TomSelect mount and removes placeholder.
    document
      .getElementById("feats-system-placeholder")
      ?.dispatchEvent(new Event("pointerenter"));
    await flush();
    expect(spy).toHaveBeenCalled();
    expect(document.getElementById("feats-system-placeholder")).toBeNull();

    // Active URL query param hydrates immediately even with placeholder present.
    spy.mockClear();
    document.dispatchEvent(new Event("astro:before-swap"));
    history.replaceState({}, "", "/feats/?system=power");
    document
      .getElementById("feats-system")
      ?.insertAdjacentHTML(
        "beforebegin",
        '<div class="ts-wrapper single ts-placeholder-wrapper" id="feats-system-placeholder"><div class="ts-control"><input readonly /></div></div>',
      );
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    expect(spy).toHaveBeenCalled();
    expect(document.getElementById("feats-system-placeholder")).toBeNull();
    spy.mockRestore();
  });
});

describe("browseFilterClient hardening (perf, single-flight, URL, V96, zero-XSS, SSR parity)", () => {
  it("reads localStorage zero times per row during filtering passes", async () => {
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.removeAttribute("data-tail-url");
    const tbody = document.querySelector(".browse-letter-group");
    if (!tbody) throw new Error("Missing tbody");
    tbody.innerHTML = Array.from(
      { length: 25 },
      (_, i) =>
        `<tr class="browse-row power" data-name="feat ${i}" data-search="feat ${i}" data-system="power" data-provenance="pub:drop-dead-studios" data-category="general" data-tags="" data-href="/power/feats/general/f-${i}/"><td>Feat ${i}</td></tr>`,
    ).join("");

    localStorage.setItem("pref:power-edition", "ultimate");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const getItemSpy = vi.spyOn(Storage.prototype, "getItem");
    const search = document.getElementById("feats-search") as HTMLInputElement;
    search.value = "feat 1";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    search.value = "feat 2";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));

    expect(getItemSpy).not.toHaveBeenCalled();
    getItemSpy.mockRestore();
  });

  it("renders tail rows safely without XSS, matches SSR nameTagId/summaryHtml, and uses #ui-info", async () => {
    const tableWrap = document.getElementById("feats-table");
    if (!tableWrap) throw new Error("Missing table wrap");
    tableWrap.dataset.columns = JSON.stringify([
      { key: "name", label: "Name", kind: "name" },
      { key: "tags", label: "Tags", kind: "tags" },
      { key: "detail", label: "Detail", kind: "text" },
      { key: "summary", label: "Summary", kind: "summary" },
    ]);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonRes({
        cap: 1,
        total: 3,
        labels: { fire: "Fire Tag" },
        tooltips: {
          tip1: { title: "Info", text: "Tooltip text" },
        },
        tail: [
          {
            n: "Bad Link Row",
            u: "javascript:alert(1)",
            sys: "power",
            k: "power",
            sl: "Power",
            cat: "general",
            cl: "General",
            t: ["fire"],
            c: { detail: "Details" },
            ck: { detail: "javascript:alert(2)" },
            ct: { detail: "tip1" },
            p: "Details",
            m: "<img src=x onerror=alert(3)>",
            mh: 'See <a href="javascript:alert(4)">evil</a> and <a href="/power/destruction/">Destruction</a><script>alert(5)</script>',
            q: "bad link row",
          },
          {
            n: "Fire",
            u: "/tags/fire/",
            sys: "power",
            k: "power",
            sl: "Power",
            cat: "general",
            cl: "General",
            t: [],
            nt: "fire",
            p: "",
            m: "Fire summary",
            q: "fire",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await new Promise((resolve) => setTimeout(resolve, 30));

    const badRow = document.querySelector<HTMLElement>(
      '[data-name="bad link row"]',
    );
    expect(badRow).not.toBeNull();
    expect(badRow?.querySelector("a.browse-name-link")).toBeNull();
    expect(badRow?.querySelector("a.browse-cell-link")).toBeNull();
    expect(badRow?.querySelector("script")).toBeNull();
    expect(badRow?.querySelector("img")).toBeNull();
    expect(badRow?.querySelector('a[href^="javascript:"]')).toBeNull();
    const safeLink = badRow?.querySelector<HTMLAnchorElement>(
      'a[href="/power/destruction/"]',
    );
    expect(safeLink?.textContent).toBe("Destruction");
    const useEl = badRow?.querySelector("svg.info-icon use");
    expect(useEl?.getAttribute("href")).toBe("#ui-info");
    expect(
      badRow?.querySelectorAll(
        "svg.info-icon path, svg.info-icon circle, svg.info-icon rect",
      ),
    ).toHaveLength(0);

    const tagRow = document.querySelector<HTMLElement>('[data-name="fire"]');
    const badge = tagRow?.querySelector<HTMLAnchorElement>(
      'a.tag-wrapper.talent-tag[data-tag="fire"]',
    );
    expect(badge?.textContent).toBe("Fire Tag");
    expect(badge?.getAttribute("href")).toBe("/tags/fire/");
  });

  it("emits nameTagId (nt), summaryHtml (mh), and nameTagId labels in browseTailResponse", async () => {
    const rows: BrowseRow[] = Array.from(
      { length: BROWSE_SSR_CAP + 1 },
      (_, i) => ({
        key: `/tags/tag-${i}/`,
        id: `tag-${i}`,
        name: `Tag ${i}`,
        nameTagId: i === BROWSE_SSR_CAP ? "fire" : undefined,
        system: "power",
        cssKey: "power",
        category: "general",
        categoryLabel: "General",
        sourceBook: "core",
        sourceBookTitle: "Core",
        provenance: "",
        tags: [],
        summary: "See Destruction.",
        summaryHtml:
          i === BROWSE_SSR_CAP
            ? 'See <a href="/power/destruction/">Destruction</a>.'
            : undefined,
        href: `/tags/tag-${i}/`,
      }),
    );
    const json = await browseTailResponse(
      rows,
      new Map([["fire", { label: "Fire Descriptor" }]]),
    ).json();
    expect(json.tail[0].nt).toBe("fire");
    expect(json.tail[0].mh).toBe(
      'See <a href="/power/destruction/">Destruction</a>.',
    );
    expect(json.labels.fire).toBe("Fire Descriptor");
  });

  it("deduplicates concurrent description-text fetches with single-flight loading", async () => {
    let resolveDesc: (v: unknown) => void = () => {};
    const fetchMock = vi.fn().mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDesc = resolve;
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const desc = document.getElementById("feats-desc") as HTMLInputElement;
    desc.checked = true;
    desc.dispatchEvent(new Event("change"));
    desc.dispatchEvent(new Event("change"));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveDesc(jsonRes({ "/power/feats/general/alpha/": "arcane" }));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ignores prototype keys in tail cell, tooltip, and label records", async () => {
    const tableWrap = document.getElementById("feats-table");
    if (!tableWrap) throw new Error("Missing table wrap");
    tableWrap.dataset.columns = JSON.stringify([
      { key: "name", label: "Name", kind: "name" },
      { key: "tags", label: "Tags", kind: "tags" },
      { key: "toString", label: "ToString", kind: "text" },
    ]);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonRes({
        cap: 1,
        total: 2,
        labels: {},
        tooltips: {},
        tail: [
          {
            n: "Proto Safe",
            u: "/power/feats/general/proto-safe/",
            sys: "constructor",
            k: "power",
            sl: "Fallback",
            cat: "general",
            cl: "General",
            t: ["toString"],
            c: {},
            ct: { toString: "constructor" },
            p: "",
            m: "",
            q: "proto safe",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await new Promise((resolve) => setTimeout(resolve, 30));

    const row = document.querySelector<HTMLElement>('[data-name="proto safe"]');
    expect(
      row?.querySelector(".browse-cell-toString .browse-blank"),
    ).not.toBeNull();
    expect(row?.querySelector(".browse-detail-tip")).toBeNull();
    expect(row?.querySelector('[data-tag="toString"]')?.textContent).toBe(
      "toString",
    );
  });

  it("clears consumed legacy /pages/ hash while preserving history.state and unrelated anchors", async () => {
    history.replaceState({ astroIndex: 42 }, "", "/pages/#pages-power-rules");
    document.body.innerHTML = `
      <div data-browse-root="pages" data-hash-mode="pages">
        <h1 id="pages-heading" data-browse-noun="Pages">Browse All Pages</h1>
        <input id="pages-search" />
        <select id="pages-system"><option value="power">Spheres of Power</option></select>
        <select id="pages-category"><option value="rules">Rules</option></select>
        <button id="pages-reset" type="button">Reset</button>
        <div id="pages-empty" hidden><span class="browse-empty-msg"></span></div>
        <div id="pages-table">
          <table>
            <tbody class="browse-letter-group" data-letter="S">
              <tr class="browse-row power" data-name="spellcrafting" data-search="spellcrafting" data-system="power" data-category="rules" data-tags="" data-href="/power/articles/spellcrafting/"><td>Spellcrafting</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    expect(window.location.search).toBe("?system=power&category=rules");
    expect(window.location.hash).toBe("");
    expect(history.state).toEqual({ astroIndex: 42 });

    document.getElementById("pages-reset")?.click();
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("");
    expect(history.state).toEqual({ astroIndex: 42 });
  });

  it("cancels scheduled idle tail callback on astro:before-swap", async () => {
    const cancelSpy = vi.fn();
    window.requestIdleCallback = vi.fn((cb) => {
      idleCallback = cb;
      return 77;
    });
    window.cancelIdleCallback = cancelSpy;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    document.dispatchEvent(new Event("astro:before-swap"));

    expect(cancelSpy).toHaveBeenCalledWith(77);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sorts once (not twice) when clicking a sort header before the tail loads", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonRes({
        cap: 1,
        total: 2,
        labels: {},
        tail: [
          {
            n: "Beta",
            u: "/power/feats/general/beta/",
            sys: "power",
            k: "power",
            sl: "Power",
            cat: "general",
            cl: "General",
            t: [],
            p: "",
            m: "",
            q: "beta",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const table = document.querySelector("#feats-table table") as HTMLElement;
    const appendSpy = vi.spyOn(table, "appendChild");
    const nameSort = document.querySelector<HTMLButtonElement>(
      '[data-sort-trigger="name"]',
    ) as HTMLButtonElement;
    nameSort.click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    // Only one group-fragment commit from applySort (plus at most one initial letter group creation).
    const fragmentCommits = appendSpy.mock.calls.filter(
      ([node]) => node instanceof DocumentFragment,
    );
    expect(fragmentCommits).toHaveLength(1);
    appendSpy.mockRestore();
  });

  it("focuses the browse search input on global / shortcut", async () => {
    const root = document.querySelector<HTMLElement>("[data-browse-root]");
    root?.removeAttribute("data-tail-url");
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const search = document.getElementById("feats-search") as HTMLInputElement;
    const event = new KeyboardEvent("keydown", { key: "/", cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(search);
  });
});
