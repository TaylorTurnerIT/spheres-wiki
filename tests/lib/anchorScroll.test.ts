// @vitest-environment happy-dom

import { scrollToAnchor } from "@spheres-wiki/core/lib/anchorScroll";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** Queue animation frames so the test controls when they run. */
function stubFrames(): () => void {
  const queue: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
    queue.push(cb),
  );
  return () => {
    for (let cb = queue.shift(); cb; cb = queue.shift()) cb(0);
  };
}

function target(name: string, scrolled: string[]): HTMLElement {
  const el = document.body.appendChild(document.createElement("div"));
  el.scrollIntoView = () => {
    scrolled.push(name);
  };
  return el;
}

describe("scrollToAnchor", () => {
  it("aligns the target twice", () => {
    const runFrames = stubFrames();
    const scrolled: string[] = [];
    scrollToAnchor(target("a", scrolled));
    runFrames();
    expect(scrolled).toEqual(["a", "a"]);
  });

  it("cancels the pending scrolls of an earlier call", () => {
    const runFrames = stubFrames();
    const scrolled: string[] = [];
    scrollToAnchor(target("older", scrolled));
    scrollToAnchor(target("newer", scrolled));
    runFrames();
    expect(scrolled).toEqual(["newer", "newer"]);
  });
});
