// @vitest-environment happy-dom

import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("../../src/lib/tomSelectInit", () => ({
  createTomSelect: () => ({ destroy: vi.fn(), setValue: vi.fn() }),
}));

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

let idleCallback: IdleRequestCallback = () => {};

beforeAll(async () => {
  await import("../../src/lib/browseFilterClient");
});

beforeEach(() => {
  history.replaceState({}, "", "/spheres-wiki/feats/");
  window.requestIdleCallback = vi.fn((cb) => {
    idleCallback = cb;
    return 1;
  });
  document.body.innerHTML = `
    <div data-browse-root="feats">
      <h1 id="feats-heading" data-browse-noun="Feats">Browse All Feats</h1>
      <input id="feats-search" />
      <select id="feats-sort">
        <option value="asc">A-Z</option>
        <option value="desc">Z-A</option>
      </select>
      <input id="feats-desc" type="checkbox" />
      <select id="feats-system"><option value=""></option></select>
      <select id="feats-category"><option value=""></option></select>
      <select id="feats-tags" multiple></select>
      <button id="feats-reset" type="button">Reset</button>
      <div id="feats-empty" hidden><span class="browse-empty-msg"></span></div>
      <div id="feats-table">
        <table>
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
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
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
      });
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
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(status.dataset.state).toBe("done");
    expect(status.hidden).toBe(true);
    expect(status.textContent).toBe("");
    expect(document.querySelectorAll(".browse-row")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries feat description fetch after a non-2xx error", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          "/power/feats/general/alpha/": "special fire keyword",
        }),
      });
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
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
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
      }),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await new Promise((resolve) => setTimeout(resolve, 20));

    const visibleRows = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-row"),
    ).filter((r) => !r.hidden);
    expect(visibleRows).toHaveLength(1);
    expect(visibleRows[0]?.dataset.name).toBe("alpha");
    const status = document.querySelector<HTMLElement>(
      "[data-browse-tail-status]",
    );
    expect(status?.dataset.state).toBe("done");
    expect(status?.hidden).toBe(true);
    expect(status?.textContent).toBe("");
  });

  it("re-applies active sort order after lazy-loaded tail rows are appended", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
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
      }),
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    // User switches to descending sort before the tail finishes loading
    const sort = document.querySelector<HTMLSelectElement>("#feats-sort");
    if (!sort) throw new Error("Missing sort select");
    sort.value = "desc";
    sort.dispatchEvent(new Event("change"));

    idleCallback({ didTimeout: false, timeRemaining: () => 50 });
    await new Promise((resolve) => setTimeout(resolve, 20));

    const letters = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-letter-group"),
    ).map((group) => group.dataset.letter);
    const names = Array.from(
      document.querySelectorAll<HTMLElement>(".browse-row"),
    ).map((row) => row.dataset.name);

    expect(letters).toEqual(["Z", "A"]);
    expect(names).toEqual(["zebra feat", "alpha", "aardvark feat"]);
  });
});

describe("browseFilterClient letter headers, jump strip, and reset bar", () => {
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
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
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
      }),
    );
  }

  const jumpButton = (letter: string) =>
    document.querySelector<HTMLButtonElement>(
      `[data-letter-jump="${letter}"]`,
    ) as HTMLButtonElement;

  it("loads the tail on jump, adds a header row, and disables empty letters", async () => {
    mountNavigation();
    stubTail();
    const scrolled: Element[] = [];
    vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(
      function (this: HTMLElement) {
        scrolled.push(this);
      },
    );

    document.dispatchEvent(new Event("astro:page-load"));
    await flush();
    // Letters beyond the server-rendered rows stay usable before the tail loads.
    expect(jumpButton("B").disabled).toBe(false);

    jumpButton("B").click();
    await new Promise((resolve) => setTimeout(resolve, 20));

    const header = document.querySelector(
      '[data-letter="B"] [data-letter-header] th',
    );
    expect(header?.textContent).toBe("B");
    expect(scrolled).toContain(header);
    expect(jumpButton("B").disabled).toBe(false);
    expect(jumpButton("Q").disabled).toBe(true);
    vi.restoreAllMocks();
  });

  it("shows the reset bar only while a filter is active", async () => {
    mountNavigation();
    stubTail();
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    const bar = document.getElementById("feats-active-bar") as HTMLElement;
    const search = document.getElementById("feats-search") as HTMLInputElement;
    expect(bar.hidden).toBe(true);

    search.value = "zzz";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(bar.hidden).toBe(false);
    expect(jumpButton("A").disabled).toBe(true);

    document.getElementById("feats-active-reset")?.click();
    expect(search.value).toBe("");
    expect(bar.hidden).toBe(true);
    expect(jumpButton("A").disabled).toBe(false);
  });
});
