// @vitest-environment happy-dom

import {
  mountOncePerPage,
  mountPersistentRuntime,
} from "@spheres-wiki/core/lib/pageLifecycle";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("pageLifecycle", () => {
  const handles: Array<{ dispose: () => void }> = [];

  afterEach(() => {
    while (handles.length > 0) {
      handles.pop()?.dispose();
    }
    document.body.innerHTML = "";
  });

  it("mounts on astro:page-load, aborts/cleans up LIFO on astro:before-swap, and replaces duplicate keys", () => {
    const order: string[] = [];
    const h1 = mountOncePerPage("test:page", (ctx) => {
      order.push(`mount1:${ctx.isInitialLoad}`);
      ctx.onCleanup(() => order.push("cleanup1-a"));
      ctx.onCleanup(() => order.push("cleanup1-b"));
      ctx.signal.addEventListener("abort", () => order.push("abort1"));
    });
    handles.push(h1);

    expect(order).toEqual([]);
    document.dispatchEvent(new Event("astro:page-load"));
    expect(order).toEqual(["mount1:true"]);

    document.dispatchEvent(new Event("astro:before-swap"));
    expect(order).toEqual([
      "mount1:true",
      "abort1",
      "cleanup1-b",
      "cleanup1-a",
    ]);

    // Replacing the same key disposes prior listeners without double-mounting.
    const h2 = mountOncePerPage("test:page", (ctx) => {
      order.push(`mount2:${ctx.isInitialLoad}`);
    });
    handles.push(h2);
    document.dispatchEvent(new Event("astro:page-load"));
    expect(order).toEqual([
      "mount1:true",
      "abort1",
      "cleanup1-b",
      "cleanup1-a",
      "mount2:true",
    ]);
  });

  it("deduplicates immediate mount on first astro:page-load only while tracked targets stay connected", () => {
    const target = document.createElement("div");
    document.body.appendChild(target);
    const mount = vi.fn((ctx: { track: (...els: Element[]) => void }) => {
      const current = document.body.firstElementChild;
      if (current) ctx.track(current);
    });

    const handle = mountOncePerPage("test:immediate", mount, {
      immediate: true,
    });
    handles.push(handle);
    expect(mount).toHaveBeenCalledTimes(1);

    // Connected target -> first astro:page-load skips duplicate mount.
    document.dispatchEvent(new Event("astro:page-load"));
    expect(mount).toHaveBeenCalledTimes(1);

    // Second astro:page-load remounts.
    document.dispatchEvent(new Event("astro:page-load"));
    expect(mount).toHaveBeenCalledTimes(2);

    // Re-register immediate, replace DOM without before-swap -> detached target forces remount.
    const handle2 = mountOncePerPage("test:immediate", mount, {
      immediate: true,
    });
    handles.push(handle2);
    expect(mount).toHaveBeenCalledTimes(3);

    document.body.innerHTML = "<section></section>";
    document.dispatchEvent(new Event("astro:page-load"));
    expect(mount).toHaveBeenCalledTimes(4);
  });

  it("wires onPageLoad, onBeforeSwap, onAfterSwap, and dispose for persistent runtimes", () => {
    const events: string[] = [];
    const handle = mountPersistentRuntime("test:persistent", (ctx) => {
      ctx.onPageLoad(() => events.push("page-load"));
      ctx.onBeforeSwap(() => events.push("before-swap"));
      ctx.onAfterSwap(() => events.push("after-swap"));
      return () => events.push("cleanup");
    });
    handles.push(handle);

    document.dispatchEvent(new Event("astro:before-swap"));
    document.dispatchEvent(new Event("astro:after-swap"));
    document.dispatchEvent(new Event("astro:page-load"));
    expect(events).toEqual(["before-swap", "after-swap", "page-load"]);

    handle.dispose();
    document.dispatchEvent(new Event("astro:page-load"));
    expect(events).toEqual([
      "before-swap",
      "after-swap",
      "page-load",
      "cleanup",
    ]);
  });
});
