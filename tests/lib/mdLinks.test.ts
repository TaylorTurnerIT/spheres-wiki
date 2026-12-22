import { mdLinksToHtml } from "@spheres-wiki/core/lib/mdLinks";
import { describe, expect, it } from "vitest";

describe("mdLinksToHtml", () => {
  it("converts markdown links to anchors", () => {
    expect(
      mdLinksToHtml("See [Mighty Bow](https://example.com/a) for details."),
    ).toBe(
      'See <a href="https://example.com/a" target="_blank" rel="noopener noreferrer">Mighty Bow</a> for details.',
    );
  });

  it("converts multiple links", () => {
    expect(mdLinksToHtml("[a](http://x) and [b](http://y)")).toBe(
      '<a href="http://x" target="_blank" rel="noopener noreferrer">a</a> and <a href="http://y" target="_blank" rel="noopener noreferrer">b</a>',
    );
  });

  it("allows root-relative links without opening a new tab", () => {
    expect(mdLinksToHtml("See [Destruction](/power/destruction/).")).toBe(
      'See <a href="/power/destruction/">Destruction</a>.',
    );
  });

  it("strips links when stripLinks is set and still escapes HTML", () => {
    expect(
      mdLinksToHtml("See [Mighty Bow](https://example.com/a).", {
        stripLinks: true,
      }),
    ).toBe("See Mighty Bow.");
    expect(
      mdLinksToHtml("<b>Hi</b> [<script>x</script>](https://example.com/a)", {
        stripLinks: true,
      }),
    ).toBe("&lt;b&gt;Hi&lt;/b&gt; &lt;script&gt;x&lt;/script&gt;");
  });

  it("leaves plain text untouched when free of special characters", () => {
    expect(mdLinksToHtml("no links here")).toBe("no links here");
  });

  it("escapes <script> and raw HTML in surrounding text and link labels", () => {
    expect(mdLinksToHtml("<script>alert(1)</script>")).toBe(
      "&lt;script&gt;alert(1)&lt;/script&gt;",
    );
    expect(
      mdLinksToHtml(
        'Before <img src=x onerror=alert(1)> [<script>x</script> & "q"](https://example.com/a?x=1&y=2) after',
      ),
    ).toBe(
      'Before &lt;img src=x onerror=alert(1)&gt; <a href="https://example.com/a?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">&lt;script&gt;x&lt;/script&gt; &amp; &quot;q&quot;</a> after',
    );
  });

  it("escapes double quotes in href attributes to prevent breakout", () => {
    const ext = mdLinksToHtml('[evil](https://example.com/" onclick="x)');
    expect(ext).toBe(
      '<a href="https://example.com/&quot; onclick=&quot;x" target="_blank" rel="noopener noreferrer">evil</a>',
    );
    expect(ext).not.toContain('" onclick="');

    const rel = mdLinksToHtml('[evil](/power/" onmouseover="x)');
    expect(rel).toBe('<a href="/power/&quot; onmouseover=&quot;x">evil</a>');
    expect(rel).not.toContain('" onmouseover="');
  });

  it("rejects javascript:, data:, vbscript:, protocol-relative, and relative hrefs", () => {
    const blocked = [
      "[click](javascript:alert(1))",
      "[click](JaVaScRiPt:alert(1))",
      "[click](  javascript:alert(1))",
      "[click](java\tscript:alert(1))",
      "[click](data:text/html,<script>alert(1)</script>)",
      "[click](vbscript:msgbox(1))",
      "[click](//evil.example/phish)",
      "[click](/\\evil.example/phish)",
      "[click](http:evil.example)",
      "[click](relative/path)",
    ];
    for (const input of blocked) {
      const out = mdLinksToHtml(input);
      expect(out).not.toContain("<a ");
      expect(out).not.toContain("javascript:");
      expect(out).not.toContain("data:");
      expect(out).not.toContain("vbscript:");
      expect(out).not.toContain("<script>");
    }
    expect(mdLinksToHtml("[<b>click</b>](javascript:alert(1))")).toBe(
      "&lt;b&gt;click&lt;/b&gt;)",
    );
  });
});
