// @vitest-environment happy-dom

import { initGlobalTooltipRuntime } from "@spheres-wiki/core/lib/globalTooltipClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FIXTURE_HTML = `
  <div id="unrelated-scroller"><button id="unrelated-btn" type="button">Other</button></div>
  <div class="publisher-buttons">
    <a id="dds-link" href="/contact/" class="pub-btn"
       data-tooltip="Official DDS server"
       aria-describedby="sidebar-discord-dds-desc">
      <img id="dds-img" alt="" />
      <span id="dds-name">Drop Dead Studios</span>
    </a>
    <a id="drs-link" href="/contact/" class="pub-btn"
       data-tooltip="Newer DRS server"
       aria-describedby="sidebar-discord-drs-desc">
      <span id="drs-name">Diamond Recreational Studios</span>
    </a>
    <span id="sidebar-discord-dds-desc" class="sr-only">Official DDS server</span>
    <span id="sidebar-discord-drs-desc" class="sr-only">Newer DRS server</span>
  </div>
  <div id="table-scroller" class="class-table-wrapper">
    <span id="cam-tt" class="tt" tabindex="0"
          data-tooltip="Casting Ability Modifier"
          aria-describedby="class-table-cam-desc">CAM</span>
  </div>
  <span id="class-table-cam-desc" class="sr-only">Casting Ability Modifier</span>
  <a id="tag-badge" href="/tags/meld/" class="tag-wrapper talent-tag"
     data-tt-name="Meld"
     data-tt-desc="Merges entities."
     data-tt-source="Ultimate Spheres of Power">Meld</a>
  <span id="standalone-info" class="info-tooltip" tabindex="0" aria-describedby="standalone-tip">
    <span id="standalone-tip" class="info-tooltip-content" role="tooltip">Backup tip</span>
  </span>
  <div class="pref-segmented">
    <span id="pref-info" class="info-tooltip" tabindex="0">
      <span class="info-tooltip-content" role="tooltip">Edition tip</span>
    </span>
  </div>
  <div id="global-tag-tooltip" popover="manual" class="tag-tooltip" role="tooltip" aria-hidden="true">
    <span class="tag-tooltip-name"></span>
    <span class="tag-tooltip-desc"></span>
    <span class="tag-tooltip-source"></span>
  </div>
`;

let cleanup: (() => void) | null = null;

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing test element #${id}`);
  return el;
}

function isOpen(): boolean {
  const tt = document.getElementById("global-tag-tooltip");
  return tt?.classList.contains("is-visible") ?? false;
}

function tooltipDesc(): string {
  return (
    document.querySelector("#global-tag-tooltip .tag-tooltip-desc")
      ?.textContent ?? ""
  );
}

function mouseOver(
  target: Element,
  relatedTarget: Element | null = null,
): void {
  target.dispatchEvent(
    new MouseEvent("mouseover", { bubbles: true, relatedTarget }),
  );
}

function mouseOut(target: Element, relatedTarget: Element | null = null): void {
  target.dispatchEvent(
    new MouseEvent("mouseout", { bubbles: true, relatedTarget }),
  );
}

function focusIn(target: Element, relatedTarget: Element | null = null): void {
  target.dispatchEvent(
    new FocusEvent("focusin", { bubbles: true, relatedTarget }),
  );
}

function focusOut(target: Element, relatedTarget: Element | null = null): void {
  target.dispatchEvent(
    new FocusEvent("focusout", { bubbles: true, relatedTarget }),
  );
}

function pressEscape(): void {
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = FIXTURE_HTML;
  cleanup = initGlobalTooltipRuntime().cleanup;
});

