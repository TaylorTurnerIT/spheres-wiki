// @vitest-environment happy-dom

import fs from "node:fs";
import path from "node:path";
import { createTocEngine } from "@spheres-wiki/core/lib/tocEngine";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("TOC Scrollspy & Collapsible Section Verification", () => {
  const rootDir = path.resolve(__dirname, "../../");
  const tocPath = path.join(
    rootDir,
    "packages/core/src/components/TableOfContents.astro",
  );
  const classClientPath = path.join(
    rootDir,
    "packages/pf1e/src/lib/classPageClient.ts",
  );
  const sphereShellPath = path.join(
    rootDir,
    "packages/spheres/src/components/SpherePageShell.astro",
  );
  const spherePath = path.join(
    rootDir,
    "sites/spheres/src/pages/[system]/[sphere]/index.astro",
  );
  const sphereClientPath = path.join(
    rootDir,
    "packages/core/src/lib/catalogHubClient.ts",
  );
  const collapseClientPath = path.join(
    rootDir,
    "packages/core/src/lib/collapseClient.ts",
  );

  afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("verifies TableOfContents.astro queries both data-feature-id and data-cat-id", () => {
    const content = fs.readFileSync(tocPath, "utf8");
    expect(content).toContain(
      `[data-feature-id="\${cat.dataset.tocSection}"], [data-cat-id="\${cat.dataset.tocSection}"]`,
    );
  });

  it("verifies that trait catalog toggles pass the feature id through collapseClient", () => {
    const content = fs.readFileSync(classClientPath, "utf8");
    expect(content).toContain("@spheres-wiki/core/lib/collapseClient");
    expect(content).toContain(
      "bindCollapseToggle(btn, target, btn.dataset.featureId, signal)",
    );
  });

  it("verifies that [system]/[sphere]/index.astro wires section toggles through collapseClient", () => {
    const pageContent = fs.readFileSync(spherePath, "utf8");
    const shellContent = fs.readFileSync(sphereShellPath, "utf8");
    const clientContent = fs.readFileSync(sphereClientPath, "utf8");
    expect(pageContent).toContain("SpherePageShell");
    expect(shellContent).toContain("@spheres-wiki/core/lib/catalogHubClient");
    expect(clientContent).toContain("./collapseClient");
    expect(clientContent).toContain(
      "bindCollapseToggle(btn, entries, btn.dataset.catId, signal)",
    );
  });

  it("verifies that collapseClient dispatches class-feature-collapse with the section id", () => {
    const content = fs.readFileSync(collapseClientPath, "utf8");
    expect(content).toContain("class-feature-collapse");
    expect(content).toContain("detail: { id: sectionId, collapsed: !expand }");
  });

  it("never activates headings or sub-links inside collapsed or hidden sections", () => {
    class FakeIntersectionObserver {
      disconnect = vi.fn();
      observe = vi.fn();
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    document.body.innerHTML = `
      <nav class="toc">
        <ul>
          <li data-toc-section="sec-collapsed">
            <a href="#sec-collapsed">Collapsed Section</a>
            <a href="#card-in-collapsed" data-toc-item="card-in-collapsed">Collapsed Card</a>
          </li>
          <li data-toc-section="sec-visible">
            <a href="#sec-visible">Visible Section</a>
            <a href="#card-hidden" data-toc-item="card-hidden">Hidden Card</a>
            <a href="#card-visible" data-toc-item="card-visible">Visible Card</a>
          </li>
        </ul>
      </nav>
      <div hidden="until-found" aria-hidden="true">
        <h2 id="sec-collapsed" class="section-heading-text">Collapsed Section</h2>
        <div id="card-in-collapsed" class="entry-card-block">Collapsed Card</div>
      </div>
      <div>
        <h2 id="sec-visible" class="section-heading-text">Visible Section</h2>
        <div id="card-hidden" class="entry-card-block" hidden>Hidden Card</div>
        <div id="card-visible" class="entry-card-block">Visible Card</div>
      </div>
    `;

    for (const id of [
      "sec-collapsed",
      "card-in-collapsed",
      "sec-visible",
      "card-hidden",
      "card-visible",
    ]) {
      const el = document.getElementById(id);
      if (!el) throw new Error(`Missing fixture element #${id}`);
      el.getBoundingClientRect = () =>
        ({
          top: 10,
          bottom: 50,
          left: 0,
          right: 200,
          width: 200,
          height: 40,
          x: 0,
          y: 10,
          toJSON: () => ({}),
        }) as DOMRect;
    }

    const nav = document.querySelector<HTMLElement>(".toc");
    if (!nav) throw new Error("Missing .toc fixture");
    const engine = createTocEngine({ nav });
    expect(engine).not.toBeNull();

    expect(
      nav
        .querySelector('[data-toc-section="sec-collapsed"]')
        ?.classList.contains("is-active"),
    ).toBe(false);
    expect(
      nav
        .querySelector('[data-toc-section="sec-visible"]')
        ?.classList.contains("is-active"),
    ).toBe(true);
    expect(
      nav
        .querySelector('[data-toc-item="card-in-collapsed"]')
        ?.classList.contains("is-current"),
    ).toBe(false);
    expect(
      nav
        .querySelector('[data-toc-item="card-hidden"]')
        ?.classList.contains("is-current"),
    ).toBe(false);
    expect(
      nav
        .querySelector('[data-toc-item="card-visible"]')
        ?.classList.contains("is-current"),
    ).toBe(true);

    engine?.stop();
  });
});
