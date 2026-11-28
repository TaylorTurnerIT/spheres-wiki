import { describe, expect, it } from "vitest";
import { checkHtmlIntegrity } from "../../scripts/lib/html-integrity.mjs";

describe("checkHtmlIntegrity passing cases", () => {
  it("accepts clean HTML and ignores IDs repeated only inside templates", () => {
    const html = `
      <main>
        <h2 id="overview">Overview</h2>
        <template id="tab-template"><h2 id="overview">Clone</h2></template>
        <details>
          <summary>More</summary>
          <p>Body</p>
        </details>
        <table>
          <tr><th>Col 1</th><th>Col 2</th></tr>
          <tr><td>A</td><td>B</td></tr>
        </table>
      </main>
    `;
    expect(checkHtmlIntegrity(html, "clean.html")).toEqual([]);
  });

  it("skips strict cell counts for tables using colspan or rowspan", () => {
    const html = `
      <main>
        <table>
          <tr><th colspan="2">Group</th></tr>
          <tr><td>Left</td><td>Right</td></tr>
        </table>
      </main>
    `;
    expect(checkHtmlIntegrity(html, "colspan.html")).toEqual([]);
  });

  it("returns no errors when <main> is absent", () => {
    const html = '<meta http-equiv="refresh" content="0;url=/dest/">';
    expect(checkHtmlIntegrity(html, "redirect.html")).toEqual([]);
  });
});

describe("checkHtmlIntegrity failing cases", () => {
  it("rejects duplicate ids inside <main>", () => {
    const html = '<main><h3 id="dup">One</h3><h4 id="dup">Two</h4></main>';
    expect(checkHtmlIntegrity(html, "dup.html")).toEqual([
      'dup.html: duplicate <main> id="dup"',
    ]);
  });

  it("rejects mismatched table column counts inside <main>", () => {
    const html = `
      <main>
        <table>
          <tr><th>A</th><th>B</th></tr>
          <tr><td>1</td><td>2</td><td>3</td></tr>
        </table>
      </main>
    `;
    expect(checkHtmlIntegrity(html, "table.html")).toEqual([
      "table.html: table row 2 has 3 cells (expected 2)",
    ]);
  });

  it("rejects double-escaped &amp;amp; entities inside <main>", () => {
    const html = "<main><p>Discords &amp;amp; tools</p></main>";
    expect(checkHtmlIntegrity(html, "amp.html")).toEqual([
      "amp.html: double-escaped &amp;amp; entity inside <main>",
    ]);
  });

  it("rejects stray closing </summary> tags inside <main>", () => {
    const html = "<main><details></summary></details></main>";
    expect(checkHtmlIntegrity(html, "stray-summary.html")).toEqual([
      "stray-summary.html: unbalanced <summary> tags inside <main> (open=0, close=1)",
    ]);
  });

  it("rejects unclosed <details> tags inside <main>", () => {
    const html = "<main><details><summary>Open</summary><p>Text</p></main>";
    expect(checkHtmlIntegrity(html, "unclosed-details.html")).toEqual([
      "unclosed-details.html: unbalanced <details> tags inside <main> (open=1, close=0)",
    ]);
  });
});
