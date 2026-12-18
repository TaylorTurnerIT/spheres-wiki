// @vitest-environment happy-dom

import {
  bindCollapseToggle,
  setCollapsibleState,
} from "@spheres-wiki/core/lib/collapseClient";
import { setSidebarSemantics } from "@spheres-wiki/core/lib/sidebarSemantics";
import { createTocEngine } from "@spheres-wiki/core/lib/tocEngine";
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("sidebar semantics", () => {
  it("keeps desktop navigation exposed and makes mobile state modal", () => {
    const sidebar = document.createElement("aside");
    sidebar.setAttribute("role", "dialog");
    sidebar.setAttribute("aria-modal", "true");
    sidebar.setAttribute("aria-hidden", "true");

    setSidebarSemantics(sidebar, false, false);
    expect(sidebar.getAttribute("role")).toBeNull();
    expect(sidebar.getAttribute("aria-modal")).toBeNull();
    expect(sidebar.getAttribute("aria-hidden")).toBeNull();

    setSidebarSemantics(sidebar, true, false);
    expect(sidebar.getAttribute("aria-hidden")).toBe("true");
    expect(sidebar.getAttribute("role")).toBeNull();

    setSidebarSemantics(sidebar, true, true);
    expect(sidebar.getAttribute("aria-hidden")).toBe("false");
    expect(sidebar.getAttribute("role")).toBe("dialog");
    expect(sidebar.getAttribute("aria-modal")).toBe("true");
  });
});

describe("collapse behavior", () => {
  it("keeps aria and hidden=until-found state synchronized with the toggle", () => {
    const btn = document.createElement("button");
    const target = document.createElement("section");
    btn.setAttribute("aria-expanded", "false");
    target.setAttribute("aria-hidden", "true");
    document.body.append(btn, target);

    bindCollapseToggle(btn, target, "section");
    expect(target.getAttribute("hidden")).toBe("until-found");

    btn.click();
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(btn.classList.contains("is-collapsed")).toBe(false);
    expect(target.getAttribute("aria-hidden")).toBe("false");
    expect(target.hasAttribute("hidden")).toBe(false);

    setCollapsibleState(btn, target, false, "section");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(btn.classList.contains("is-collapsed")).toBe(true);
    expect(target.getAttribute("aria-hidden")).toBe("true");
    expect(target.getAttribute("hidden")).toBe("until-found");
  });

  it("expands collapsed sections on beforematch and respects AbortSignal cleanup", () => {
    const controller = new AbortController();
    const btn = document.createElement("button");
    const target = document.createElement("section");
    btn.setAttribute("aria-expanded", "false");
    btn.classList.add("is-collapsed");
    target.setAttribute("aria-hidden", "true");
    document.body.append(btn, target);

    const events: Array<{ id: string; collapsed: boolean }> = [];
    const onCollapse = (e: Event) => {
      events.push((e as CustomEvent).detail);
    };
    document.addEventListener("class-feature-collapse", onCollapse);

    bindCollapseToggle(btn, target, "talents", controller.signal);
    expect(target.getAttribute("hidden")).toBe("until-found");

    target.dispatchEvent(new Event("beforematch"));
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(btn.classList.contains("is-collapsed")).toBe(false);
    expect(target.getAttribute("aria-hidden")).toBe("false");
    expect(target.hasAttribute("hidden")).toBe(false);
    expect(target.style.maxHeight).toBe("");
    expect(target.style.overflow).toBe("visible");
    expect(events).toEqual([{ id: "talents", collapsed: false }]);

    // After aborting, collapsing again and firing beforematch does not re-expand
    controller.abort();
    setCollapsibleState(btn, target, false, "talents");
    target.dispatchEvent(new Event("beforematch"));
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(target.getAttribute("hidden")).toBe("until-found");

    document.removeEventListener("class-feature-collapse", onCollapse);
  });

  it("does not freeze maxHeight on no-op expand or reopen after rapid collapse (#106)", () => {
    const btn = document.createElement("button");
    const target = document.createElement("section");
    const child = document.createElement("div");
    target.append(child);
    btn.setAttribute("aria-expanded", "true");
    target.setAttribute("aria-hidden", "false");
    document.body.append(btn, target);

    // Expanding an already-expanded section must not leave inline maxHeight/overflow hidden
    setCollapsibleState(btn, target, true, "section");
    expect(target.style.maxHeight).toBe("");
    expect(target.style.overflow).toBe("visible");

    // Rapid collapse -> expand -> collapse must cancel prior transitionend listener
    setCollapsibleState(btn, target, false, "section");
    setCollapsibleState(btn, target, true, "section");
    setCollapsibleState(btn, target, false, "section");
    const evt = new Event("transitionend", { bubbles: true });
    Object.defineProperty(evt, "propertyName", { value: "max-height" });
    child.dispatchEvent(evt);
    target.dispatchEvent(evt);

    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(target.getAttribute("hidden")).toBe("until-found");
    expect(target.style.overflow).toBe("hidden");
  });
});

describe("TOC behavior", () => {
  it("highlights a section and disconnects its observer on stop", () => {
    const observerInstances: Array<{
      disconnect: ReturnType<typeof vi.fn>;
      observe: ReturnType<typeof vi.fn>;
    }> = [];
    class FakeIntersectionObserver {
      disconnect = vi.fn();
      observe = vi.fn();

      constructor(_callback: IntersectionObserverCallback) {
        observerInstances.push(this);
      }
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    const nav = document.createElement("nav");
    nav.innerHTML =
      '<li data-toc-section="overview"><a href="#overview">Overview</a></li>';
    const heading = document.createElement("h1");
    heading.id = "overview";
    heading.className = "page-title";
    document.body.append(nav, heading);

    const engine = createTocEngine({ nav });
    expect(engine).not.toBeNull();
    expect(
      nav.querySelector("[data-toc-section]")?.classList.contains("is-active"),
    ).toBe(true);
    expect(observerInstances).toHaveLength(1);
    expect(observerInstances[0].observe).toHaveBeenCalledWith(heading);

    engine?.stop();
    expect(observerInstances[0].disconnect).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
