// @vitest-environment happy-dom

import { registerClientEntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { TOC_REFRESH_EVENT } from "@spheres-wiki/core/lib/tocEngine";
import {
  cleanupArchetypeSwapper,
  disposeArchetypeSwapper,
  getSwapperLifecycleState,
  initializeArchetypeSwapper,
  mountArchetypeSwapper,
} from "@spheres-wiki/pf1e/lib/archetypeSwapperClient";
import { CLASS_FEATURES_RESET_EVENT } from "@spheres-wiki/pf1e/lib/classPageClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface FakePolicyControl {
  hiddenSystems: Set<string>;
  notify: () => void;
  listenerCount: () => number;
}

function installFakeEntryPolicy(
  register: typeof registerClientEntryPolicy = registerClientEntryPolicy,
): FakePolicyControl {
  const hiddenSystems = new Set<string>();
  const listeners = new Set<() => void>();
  register({
    isEntryVisible: (system) => !system || !hiddenSystems.has(system),
    hasActiveContentFilters: () => hiddenSystems.size > 0,
    buildSearchFilters: () => ({}),
    applyDomFilters: () => {},
    onPreferencesApplied: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
  return {
    hiddenSystems,
    notify: () => {
      for (const listener of listeners) listener();
    },
    listenerCount: () => listeners.size,
  };
}

function renderClassFixture(): void {
  document.body.innerHTML = `
    <div class="archetypes-selector-group">
      <select id="archetype-select" class="ts-hidden-select" multiple autocomplete="off">
        <option value="alpha-arc" data-name="Alpha Arc" data-desc="Replaces high or low" data-opt-pref-system="power">Alpha Arc</option>
        <option value="beta-arc" data-name="Beta Arc" data-desc="Replaces high" data-opt-pref-system="guile">Beta Arc</option>
        <option value="gamma-arc" data-name="Gamma Arc" data-desc="Alters trick" data-opt-pref-system="might">Gamma Arc</option>
      </select>
    </div>
    <div class="archetype-warning-banner" role="alert" aria-live="assertive" hidden></div>
    <table class="class-progression-table">
      <thead><tr><th>Level</th><th>Special</th></tr></thead>
      <tbody>
        <tr><td>1st</td><td><a href="#low-feat" class="table-feature-link">Low Feat</a></td></tr>
        <tr><td>2nd</td><td><a href="#trick" class="table-feature-link">Trick</a></td></tr>
        <tr><td>5th</td><td><a href="#high-feat" class="table-feature-link">High Feat</a></td></tr>
      </tbody>
    </table>
    <main>
      <div class="class-feature" id="high-feat" data-name="High Feat" data-level="5">
        <h2 class="class-feature-heading"><span>High Feat <span class="class-feature-sep">|</span><span class="class-feature-level"> 5th</span></span><span class="talent-source">Core</span></h2>
        <div class="entry-description"><p>Base high feature.</p></div>
      </div>
      <div class="class-feature" id="low-feat" data-name="Low Feat" data-level="1">
        <h2 class="class-feature-heading"><span>Low Feat <span class="class-feature-sep">|</span><span class="class-feature-level"> 1st</span></span><span class="talent-source">Core</span></h2>
        <div class="entry-description"><p>Base low feature.</p></div>
      </div>
      <div class="class-feature" id="trick" data-name="Trick" data-level="2">
        <h2 class="class-feature-heading"><span>Trick <span class="class-feature-sep">|</span><span class="class-feature-level"> 2nd</span></span><span class="talent-source">Core</span></h2>
        <div class="entry-description"><p>Base trick.</p></div>
      </div>
    </main>
    <ul class="toc-list">
      <li class="toc-category" data-toc-section="high-feat"><a href="#high-feat" class="toc-cat-link"><span>High Feat</span><span class="toc-cat-level">5th</span></a></li>
      <li class="toc-category" data-toc-section="low-feat"><a href="#low-feat" class="toc-cat-link"><span>Low Feat</span><span class="toc-cat-level">1st</span></a></li>
      <li class="toc-category" data-toc-section="trick"><a href="#trick" class="toc-cat-link"><span>Trick</span><span class="toc-cat-level">2nd</span></a></li>
    </ul>
    <template class="archetype-feature-template"
      data-feature-id="alpha-swap"
      data-name="Alpha Swap"
      data-archetype-id="alpha-arc"
      data-level="1"
      data-replaces='["high-feat","low-feat"]'
    ><p>Alpha replacement rules.</p></template>
    <template class="archetype-feature-template"
      data-feature-id="beta-swap"
      data-name="Beta Swap"
      data-archetype-id="beta-arc"
      data-level="5"
      data-replaces='["high-feat"]'
    ><p>Beta replacement rules.</p></template>
    <template class="archetype-feature-template"
      data-feature-id="gamma-mod"
      data-name="Gamma Mod"
      data-archetype-id="gamma-arc"
      data-level="2"
      data-alters='["trick"]'
    ><p>Gamma alteration rules.</p></template>
  `;
}

function visibleCardIds(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".class-feature"))
    .filter((card) => card.style.display !== "none")
    .map((card) => card.id);
}

