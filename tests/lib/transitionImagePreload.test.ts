// @vitest-environment happy-dom

import {
  collectPriorityImageUrls,
  initTransitionImagePreload,
  preloadDocumentImages,
} from "@spheres-wiki/core/lib/transitionImagePreload";
import { afterEach, describe, expect, it, vi } from "vitest";

const originalImage = globalThis.Image;

afterEach(() => {
  globalThis.Image = originalImage;
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  delete (window as unknown as Record<string, unknown>)
    .__spheresTransitionImagePreloadRuntime;
});

function buildDoc(headHtml: string, bodyHtml: string): Document {
  const doc = document.implementation.createHTMLDocument("test");
  doc.head.innerHTML = headHtml;
  doc.body.innerHTML = bodyHtml;
  return doc;
}

describe("transitionImagePreload", () => {
  it("collects media-matched image preloads and deduplicates eager/high-priority img sources", () => {
    const doc = buildDoc(
      `
        <link rel="preload" as="image" href="/_astro/hero-1x.webp" media="(max-width: 768px)" />
        <link rel="preload" as="image" href="/_astro/hero-2x.webp" media="(min-width: 1400px)" />
        <link rel="preload" as="font" href="/_astro/font.woff2" />
      `,
      `
        <img src="/_astro/cover-1.webp" loading="eager" decoding="sync" />
        <img src="/_astro/cover-1.webp" loading="eager" decoding="sync" />
        <img src="/_astro/hero-2x.webp" loading="eager" />
        <img src="/_astro/cover-2.webp" fetchpriority="high" />
        <img src="/_astro/below-fold.webp" loading="lazy" />
      `,
    );

    const win = {
      matchMedia: (query: string) =>
        ({ matches: query.includes("1400px") }) as MediaQueryList,
    };

    expect(collectPriorityImageUrls(doc, win)).toEqual({
      preloadUrls: ["/_astro/hero-2x.webp"],
      eagerUrls: ["/_astro/cover-1.webp", "/_astro/cover-2.webp"],
    });
  });

  it("decodes priority images, swallows decode failures, and enforces the timeout cap", async () => {
    const decoded: string[] = [];
    class FakeImage {
      decoding = "";
      complete = false;
      naturalWidth = 0;
      private _src = "";
      set src(val: string) {
        this._src = val;
      }
      get src() {
        return this._src;
      }
      decode() {
        decoded.push(this._src);
        if (this._src.includes("broken")) {
          return Promise.reject(new Error("decode error"));
        }
        if (this._src.includes("slow")) {
          return new Promise<void>(() => {});
        }
        this.complete = true;
        this.naturalWidth = 64;
        return Promise.resolve();
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;

    const fastDoc = buildDoc(
      '<link rel="preload" as="image" href="/_astro/hero.webp" />',
      `
        <img src="/_astro/ok.webp" loading="eager" />
        <img src="/_astro/broken.webp" loading="eager" />
      `,
    );
    await preloadDocumentImages(fastDoc, { timeoutMs: 200 });
    expect(decoded).toEqual([
      "/_astro/hero.webp",
      "/_astro/ok.webp",
      "/_astro/broken.webp",
    ]);

    const slowDoc = buildDoc(
      "",
      '<img src="/_astro/slow.webp" loading="eager" />',
    );
    const start = performance.now();
    await preloadDocumentImages(slowDoc, { timeoutMs: 25 });
    expect(performance.now() - start).toBeLessThan(150);
  });

  it("stops waiting immediately when the navigation AbortSignal aborts", async () => {
    class HangingImage {
      decoding = "";
      complete = false;
      naturalWidth = 0;
      src = "";
      decode() {
        return new Promise<void>(() => {});
      }
    }
    globalThis.Image = HangingImage as unknown as typeof Image;

    const controller = new AbortController();
    const doc = buildDoc("", '<img src="/_astro/hang.webp" loading="eager" />');
    const pending = preloadDocumentImages(doc, {
      signal: controller.signal,
      timeoutMs: 5000,
    });
    controller.abort();
    await pending;
  });

  it("wraps astro:before-preparation loader once and preloads newDocument images", async () => {
    const seen: string[] = [];
    class FakeImage {
      decoding = "";
      complete = false;
      naturalWidth = 0;
      src = "";
      decode() {
        seen.push(this.src);
        this.complete = true;
        this.naturalWidth = 64;
        return Promise.resolve();
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;

    initTransitionImagePreload({ timeoutMs: 50 });
    // Second call is a singleton no-op for the event listener.
    initTransitionImagePreload({ timeoutMs: 50 });

    const incoming = buildDoc(
      "",
      '<img src="/_astro/badge.webp" loading="eager" />',
    );
    const originalLoader = vi.fn(async () => {
      event.newDocument = incoming;
    });
    const event = new Event("astro:before-preparation", {
      cancelable: true,
    }) as Event & {
      loader: () => Promise<void>;
      newDocument?: Document;
      signal: AbortSignal;
    };
    event.loader = originalLoader;
    event.signal = new AbortController().signal;

    document.dispatchEvent(event);
    await event.loader();

    expect(originalLoader).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(["/_astro/badge.webp"]);
  });
});
