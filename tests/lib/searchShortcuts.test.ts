// @vitest-environment happy-dom

import { attachHomeTypeToSearch } from "@spheres-wiki/core/lib/quickSearch";
import { bindGlobalSearchShortcut } from "@spheres-wiki/core/lib/searchShortcuts";
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("searchShortcuts", () => {
  it("routes / and Cmd/Ctrl+K shortcuts while respecting modals, editable fields, and AbortSignal", () => {
    const input = document.createElement("input");
    const other = document.createElement("input");
    document.body.append(input, other);

    const onFocus = vi.fn();
    const controller = new AbortController();
    bindGlobalSearchShortcut({
      signal: controller.signal,
      getTargetInput: () => input,
      onFocus,
    });

    // Slash focuses and selects when not in an editable field.
    const slashEvent = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(slashEvent);
    expect(slashEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(onFocus).toHaveBeenCalledWith(input, "slash");

    // Slash blocked inside editable input.
    other.focus();
    const blockedSlash = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    other.dispatchEvent(blockedSlash);
    expect(blockedSlash.defaultPrevented).toBe(false);
    expect(onFocus).toHaveBeenCalledTimes(1);

    // Ctrl+K works even when focus is in an input.
    const paletteEvent = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(paletteEvent);
    expect(paletteEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(onFocus).toHaveBeenLastCalledWith(input, "palette");

    // Blocked when aria-modal="true" is present.
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    const modalSlash = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(modalSlash);
    expect(modalSlash.defaultPrevented).toBe(false);
    modal.remove();

    // Teardown via AbortSignal removes listener cleanly.
    controller.abort();
    const afterAbort = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(afterAbort);
    expect(afterAbort.defaultPrevented).toBe(false);
  });

  it("supports stopPropagation on document targets and attachHomeTypeToSearch", () => {
    const input = document.createElement("input");
    input.id = "hero-search-input";
    Object.defineProperty(input, "offsetParent", {
      value: document.body,
      configurable: true,
    });
    document.body.appendChild(input);
    const controller = new AbortController();

    bindGlobalSearchShortcut({
      signal: controller.signal,
      target: document,
      allowPalette: false,
      stopPropagation: true,
      getTargetInput: () => input,
    });
    const windowListener = vi.fn();
    window.addEventListener("keydown", windowListener, {
      signal: controller.signal,
    });

    document.body.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "/",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(document.activeElement).toBe(input);
    expect(windowListener).not.toHaveBeenCalled();

    attachHomeTypeToSearch(controller.signal);
    const inputSpy = vi.fn();
    input.addEventListener("input", inputSpy);
    input.blur();
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "f",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(input.value).toBe("f");
    expect(inputSpy).toHaveBeenCalledTimes(1);

    controller.abort();
  });
});