afterEach(() => {
  cleanup?.();
  cleanup = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("globalTooltipClient", () => {
  it("keeps a hovered [data-tooltip] open when focusout fires on unrelated controls", () => {
    const dds = byId("dds-link");
    const unrelated = byId("unrelated-btn");

    mouseOver(dds);
    expect(isOpen()).toBe(true);
    expect(tooltipDesc()).toBe("Official DDS server");

    focusOut(unrelated, document.body);
    expect(isOpen()).toBe(true);
    expect(tooltipDesc()).toBe("Official DDS server");
  });

  it("restores a focused trigger tooltip after leaving a hovered second trigger", () => {
    const dds = byId("dds-link");
    const drs = byId("drs-link");

    dds.focus();
    focusIn(dds);
    expect(tooltipDesc()).toBe("Official DDS server");

    mouseOver(drs);
    expect(tooltipDesc()).toBe("Newer DRS server");

    mouseOut(drs, document.body);
    vi.advanceTimersByTime(100);
    expect(isOpen()).toBe(true);
    expect(tooltipDesc()).toBe("Official DDS server");
  });

  it("keeps the portal tooltip open when pointer moves onto #global-tag-tooltip within 100ms", () => {
    const dds = byId("dds-link");
    const tt = byId("global-tag-tooltip");

    mouseOver(dds);
    mouseOut(dds, document.body);
    vi.advanceTimersByTime(50);
    mouseOver(tt);
    vi.advanceTimersByTime(100);

    expect(isOpen()).toBe(true);
    expect(tooltipDesc()).toBe("Official DDS server");
  });

  it("keeps Escape dismissal sticky across child nodes and clears after leaving trigger", () => {
    const dds = byId("dds-link");
    const img = byId("dds-img");
    const name = byId("dds-name");
    const tt = byId("global-tag-tooltip");

    mouseOver(img);
    expect(isOpen()).toBe(true);

    pressEscape();
    expect(isOpen()).toBe(false);

    mouseOut(img, name);
    mouseOver(name, img);
    expect(isOpen()).toBe(false);

    mouseOut(name, document.body);
    mouseOver(dds, document.body);
    expect(isOpen()).toBe(true);

    mouseOut(dds, tt);
    mouseOver(tt, dds);
    pressEscape();
    expect(isOpen()).toBe(false);
    mouseOver(dds, tt);
    expect(isOpen()).toBe(true);
  });

  it("keeps a dismissed portal trigger suppressed across hovering another trigger or refocusing while hovered", () => {
    const dds = byId("dds-link");
    const drs = byId("drs-link");

    // Focus A -> Escape -> hover B -> leave B -> A stays dismissed.
    dds.focus();
    focusIn(dds);
    pressEscape();
    expect(isOpen()).toBe(false);

    mouseOver(drs);
    expect(isOpen()).toBe(true);
    expect(tooltipDesc()).toBe("Newer DRS server");

    mouseOut(drs, document.body);
    vi.advanceTimersByTime(100);
    expect(isOpen()).toBe(false);

    // Clear A by blurring, then hover + focus A -> Escape -> blur -> refocus while hovered.
    dds.blur();
    focusOut(dds, document.body);

    mouseOver(dds);
    dds.focus();
    focusIn(dds);
    expect(isOpen()).toBe(true);

    pressEscape();
    expect(isOpen()).toBe(false);

    dds.blur();
    focusOut(dds, document.body);
    dds.focus();
    focusIn(dds);
    expect(isOpen()).toBe(false);

    // Once both focus and hover leave A, re-entering opens again.
    dds.blur();
    focusOut(dds, document.body);
    mouseOut(dds, document.body);
    mouseOver(dds);
    expect(isOpen()).toBe(true);
  });

  it("closes an open trigger immediately when moving directly onto a dismissed trigger", () => {
    const dds = byId("dds-link");
    const drs = byId("drs-link");

    dds.focus();
    focusIn(dds);
    pressEscape();
    expect(isOpen()).toBe(false);

    mouseOver(drs);
    expect(isOpen()).toBe(true);
    expect(tooltipDesc()).toBe("Newer DRS server");

    // Direct pointer transition from B onto dismissed A closes B immediately.
    mouseOut(drs, dds);
    mouseOver(dds, drs);
    expect(isOpen()).toBe(false);

    vi.advanceTimersByTime(100);
    expect(isOpen()).toBe(false);
  });

  it("keeps standalone .info-tooltip dismissed after focusout and refocus while hovered, and dismisses .pref-segmented on its container", () => {
    const info = byId("standalone-info");
    const prefInfo = byId("pref-info");
    const prefSegmented = prefInfo.closest<HTMLElement>(".pref-segmented");

    info.focus();
    focusIn(info);
    mouseOver(info);
    pressEscape();
    expect(info.dataset.tooltipDismissed).toBe("true");

    info.blur();
    focusOut(info, document.body);
    expect(info.dataset.tooltipDismissed).toBe("true");

    // Tabbing back while pointer still hovers must keep it dismissed.
    info.focus();
    focusIn(info);
    expect(info.dataset.tooltipDismissed).toBe("true");

    // Leaving with pointer while focused keeps it dismissed until focus also leaves.
    mouseOut(info, document.body);
    expect(info.dataset.tooltipDismissed).toBe("true");

    info.blur();
    focusOut(info, document.body);
    expect(info.dataset.tooltipDismissed).toBeUndefined();

    prefInfo.focus();
    focusIn(prefInfo);
    mouseOver(prefInfo);
    pressEscape();
    expect(prefInfo.dataset.tooltipDismissed).toBeUndefined();
    expect(prefSegmented?.dataset.tooltipDismissed).toBe("true");
  });

  it("closes on non-bubbling nested container scroll but ignores unrelated element scroll", () => {
    const cam = byId("cam-tt");
    const wrapper = byId("table-scroller");
    const unrelated = byId("unrelated-scroller");

    cam.focus();
    focusIn(cam);
    expect(isOpen()).toBe(true);

    unrelated.dispatchEvent(new Event("scroll", { bubbles: false }));
    expect(isOpen()).toBe(true);

    wrapper.dispatchEvent(new Event("scroll", { bubbles: false }));
    expect(isOpen()).toBe(false);
  });

  it("preserves static aria-describedby and dynamically wires TagBadge aria-describedby", () => {
    const dds = byId("dds-link");
    const badge = byId("tag-badge");

    mouseOver(dds);
    expect(dds.getAttribute("aria-describedby")).toBe(
      "sidebar-discord-dds-desc",
    );
    mouseOut(dds, document.body);
    vi.advanceTimersByTime(100);
    expect(dds.getAttribute("aria-describedby")).toBe(
      "sidebar-discord-dds-desc",
    );

    expect(badge.getAttribute("aria-describedby")).toBeNull();
    mouseOver(badge);
    expect(badge.getAttribute("aria-describedby")).toBe("global-tag-tooltip");
    pressEscape();
    expect(badge.getAttribute("aria-describedby")).toBeNull();
  });

  it("clears timers, animation frames, dynamic aria-describedby, and listeners on astro:before-swap and cleanup", () => {
    const badge = byId("tag-badge");
    const dds = byId("dds-link");
    const rafSpy = vi
      .spyOn(window, "requestAnimationFrame")
      .mockReturnValue(4242);
    const cancelRafSpy = vi.spyOn(window, "cancelAnimationFrame");

    try {
      mouseOver(badge);
      expect(badge.getAttribute("aria-describedby")).toBe("global-tag-tooltip");
      mouseOut(badge, document.body);
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      expect(cancelRafSpy).not.toHaveBeenCalledWith(4242);

      document.dispatchEvent(new Event("astro:before-swap"));
      expect(vi.getTimerCount()).toBe(0);
      expect(cancelRafSpy).toHaveBeenCalledWith(4242);
      expect(badge.getAttribute("aria-describedby")).toBeNull();
      expect(isOpen()).toBe(false);

      document.dispatchEvent(new Event("astro:page-load"));
      mouseOver(dds);
      expect(isOpen()).toBe(true);

      cleanup?.();
      cleanup = null;
      expect(isOpen()).toBe(false);

      // Re-dispatching astro:page-load after cleanup must not re-attach refs or listeners.
      document.dispatchEvent(new Event("astro:page-load"));
      mouseOver(dds);
      expect(isOpen()).toBe(false);
    } finally {
      rafSpy.mockRestore();
      cancelRafSpy.mockRestore();
    }
  });

  it("shows optional data-tooltip-title for [data-tooltip] triggers and hides it for plain triggers", () => {
    const tt = byId("global-tag-tooltip");
    const nameEl = tt.querySelector<HTMLElement>(".tag-tooltip-name");
    const cam = byId("cam-tt");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.tooltip = "Line 1\nLine 2";
    btn.dataset.tooltipTitle = "Weapon Bonus Pricing";
    document.body.appendChild(btn);

    mouseOver(btn);
    expect(isOpen()).toBe(true);
    expect(nameEl?.textContent).toBe("Weapon Bonus Pricing");
    expect(nameEl?.style.display).toBe("");
    expect(tooltipDesc()).toBe("Line 1\nLine 2");

    mouseOut(btn, cam);
    mouseOver(cam, btn);
    expect(nameEl?.textContent).toBe("");
    expect(nameEl?.style.display).toBe("none");
    expect(tooltipDesc()).toBe("Casting Ability Modifier");
  });

  it("uses the Popover API path when showPopover/hidePopover are supported", () => {
    cleanup?.();
    let popoverOpen = false;
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    const origMatches = Element.prototype.matches;
    const showSpy = vi.fn(() => {
      popoverOpen = true;
    });
    const hideSpy = vi.fn(() => {
      popoverOpen = false;
    });
    proto.showPopover = showSpy;
    proto.hidePopover = hideSpy;
    Element.prototype.matches = function (selector: string) {
      if (selector === ":popover-open") return popoverOpen;
      return origMatches.call(this, selector);
    };

    try {
      cleanup = initGlobalTooltipRuntime().cleanup;
      const dds = byId("dds-link");
      mouseOver(dds);
      expect(showSpy).toHaveBeenCalledTimes(1);
      expect(popoverOpen).toBe(true);
      pressEscape();
      expect(hideSpy).toHaveBeenCalledTimes(1);
      expect(popoverOpen).toBe(false);
    } finally {
      cleanup?.();
      cleanup = null;
      Reflect.deleteProperty(proto, "showPopover");
      Reflect.deleteProperty(proto, "hidePopover");
      Element.prototype.matches = origMatches;
    }
  });

  it("dismisses portal and focused standalone tooltips when tapping outside on touch/pointerdown", () => {
    const dds = byId("dds-link");
    const unrelated = byId("unrelated-btn");
    const standalone = byId("standalone-info");

    mouseOver(dds);
    expect(isOpen()).toBe(true);

    unrelated.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(isOpen()).toBe(false);

    standalone.focus();
    expect(document.activeElement).toBe(standalone);
    unrelated.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(standalone.dataset.tooltipDismissed).toBe("true");
  });

  it("resolves deduplicated data-tt-ref tags from #tag-tooltip-map across View Transitions", () => {
    const mapScript = document.createElement("script");
    mapScript.type = "application/json";
    mapScript.id = "tag-tooltip-map";
    mapScript.textContent = JSON.stringify({
      talent: {
        n: "Talent",
        d: "A sphere ability.",
        s: "Ultimate Spheres of Power",
      },
    });
    const badge = document.createElement("a");
    badge.id = "ref-badge";
    badge.className = "tag-wrapper talent-tag";
    badge.dataset.tag = "talent";
    badge.dataset.ttRef = "talent";
    document.body.append(mapScript, badge);

    document.dispatchEvent(new Event("astro:before-swap"));
    document.dispatchEvent(new Event("astro:page-load"));

    mouseOver(badge);
    expect(isOpen()).toBe(true);
    expect(
      byId("global-tag-tooltip").querySelector(".tag-tooltip-name")
        ?.textContent,
    ).toBe("Talent");
    expect(tooltipDesc()).toBe("A sphere ability.");
    expect(
      byId("global-tag-tooltip").querySelector(".tag-tooltip-source")
        ?.textContent,
    ).toBe("Ultimate Spheres of Power");
  });

  it("renders data-tt-desc safely without dangerous elements, attributes, or unsafe URLs", () => {
    const badge = byId("tag-badge");
    badge.dataset.ttDesc =
      'Safe <script>window.__xss=1</script><style>.x{}</style><svg><text>no</text></svg><img src=x onerror="window.__xss=2">' +
      '<a href="https://example.com/guide" onclick="window.__xss=3">Ext</a> ' +
      '<a href="/tags/other/">Rel</a> ' +
      '<a href="//evil.example/x">ProtoRel</a> ' +
      '<a href="javascript:alert(1)">Bad</a>';

    mouseOver(badge);
    const desc = document.querySelector(
      "#global-tag-tooltip .tag-tooltip-desc",
    );
    expect(desc?.querySelector("script, style, svg, img")).toBeNull();
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();

    const links = Array.from(desc?.querySelectorAll("a") ?? []);
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute("href")).toBe("https://example.com/guide");
    expect(links[0].getAttribute("target")).toBe("_blank");
    expect(links[0].getAttribute("rel")).toBe("noopener noreferrer");
    expect(links[0].getAttribute("onclick")).toBeNull();
    expect(links[1].getAttribute("href")).toBe("/tags/other/");
    expect(desc?.textContent).toContain("ProtoRel");
    expect(desc?.textContent).toContain("Bad");
  });

  it("falls back to .is-visible when showPopover() throws", () => {
    cleanup?.();
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    const origMatches = Element.prototype.matches;
    proto.showPopover = vi.fn(() => {
      throw new DOMException("Not allowed", "InvalidStateError");
    });
    proto.hidePopover = vi.fn();
    Element.prototype.matches = function (selector: string) {
      if (selector === ":popover-open") return false;
      return origMatches.call(this, selector);
    };

    try {
      cleanup = initGlobalTooltipRuntime().cleanup;
      const dds = byId("dds-link");
      mouseOver(dds);
      expect(isOpen()).toBe(true);
      pressEscape();
      expect(isOpen()).toBe(false);
    } finally {
      cleanup?.();
      cleanup = null;
      Reflect.deleteProperty(proto, "showPopover");
      Reflect.deleteProperty(proto, "hidePopover");
      Element.prototype.matches = origMatches;
    }
  });

  it("supports keyboard Tab navigation through #global-tag-tooltip links and Escape focus return", () => {
    const badge = byId("tag-badge");
    const afterBadge = document.createElement("button");
    afterBadge.id = "after-badge";
    afterBadge.type = "button";
    afterBadge.textContent = "Next";
    badge.after(afterBadge);
    badge.dataset.ttDesc =
      'See <a href="/tags/a/">A</a> and <a href="https://example.com/b">B</a>.';

    badge.focus();
    focusIn(badge);
    expect(isOpen()).toBe(true);

    // Tab from trigger enters first link.
    badge.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }),
    );
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("#global-tag-tooltip a"),
    );
    expect(links).toHaveLength(2);
    expect(document.activeElement).toBe(links[0]);

    // Pending closeTimer must not close while focus lives inside tooltip.
    vi.advanceTimersByTime(500);
    expect(isOpen()).toBe(true);

    // Shift+Tab from first link returns focus to trigger.
    links[0].dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(badge);

    // Tab back into tooltip, move to last link, then Tab out closes & focuses afterBadge.
    badge.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }),
    );
    links[1].focus();
    links[1].dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(afterBadge);

    // Escape while focused inside tooltip closes, marks dismissed, and returns focus to trigger.
    badge.blur();
    focusOut(badge, document.body);
    badge.focus();
    focusIn(badge);
    expect(isOpen()).toBe(true);
    const newLinks = Array.from(
      document.querySelectorAll<HTMLAnchorElement>("#global-tag-tooltip a"),
    );
    newLinks[0].focus();
    pressEscape();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(badge);
  });

  it("blocks .info-tooltip clicks inside .pref-segmented labels from bubbling", () => {
    const prefInfo = byId("pref-info");
    const outerClick = vi.fn();
    prefInfo.closest(".pref-segmented")?.addEventListener("click", outerClick);
    const evt = new MouseEvent("click", { bubbles: true, cancelable: true });
    prefInfo.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(true);
    expect(outerClick).not.toHaveBeenCalled();
  });
});