describe("archetypeSwapperClient", () => {
  let policy: FakePolicyControl;

  beforeEach(() => {
    policy = installFakeEntryPolicy();
    history.replaceState(null, "", "/power/classes/shifter/");
    renderClassFixture();
  });

  afterEach(() => {
    disposeArchetypeSwapper();
    document.body.innerHTML = "";
    policy.hiddenSystems.clear();
  });

  it("stays unmounted on non-class pages without creating adapters or snapshotting", () => {
    document.body.innerHTML = `<main><h1>Some Article</h1></main>`;
    const createAdapter = vi.fn();
    const state = initializeArchetypeSwapper({ createAdapter });

    expect(state.phase).toBe("unmounted");
    expect(getSwapperLifecycleState().phase).toBe("unmounted");
    expect(createAdapter).not.toHaveBeenCalled();
    expect(policy.listenerCount()).toBe(0);
  });

  it("transitions active -> disposed cleanly and prevents double-init leaks", () => {
    const first = initializeArchetypeSwapper();
    expect(first.phase).toBe("active");
    expect(policy.listenerCount()).toBe(1);

    // Re-init must dispose the first instance first.
    const second = initializeArchetypeSwapper();
    expect(second.phase).toBe("active");
    expect(policy.listenerCount()).toBe(1);

    disposeArchetypeSwapper();
    expect(getSwapperLifecycleState().phase).toBe("disposed");
    expect(policy.listenerCount()).toBe(0);
  });

  it("preserves preference-hidden ?archetypes= in URL and restores selection when re-enabled", () => {
    policy.hiddenSystems.add("guile");
    history.replaceState(
      null,
      "",
      "/power/classes/shifter/?archetypes=beta-arc",
    );

    initializeArchetypeSwapper();
    expect(window.location.search).toBe("?archetypes=beta-arc");

    const banner = document.querySelector<HTMLElement>(
      ".archetype-warning-banner",
    );
    expect(banner?.hidden).toBe(false);
    expect(banner?.textContent).toContain("Beta Arc");

    // Re-enabling guile must re-select and apply beta-arc automatically.
    policy.hiddenSystems.delete("guile");
    policy.notify();

    expect(window.location.search).toBe("?archetypes=beta-arc");
    expect(banner?.hidden).toBe(true);
    expect(document.getElementById("beta-swap")).not.toBeNull();
    expect(document.getElementById("high-feat")).toBeNull();
  });

  it("strips unknown and duplicate ?archetypes= IDs while preserving known pref-hidden IDs", () => {
    policy.hiddenSystems.add("guile");
    history.replaceState(
      null,
      "",
      "/power/classes/shifter/?archetypes=alpha-arc,unknown-arc,beta-arc,alpha-arc",
    );

    initializeArchetypeSwapper();
    expect(window.location.search).toBe("?archetypes=alpha-arc%2Cbeta-arc");
    expect(document.getElementById("alpha-swap")).not.toBeNull();

    const banner = document.querySelector<HTMLElement>(
      ".archetype-warning-banner",
    );
    expect(banner?.hidden).toBe(false);
    expect(banner?.textContent).toContain("Beta Arc");
  });

  it("deletes ?archetypes= when all requested IDs are unknown", () => {
    history.replaceState(
      null,
      "",
      "/power/classes/shifter/?archetypes=does-not-exist",
    );

    initializeArchetypeSwapper();
    expect(window.location.search).toBe("");
  });

  it("uses compact templates with omitted default data-* attributes and places single-level slots accurately", () => {
    history.replaceState(
      null,
      "",
      "/power/classes/shifter/?archetypes=alpha-arc",
    );
    const resetSpy = vi.fn();
    const tocSpy = vi.fn();
    document.addEventListener(CLASS_FEATURES_RESET_EVENT, resetSpy);
    document.addEventListener(TOC_REFRESH_EVENT, tocSpy);

    try {
      initializeArchetypeSwapper();
    } finally {
      document.removeEventListener(CLASS_FEATURES_RESET_EVENT, resetSpy);
      document.removeEventListener(TOC_REFRESH_EVENT, tocSpy);
    }

    // low-feat (data-level="1") must be picked before high-feat (data-level="5").
    expect(visibleCardIds()).toEqual(["alpha-swap", "trick"]);
    expect(document.getElementById("low-feat")).toBeNull();
    expect(document.getElementById("high-feat")?.style.display).toBe("none");
    expect(
      document.querySelector("#alpha-swap .entry-description")?.textContent,
    ).toBe("Alpha replacement rules.");
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(tocSpy).toHaveBeenCalledTimes(1);
  });

  it("falls back cleanly to native <select> adapter and handles live selection + conflict checks", () => {
    let triggerChange: ((values: string[]) => void) | undefined;
    const selectEl = document.getElementById(
      "archetype-select",
    ) as HTMLSelectElement;
    const state = initializeArchetypeSwapper({
      createAdapter: (el, _signal, onChange) => {
        triggerChange = onChange;
        return {
          getSelected: () => Array.from(el.selectedOptions, (opt) => opt.value),
          setSelected: (ids) => {
            for (const opt of Array.from(el.options)) {
              opt.selected = ids.includes(opt.value);
            }
          },
          hasOption: (id) =>
            Array.from(el.options).some((opt) => opt.value === id),
          syncVisibility: () => ({
            optionsChanged: false,
            selectionChanged: false,
            keptSelected: [],
            removedSelected: [],
            reexposedIds: [],
          }),
          syncCompatibility: () => {},
          destroy: () => {},
        };
      },
    });
    expect(state.phase).toBe("active");

    triggerChange?.(["gamma-arc"]);
    expect(window.location.search).toBe("?archetypes=gamma-arc");
    expect(
      document.getElementById("trick")?.classList.contains("is-altered"),
    ).toBe(true);

    // Selecting conflicting archetypes shows conflict banner and restores base cards.
    triggerChange?.(["alpha-arc", "beta-arc"]);
    const banner = document.querySelector<HTMLElement>(
      ".archetype-warning-banner",
    );
    expect(banner?.hidden).toBe(false);
    expect(banner?.textContent).toContain("Alpha Arc");
    expect(banner?.textContent).toContain("Beta Arc");
    expect(visibleCardIds()).toEqual(["high-feat", "low-feat", "trick"]);

    // After dispose, stale callbacks are ignored.
    disposeArchetypeSwapper();
    triggerChange?.(["gamma-arc"]);
    expect(window.location.search).toBe("?archetypes=alpha-arc%2Cbeta-arc");
    expect(selectEl).not.toBeNull();
  });

  it("handles live preference toggle hiding and re-exposing an active selection losslessly", () => {
    history.replaceState(
      null,
      "",
      "/power/classes/shifter/?archetypes=alpha-arc,gamma-arc",
    );
    initializeArchetypeSwapper();
    expect(document.getElementById("alpha-swap")).not.toBeNull();
    expect(
      document.getElementById("trick")?.classList.contains("is-altered"),
    ).toBe(true);

    // Hide power -> alpha-arc hidden from DOM/selector, preserved in URL
    policy.hiddenSystems.add("power");
    policy.notify();
    expect(window.location.search).toBe("?archetypes=alpha-arc%2Cgamma-arc");
    expect(document.getElementById("alpha-swap")).toBeNull();
    expect(
      document.getElementById("trick")?.classList.contains("is-altered"),
    ).toBe(true);

    const banner = document.querySelector<HTMLElement>(
      ".archetype-warning-banner",
    );
    expect(banner?.hidden).toBe(false);
    expect(banner?.textContent).toContain("Alpha Arc");

    // Re-enable power -> alpha-arc restored to DOM/selector and banner clears
    policy.hiddenSystems.delete("power");
    policy.notify();
    expect(window.location.search).toBe("?archetypes=alpha-arc%2Cgamma-arc");
    expect(document.getElementById("alpha-swap")).not.toBeNull();
    expect(banner?.hidden).toBe(true);
  });

  it("supports native <select> fallback when createTomSelect returns null", async () => {
    vi.resetModules();
    vi.doMock("@spheres-wiki/core/lib/tomSelectInit", () => ({
      createTomSelect: () => null,
    }));
    try {
      const policyMod = await import(
        "@spheres-wiki/core/contracts/entryPolicy"
      );
      const mod = await import("@spheres-wiki/pf1e/lib/archetypeSwapperClient");
      const nextPolicy = installFakeEntryPolicy(
        policyMod.registerClientEntryPolicy,
      );
      renderClassFixture();
      history.replaceState(
        null,
        "",
        "/power/classes/shifter/?archetypes=alpha-arc",
      );
      const st = mod.initializeArchetypeSwapper();
      expect(st.phase).toBe("active");
      const select = document.getElementById(
        "archetype-select",
      ) as HTMLSelectElement;
      const betaOpt = Array.from(select.options).find(
        (o) => o.value === "beta-arc",
      );
      expect(betaOpt?.disabled).toBe(true);

      // Hide power -> alpha-arc hides, URL preserved
      nextPolicy.hiddenSystems.add("power");
      nextPolicy.notify();
      expect(window.location.search).toBe("?archetypes=alpha-arc");
      expect(document.getElementById("alpha-swap")).toBeNull();

      // Re-enable power -> alpha-arc returns
      nextPolicy.hiddenSystems.delete("power");
      nextPolicy.notify();
      expect(document.getElementById("alpha-swap")).not.toBeNull();

      mod.disposeArchetypeSwapper();
    } finally {
      vi.doUnmock("@spheres-wiki/core/lib/tomSelectInit");
    }
  });

  it("mounts lazily from data-archetype-features-src, removes placeholder, and applies deferred URL selection", async () => {
    const group = document.querySelector<HTMLElement>(
      ".archetypes-selector-group",
    );
    group?.setAttribute(
      "data-archetype-features-src",
      "/power/classes/shifter/archetype-features.json",
    );
    const placeholder = document.createElement("div");
    placeholder.id = "archetype-select-placeholder";
    group?.prepend(placeholder);
    for (const tpl of Array.from(
      document.querySelectorAll(".archetype-feature-template"),
    )) {
      tpl.remove();
    }

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            featureId: "alpha-swap",
            name: "Alpha Swap",
            archetypeId: "alpha-arc",
            level: 1,
            replaces: ["high-feat", "low-feat"],
            alters: [],
            mutuallyExclusive: true,
            classOverrides: {},
            html: "<p>Lazy alpha rules.</p>",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    history.replaceState(
      null,
      "",
      "/power/classes/shifter/?archetypes=alpha-arc",
    );
    const selectEl = document.getElementById(
      "archetype-select",
    ) as HTMLSelectElement;

    try {
      const mounted = await mountArchetypeSwapper(selectEl);
      expect(mounted.phase).toBe("active");
      expect(
        document.getElementById("archetype-select-placeholder"),
      ).toBeNull();
      expect(fetchSpy).toHaveBeenCalledWith(
        "/power/classes/shifter/archetype-features.json",
      );
      expect(visibleCardIds()).toEqual(["alpha-swap", "trick"]);
      expect(
        document.querySelector("#alpha-swap .entry-description")?.textContent,
      ).toBe("Lazy alpha rules.");

      cleanupArchetypeSwapper();
      expect(getSwapperLifecycleState().phase).toBe("disposed");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("shows a warning banner when lazy archetype-features.json fetch fails", async () => {
    const group = document.querySelector<HTMLElement>(
      ".archetypes-selector-group",
    );
    group?.setAttribute(
      "data-archetype-features-src",
      "/power/classes/shifter/archetype-features-fail.json",
    );
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("boom", { status: 500 }));
    const selectEl = document.getElementById(
      "archetype-select",
    ) as HTMLSelectElement;

    try {
      await mountArchetypeSwapper(selectEl);
      const banner = document.querySelector<HTMLElement>(
        ".archetype-warning-banner",
      );
      expect(banner?.hidden).toBe(false);
      expect(banner?.textContent).toContain("Unable to load archetype feature");
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
