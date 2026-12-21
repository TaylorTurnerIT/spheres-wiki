// @vitest-environment happy-dom

import {
  fetchSameOriginText,
  isSafeHref,
  isSameOriginUrl,
  sanitizeHref,
} from "@spheres-wiki/core/lib/safeDom";
import {
  renderPagefindExcerpt,
  sanitizePagefindExcerptHtml,
} from "@spheres-wiki/core/lib/safeExcerpt";
import { sanitizeHtmlFragment } from "@spheres-wiki/core/lib/safeHtml";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("safeDom URL guards", () => {
  it("allows safe relative, hash, query, root-relative, http, and https hrefs", () => {
    expect(isSafeHref("/power/alteration/")).toBe(true);
    expect(isSafeHref("relative/path")).toBe(true);
    expect(isSafeHref("./item")).toBe(true);
    expect(isSafeHref("../parent")).toBe(true);
    expect(isSafeHref("#section-1")).toBe(true);
    expect(isSafeHref("?q=fire")).toBe(true);
    expect(isSafeHref("https://spheres.wiki/search/")).toBe(true);
    expect(isSafeHref("http://localhost:4321/feats/")).toBe(true);
  });

  it("blocks dangerous schemes, protocol-relative, backslashes, and control chars", () => {
    expect(isSafeHref("")).toBe(false);
    expect(isSafeHref("   ")).toBe(false);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref("JAVASCRIPT:alert(1)")).toBe(false);
    expect(isSafeHref("java\tscript:alert(1)")).toBe(false);
    expect(isSafeHref("java\nscript:alert(1)")).toBe(false);
    expect(isSafeHref("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeHref("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeHref("//evil.example/path")).toBe(false);
    expect(isSafeHref("\\\\evil.example\\path")).toBe(false);
    expect(isSafeHref("/\\evil.example")).toBe(false);
    expect(isSafeHref("\\/evil.example")).toBe(false);
    expect(isSafeHref("\u0000/safe")).toBe(false);
    expect(isSafeHref(" /safe\u007f")).toBe(false);
    expect(sanitizeHref("javascript:alert(1)", "/fallback/")).toBe(
      "/fallback/",
    );
    expect(sanitizeHref(null)).toBe("#");
    expect(sanitizeHref("  /feats/  ")).toBe("/feats/");
  });

  it("validates same-origin URLs strictly", () => {
    const base = "https://spheres.wiki/search/";
    expect(isSameOriginUrl("/power/alteration/", base)).toBe(true);
    expect(isSameOriginUrl("https://spheres.wiki/feats/", base)).toBe(true);
    expect(isSameOriginUrl("https://evil.example/feats/", base)).toBe(false);
    expect(isSameOriginUrl("http://spheres.wiki/feats/", base)).toBe(false);
    expect(isSameOriginUrl("//evil.example/feats/", base)).toBe(false);
    expect(isSameOriginUrl("javascript:alert(1)", base)).toBe(false);
    expect(isSameOriginUrl("/ok", "about:blank")).toBe(false);
  });

  it("fetchSameOriginText blocks cross-origin requests and redirects", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await expect(
      fetchSameOriginText("https://evil.example/payload.html", {
        baseHref: "https://spheres.wiki/",
      }),
    ).rejects.toThrow(/Blocked cross-origin/);
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockResolvedValueOnce({
      ok: true,
      url: "https://evil.example/redirected.html",
      text: async () => "bad",
    } as Response);
    await expect(
      fetchSameOriginText("/entry/", { baseHref: "https://spheres.wiki/" }),
    ).rejects.toThrow(/redirect/);

    fetchSpy.mockResolvedValueOnce({
      ok: true,
      url: "https://spheres.wiki/entry/",
      text: async () => "<div class='entry-description'>Safe</div>",
    } as Response);
    await expect(
      fetchSameOriginText("/entry/", { baseHref: "https://spheres.wiki/" }),
    ).resolves.toContain("Safe");
  });
});

describe("safeDom HTML sanitizers", () => {
  it("renderPagefindExcerpt preserves only bare <mark> tags and text", () => {
    const raw =
      'Cast <mark onclick="alert(1)" class="x">fire</mark> <b>bolt</b> <img src=x onerror=alert(1)><script>alert(2)</script>2 &lt; 3';
    const frag = renderPagefindExcerpt(raw);
    const wrap = document.createElement("div");
    wrap.appendChild(frag);
    expect(wrap.innerHTML).toBe("Cast <mark>fire</mark> bolt 2 &lt; 3");
    expect(sanitizePagefindExcerptHtml(raw)).toBe(
      "Cast <mark>fire</mark> bolt 2 &lt; 3",
    );
  });

  it("sanitizeHtmlFragment builds a new fragment stripping executable tags and attrs", () => {
    const source = document.createElement("div");
    source.className = "entry-description";
    source.setAttribute("onclick", "alert(1)");
    source.setAttribute("style", "color:red");
    source.setAttribute("data-tt-body", "<b>bad</b>");
    source.setAttribute("name", "clobber");
    source.innerHTML = [
      "<script>alert(1)</script>",
      "<style>body{display:none}</style>",
      '<iframe srcdoc="<p>bad</p>"></iframe>',
      "<form action='https://evil.example'><input value='x'></form>",
      "<base href='https://evil.example/'>",
      "<meta http-equiv='refresh' content='0;url=https://evil.example'>",
      '<a href="javascript:alert(1)" onclick="alert(2)">Bad</a>',
      '<a href="https://example.com" target="_blank">External</a>',
      "<aside class=\"wiki-note\"><section><p data-safe='ok'>Rules text</p></section></aside>",
    ].join("");
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const foreignObject = document.createElementNS(svgNS, "foreignObject");
    const nestedScript = document.createElement("script");
    nestedScript.textContent = "alert(3)";
    foreignObject.appendChild(nestedScript);
    const safeUse = document.createElementNS(svgNS, "use");
    safeUse.setAttribute("href", "#ui-info");
    const badUse = document.createElementNS(svgNS, "use");
    badUse.setAttribute("href", "https://evil.example/sprite.svg#x");
    svg.append(foreignObject, safeUse, badUse);
    source.appendChild(svg);

    const frag = sanitizeHtmlFragment(source);
    // Original element is not mutated.
    expect(source.querySelector("script")).not.toBeNull();

    const out = document.createElement("div");
    out.appendChild(frag);

    expect(
      out.querySelector(
        "script, style, iframe, form, base, meta, input, foreignObject",
      ),
    ).toBeNull();
    const root = out.firstElementChild as HTMLElement;
    expect(root.className).toBe("entry-description");
    expect(root.getAttribute("onclick")).toBeNull();
    expect(root.getAttribute("style")).toBeNull();
    expect(root.getAttribute("data-tt-body")).toBeNull();
    expect(root.getAttribute("name")).toBeNull();

    const links = Array.from(out.querySelectorAll("a"));
    expect(links[0].getAttribute("href")).toBeNull();
    expect(links[0].getAttribute("onclick")).toBeNull();
    expect(links[1].getAttribute("href")).toBe("https://example.com");
    expect(links[1].getAttribute("rel")).toBe("noopener noreferrer");

    const uses = Array.from(out.querySelectorAll("use"));
    expect(uses[0].getAttribute("href")).toBe("#ui-info");
    expect(uses[1].getAttribute("href")).toBeNull();

    expect(
      out.querySelector("aside.wiki-note section p")?.getAttribute("data-safe"),
    ).toBe("ok");
    expect(out.querySelector("aside.wiki-note section p")?.textContent).toBe(
      "Rules text",
    );
  });
});
