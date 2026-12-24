// Header theme picker. The static <dialog> is empty; its content renders on
// first open so every other page pays almost no HTML for it. Do not import
// the color-math modules here — they belong to /preferences/ only.

import { wikiThemeConfig } from "virtual:wiki-config/theme";
import { ensureStylesheet, isStylesheetLoaded } from "../lib/loadStylesheet";
import { mountPersistentRuntime } from "../lib/pageLifecycle";
import modalCssUrl from "../styles/components/theme-picker-modal.css?url";
import type { CustomThemeRecord } from "./themeRuntime";
import { themeSwatchHtml } from "./themeSwatch";
import {
  isThemeChoice,
  readThemeState,
  switchThemeCoordinated,
  syncCurrentTheme,
  systemThemeLabel,
  THEME_CHANGE_EVENT,
  themeChoice,
} from "./themeSwitch";

interface ThemeCardModel {
  id: string;
  label: string;
  description: string;
  isDefault?: boolean;
  tokens: CustomThemeRecord["tokens"];
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createCard(model: ThemeCardModel): HTMLButtonElement {
  const card = element("button", "theme-card");
  card.type = "button";
  card.dataset.themeChoice = model.id;
  card.setAttribute("aria-pressed", "false");
  card.innerHTML = themeSwatchHtml(model.tokens);

  const name = element("span", "theme-card-name", model.label);
  if (model.isDefault) {
    name.append(" ", element("span", "theme-card-badge", "Default"));
  }
  const copy = element("span", "theme-card-copy");
  copy.append(name, element("span", "theme-card-desc", model.description));
  card.append(copy);
  return card;
}

function createColumn(
  title: string,
  models: readonly ThemeCardModel[],
): HTMLElement {
  const column = element("section", "theme-column");
  column.dataset.themeColumn = title.toLowerCase();
  column.setAttribute("aria-label", `${title} themes`);
  column.append(
    element("h3", "theme-column-title", title),
    ...models.map(createCard),
  );
  return column;
}

function createHeader(): HTMLElement {
  const header = element("header", "theme-modal-header");
  const title = element("h2", "theme-modal-title", "Color Theme");
  title.id = "theme-modal-title";

  const system = element("button", "theme-system-btn");
  system.type = "button";
  system.dataset.themeChoice = "system";
  system.setAttribute("aria-pressed", "false");
  system.append(
    element("span", "theme-system-title", "Match System"),
    element("span", "theme-system-value"),
  );

  const close = element("button", "theme-modal-close");
  close.type = "button";
  close.dataset.themeClose = "";
  close.setAttribute("aria-label", "Close theme picker");
  const svgNs = "http://www.w3.org/2000/svg";
  const closeIcon = document.createElementNS(svgNs, "svg");
  closeIcon.setAttribute("width", "16");
  closeIcon.setAttribute("height", "16");
  closeIcon.setAttribute("viewBox", "0 0 16 16");
  closeIcon.setAttribute("fill", "none");
  closeIcon.setAttribute("stroke", "currentColor");
  closeIcon.setAttribute("stroke-width", "2");
  closeIcon.setAttribute("stroke-linecap", "round");
  closeIcon.setAttribute("aria-hidden", "true");
  const closePath = document.createElementNS(svgNs, "path");
  closePath.setAttribute("d", "M4 4l8 8M12 4l-8 8");
  closeIcon.append(closePath);
  close.append(closeIcon);

  header.append(title, system, close);
  return header;
}

function createFooter(builderHref: string): HTMLElement {
  const footer = element("footer", "theme-modal-footer");
  const link = element(
    "a",
    "theme-modal-builder-link",
    "Customize in Theme Builder →",
  );
  link.href = builderHref;
  footer.append(link);
  return footer;
}

function renderShell(dialog: HTMLDialogElement): void {
  if (dialog.firstElementChild) return;
  const columns = element("div", "theme-columns");
  columns.append(
    createColumn("Light", wikiThemeConfig.lightThemes),
    createColumn("Dark", wikiThemeConfig.darkThemes),
  );
  const custom = element("div", "theme-custom-slot");
  const body = element("div", "theme-modal-body");
  body.append(custom, columns);
  const panel = element("div", "theme-modal-panel");
  panel.append(
    createHeader(),
    body,
    createFooter(dialog.dataset.builderHref ?? ""),
  );
  dialog.append(panel);
}

/** The saved custom theme can change between opens, so rebuild its card. */
function syncCustomCard(
  dialog: HTMLDialogElement,
  record: CustomThemeRecord | null,
): void {
  const slot = dialog.querySelector(".theme-custom-slot");
  if (!slot) return;
  slot.replaceChildren();
  if (!record) return;
  slot.append(
    createCard({
      id: "custom",
      label: record.name,
      description: `Custom ${record.polarity} theme from the Theme Builder.`,
      tokens: record.tokens,
    }),
  );
}

function syncModal(dialog: HTMLDialogElement): void {
  const { selection, customRecord } = readThemeState();
  syncCustomCard(dialog, customRecord);
  const active = themeChoice(selection);
  for (const choice of dialog.querySelectorAll<HTMLElement>(
    "[data-theme-choice]",
  )) {
    choice.setAttribute(
      "aria-pressed",
      String(choice.dataset.themeChoice === active),
    );
  }
  const systemValue = dialog.querySelector(".theme-system-value");
  if (systemValue) systemValue.textContent = systemThemeLabel();
}

function openModal(dialog: HTMLDialogElement, button: HTMLElement): void {
  if (dialog.open) return;
  renderShell(dialog);
  syncModal(dialog);
  dialog.showModal();
  // quickSearch keys off this attribute to suspend type-to-search.
  dialog.setAttribute("aria-modal", "true");
  button.setAttribute("aria-expanded", "true");
  dialog.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
}

function handleDialogClick(dialog: HTMLDialogElement, event: Event): void {
  const target = event.target as Element;
  // A click on the dialog element itself is a click on the backdrop.
  if (
    target === dialog ||
    target.closest("[data-theme-close], .theme-modal-builder-link")
  ) {
    dialog.close();
    return;
  }
  const choice = target.closest<HTMLElement>("[data-theme-choice]")?.dataset
    .themeChoice;
  if (!choice) return;
  dialog.close();
  switchThemeCoordinated(choice);
}

let cleanupThemeModal = () => {};

/** Bind the header button and dialog of the current document. */
export function initThemeModal(): () => void {
  cleanupThemeModal();
  syncCurrentTheme();
  const button = document.getElementById("theme-cycle-btn");
  const dialog = document.getElementById(
    "theme-modal",
  ) as HTMLDialogElement | null;
  if (!button || !dialog) {
    cleanupThemeModal = () => {};
    return cleanupThemeModal;
  }

  const controller = new AbortController();
  const { signal } = controller;
  button.addEventListener(
    "click",
    () => {
      if (!isStylesheetLoaded(modalCssUrl)) {
        void ensureStylesheet(modalCssUrl).then((loaded) => {
          if (
            loaded &&
            dialog.isConnected &&
            button.isConnected &&
            !dialog.open
          ) {
            openModal(dialog, button);
          }
        });
        return;
      }
      openModal(dialog, button);
    },
    { signal },
  );
  dialog.addEventListener(
    "click",
    (event) => handleDialogClick(dialog, event),
    {
      signal,
    },
  );
  dialog.addEventListener(
    "close",
    () => {
      dialog.removeAttribute("aria-modal");
      button.setAttribute("aria-expanded", "false");
      button.focus({ preventScroll: true });
    },
    { signal },
  );

  cleanupThemeModal = () => {
    if (dialog.open) dialog.close();
    dialog.removeAttribute("aria-modal");
    button.setAttribute("aria-expanded", "false");
    controller.abort();
  };
  return cleanupThemeModal;
}

function handleThemeRequest(event: Event): void {
  const next = (event as CustomEvent<{ theme?: string }>).detail?.theme;
  if (!next || !isThemeChoice(next)) {
    syncCurrentTheme();
    return;
  }
  event.preventDefault();
  switchThemeCoordinated(next);
}

function handleSystemAppearanceChange(): void {
  if (readThemeState().selection.mode === "system") syncCurrentTheme();
  const dialog = document.getElementById(
    "theme-modal",
  ) as HTMLDialogElement | null;
  if (dialog?.open) syncModal(dialog);
}

const THEME_RUNTIME_KEY = "spheres-wiki:theme-runtime";

/** Register persistent theme listeners via pageLifecycle, then bind the current page. */
export function startThemeRuntime(): void {
  ensureStylesheet(modalCssUrl);
  mountPersistentRuntime(THEME_RUNTIME_KEY, (ctx) => {
    ctx.onPageLoad(() => {
      ensureStylesheet(modalCssUrl);
      initThemeModal();
    });
    ctx.onBeforeSwap(() => {
      cleanupThemeModal();
      cleanupThemeModal = () => {};
    });
    document.addEventListener(THEME_CHANGE_EVENT, handleThemeRequest, {
      signal: ctx.signal,
    });
    window
      .matchMedia?.("(prefers-color-scheme: dark)")
      .addEventListener?.("change", handleSystemAppearanceChange, {
        signal: ctx.signal,
      });
    initThemeModal();
    return () => {
      cleanupThemeModal();
      cleanupThemeModal = () => {};
    };
  });
}

/** Lazy entry point for header button clicks: boot runtime and open the dialog. */
export async function openThemeModalNow(): Promise<void> {
  startThemeRuntime();
  const loaded = await ensureStylesheet(modalCssUrl);
  if (!loaded) return;
  const button = document.getElementById("theme-cycle-btn");
  const dialog = document.getElementById(
    "theme-modal",
  ) as HTMLDialogElement | null;
  if (button && dialog?.isConnected && !dialog.open) {
    openModal(dialog, button);
  }
}

/** Lazy entry point for programmatic `spheres:theme-change` events fired before load. */
export function handleLazyThemeRequest(event: Event): void {
  startThemeRuntime();
  handleThemeRequest(event);
}
