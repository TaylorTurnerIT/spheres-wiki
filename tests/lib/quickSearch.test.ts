// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachGlobalSearchShortcut,
  attachHomeTypeToSearch,
} from "../../src/lib/quickSearch";

function mountHomeSearchDom(): {
  heroInput: HTMLInputElement;
  headerInput: HTMLInputElement;
  headerAnchor: HTMLElement;
} {
  document.body.innerHTML = `
    <header>
      <div class="header-search-anchor header-search--fade">
        <input id="page-search" type="search" />
      </div>
    </header>
    <main>
      <input id="hero-search-input" type="search" />
    </main>
  `;

  return {
    heroInput: document.getElementById("hero-search-input") as HTMLInputElement,
    headerInput: document.getElementById("page-search") as HTMLInputElement,
    headerAnchor: document.querySelector(
      ".header-search-anchor",
    ) as HTMLElement,
  };
}

describe("quickSearch home type-to-search and global / shortcut", () => {
  let controller: AbortController;

  beforeEach(() => {
    controller = new AbortController();
  });

  afterEach(() => {
    controller.abort();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("does not focus the hero input on attachment and focuses + inserts typed printable letters", () => {
    const { heroInput } = mountHomeSearchDom();
    attachHomeTypeToSearch(controller.signal);

    expect(document.activeElement).not.toBe(heroInput);
    expect(heroInput.hasAttribute("autofocus")).toBe(false);

    const inputSpy = vi.fn();
    heroInput.addEventListener("input", inputSpy);

    const event = new KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroInput);
    expect(heroInput.value).toBe("a");
    expect(inputSpy).toHaveBeenCalledTimes(1);
  });

  it("routes home typing to #page-search when header search is scrolled in", () => {
    const { heroInput, headerInput, headerAnchor } = mountHomeSearchDom();
    headerAnchor.classList.add("is-scrolled-in");
    attachHomeTypeToSearch(controller.signal);

    const headerInputSpy = vi.fn();
    headerInput.addEventListener("input", headerInputSpy);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "m",
        bubbles: true,
        cancelable: true,
      }),
    );

    expect(document.activeElement).toBe(headerInput);
    expect(headerInput.value).toBe("m");
    expect(heroInput.value).toBe("");
    expect(headerInputSpy).toHaveBeenCalledTimes(1);
  });

  it("ignores non-printable, modifier, composing, defaultPrevented, editable, and modal keydowns", () => {
    const { heroInput } = mountHomeSearchDom();
    attachHomeTypeToSearch(controller.signal);

    const ignoredEvents = [
      new KeyboardEvent("keydown", { key: "Tab", cancelable: true }),
      new KeyboardEvent("keydown", { key: "Enter", cancelable: true }),
      new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
      new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }),
      new KeyboardEvent("keydown", { key: "Backspace", cancelable: true }),
      new KeyboardEvent("keydown", { key: " ", cancelable: true }),
      new KeyboardEvent("keydown", { key: "/", cancelable: true }),
      new KeyboardEvent("keydown", {
        key: "a",
        ctrlKey: true,
        cancelable: true,
      }),
      new KeyboardEvent("keydown", {
        key: "a",
        metaKey: true,
        cancelable: true,
      }),
      new KeyboardEvent("keydown", {
        key: "a",
        altKey: true,
        cancelable: true,
      }),
      new KeyboardEvent("keydown", {
        key: "a",
        isComposing: true,
        cancelable: true,
      }),
    ];

    for (const ev of ignoredEvents) {
      window.dispatchEvent(ev);
      expect(document.activeElement).not.toBe(heroInput);
      expect(heroInput.value).toBe("");
    }

    const prevented = new KeyboardEvent("keydown", {
      key: "a",
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(document.activeElement).not.toBe(heroInput);
    expect(heroInput.value).toBe("");

    // Editable targets: input, textarea, select, contenteditable
    const extraInput = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const contentEditable = document.createElement("div");
    contentEditable.setAttribute("contenteditable", "true");
    document.body.append(extraInput, textarea, select, contentEditable);

    for (const el of [extraInput, textarea, select, contentEditable]) {
      el.focus();
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "x",
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(heroInput.value).toBe("");
    }

    // Blur back to body and mount an open modal
    extraInput.blur();
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "z",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).not.toBe(heroInput);
    expect(heroInput.value).toBe("");
  });

  it("ignores subsequent printable keydowns once #hero-search-input is focused", () => {
    const { heroInput } = mountHomeSearchDom();
    attachHomeTypeToSearch(controller.signal);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "f",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(heroInput);
    expect(heroInput.value).toBe("f");

    const secondEvent = new KeyboardEvent("keydown", {
      key: "i",
      bubbles: true,
      cancelable: true,
    });
    heroInput.dispatchEvent(secondEvent);

    expect(secondEvent.defaultPrevented).toBe(false);
    expect(heroInput.value).toBe("f");
  });

  it("handles attachGlobalSearchShortcut on / and ignores defaultPrevented or focused editable controls", () => {
    const { heroInput } = mountHomeSearchDom();
    attachGlobalSearchShortcut(controller.signal);

    const select = document.createElement("select");
    const otherInput = document.createElement("input");
    document.body.append(select, otherInput);

    // Ignored when select is focused
    select.focus();
    select.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "/",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(select);

    // Ignored when input is focused
    otherInput.focus();
    otherInput.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "/",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(otherInput);

    // Ignored when defaultPrevented
    otherInput.blur();
    const prevented = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    window.dispatchEvent(prevented);
    expect(document.activeElement).not.toBe(heroInput);

    // Focuses active search input on /
    const slashEvent = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(slashEvent);
    expect(slashEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroInput);
  });
});
