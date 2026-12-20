// Tiny lazy-loading bootstrap for `/power/casting-traditions/`.
// Keeps `traditionBuilderClient`, `rules`, `export`, `shareLink`, and
// `spheresBuilderFilter` out of the initial JS payload for non-Builder tabs.

import type {
  activateTraditionBuilder as activateTraditionBuilderFn,
  BuilderStoreFilter,
} from "@spheres-wiki/spheres/castingTraditions/traditionBuilderClient";

type InitialLocation = { search: string; hash: string };
type PendingAddAction = { id: string; kind: string };

type LoadedBuilderModules = {
  spheresBuilderStoreFilter: BuilderStoreFilter;
  activateTraditionBuilder: typeof activateTraditionBuilderFn;
};

type ActivateOpts = {
  initialLocation?: InitialLocation;
  pendingAddAction?: PendingAddAction;
};

let installed = false;
let cleanupBootstrap = () => {};
let modulePromise: Promise<LoadedBuilderModules> | null = null;

function hasShareOrLegacyIntent(loc: InitialLocation): boolean {
  const hash = loc.hash.slice(1);
  if (
    hash.startsWith("share=") ||
    hash.startsWith("builder&share=") ||
    hash.startsWith("v1.") ||
    hash.startsWith("v1u.")
  ) {
    return true;
  }
  const params = new URLSearchParams(loc.search);
  return ["share", "t", "d", "sd", "b", "cam"].some((key) =>
    Boolean(params.get(key)),
  );
}

function openBuilderTabIfNeeded(builderTab: HTMLButtonElement | null): void {
  if (builderTab && builderTab.getAttribute("aria-selected") !== "true") {
    builderTab.click();
  }
}

function loadBuilderModules(): Promise<LoadedBuilderModules> {
  if (!modulePromise) {
    modulePromise = Promise.all([
      import("./spheresBuilderFilter"),
      import("@spheres-wiki/spheres/castingTraditions/traditionBuilderClient"),
    ])
      .then(([filterMod, clientMod]) => ({
        spheresBuilderStoreFilter: filterMod.spheresBuilderStoreFilter,
        activateTraditionBuilder: clientMod.activateTraditionBuilder,
      }))
      .catch((error) => {
        modulePromise = null;
        throw error;
      });
  }
  return modulePromise;
}

function showChunkLoadError(
  builder: HTMLElement | null,
  signal: AbortSignal,
  onRetry: () => void,
): void {
  if (!builder || signal.aborted) return;
  builder.querySelector(".builder-load-error")?.remove();
  const banner = document.createElement("div");
  banner.className = "builder-load-error";
  banner.setAttribute("role", "alert");
  const msg = document.createElement("span");
  msg.textContent = "Unable to load Casting Tradition Builder.";
  const retryBtn = document.createElement("button");
  retryBtn.type = "button";
  retryBtn.className = "btn";
  retryBtn.textContent = "Retry";
  retryBtn.addEventListener(
    "click",
    () => {
      banner.remove();
      onRetry();
    },
    { once: true, signal },
  );
  banner.append(msg, retryBtn);
  builder.insertBefore(banner, builder.querySelector(".builder-layout"));
}

function bindLazyActionListeners(
  builderTab: HTMLButtonElement | null,
  activate: (opts?: ActivateOpts) => void,
  signal: AbortSignal,
): void {
  builderTab?.addEventListener("click", () => activate(), { signal });
  document.addEventListener(
    "tab-content:loaded",
    (event) => {
      const slug = (event as CustomEvent<{ slug?: string }>).detail?.slug;
      if (slug === "builder") activate();
    },
    { signal },
  );
  document.addEventListener(
    "click",
    (event) => {
      const btn = (event.target as Element | null)?.closest?.(
        "[data-action-add]",
      ) as HTMLElement | null;
      if (!btn) return;
      event.preventDefault();
      const id = btn.dataset.actionAdd;
      const kind = btn.dataset.actionKind;
      if (!id || !kind) return;
      activate({ pendingAddAction: { id, kind } });
    },
    { signal },
  );
  window.addEventListener(
    "hashchange",
    () => {
      const loc = {
        search: window.location.search,
        hash: window.location.hash,
      };
      if (hasShareOrLegacyIntent(loc)) {
        openBuilderTabIfNeeded(builderTab);
        activate({ initialLocation: loc });
      } else if (loc.hash.slice(1) === "builder") {
        activate();
      }
    },
    { signal },
  );
}

function triggerInitialActivation(
  builderTab: HTMLButtonElement | null,
  builderPanel: HTMLElement | null,
  activate: (opts?: ActivateOpts) => void,
): void {
  const initialLocation: InitialLocation = {
    search: window.location.search,
    hash: window.location.hash,
  };
  if (hasShareOrLegacyIntent(initialLocation)) {
    openBuilderTabIfNeeded(builderTab);
    activate({ initialLocation });
  } else if (
    initialLocation.hash.slice(1) === "builder" ||
    !builderPanel?.hidden
  ) {
    activate({ initialLocation });
  }
}

function mountLazyBuilderBootstrap(): void {
  cleanupBootstrap();
  const builder = document.querySelector<HTMLElement>(".tradition-builder");
  if (!builder) return;

  const controller = new AbortController();
  const { signal } = controller;
  cleanupBootstrap = () => controller.abort();

  const activate = (opts: ActivateOpts = {}) => {
    void loadBuilderModules()
      .then(({ spheresBuilderStoreFilter, activateTraditionBuilder }) => {
        if (signal.aborted) return;
        return activateTraditionBuilder({
          storeFilter: spheresBuilderStoreFilter,
          ...opts,
        });
      })
      .catch(() => {
        showChunkLoadError(builder, signal, () => activate(opts));
      });
  };

  const builderTab = document.querySelector<HTMLButtonElement>(
    '.tab[data-tab="builder"]',
  );
  const builderPanel = builder.closest<HTMLElement>(".tab-panel");
  bindLazyActionListeners(builderTab, activate, signal);
  triggerInitialActivation(builderTab, builderPanel, activate);
}

export function installLazyBuilderBootstrap(): void {
  if (installed) return;
  installed = true;
  document.addEventListener("astro:before-swap", () => {
    cleanupBootstrap();
    cleanupBootstrap = () => {};
  });
  document.addEventListener("astro:page-load", mountLazyBuilderBootstrap);
}
