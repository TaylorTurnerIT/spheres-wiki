/**
 * Shared View-Transitions lifecycle primitive for client controllers.
 *
 * Uses a single Symbol-keyed registry on `globalThis` so deduplication
 * survives Vite chunk splits, HMR, and `vi.resetModules()` without string
 * `window.__*` globals.
 */

const REGISTRY_KEY = Symbol.for("spheres-wiki:page-lifecycle");

export const ARTICLE_TOC_REINIT_EVENT = "article-toc:reinit";
export const TAB_ACTIVATED_EVENT = "tab:activated";

export interface TabActivatedDetail {
  readonly containerId: string;
  readonly slug: string;
  readonly panel: HTMLElement;
  readonly hydrated: boolean;
}

export interface PageMountContext {
  readonly signal: AbortSignal;
  readonly isInitialLoad: boolean;
  onCleanup(fn: () => void): void;
  /** Track mounted DOM targets so `immediate: true` skips duplicate `astro:page-load` only while they stay connected. */
  track(...targets: readonly Element[]): void;
}

export interface PersistentRuntimeContext {
  readonly signal: AbortSignal;
  onPageLoad(fn: () => void): void;
  onBeforeSwap(fn: () => void): void;
  onAfterSwap(fn: () => void): void;
}

export interface LifecycleHandle {
  dispose(): void;
  remount(): void;
}

export interface PageMountOptions {
  /** Run immediately when `document.readyState !== "loading"` instead of waiting for `astro:page-load`. Default: `false`. */
  readonly immediate?: boolean;
}

type LifecycleRegistry = Map<string, LifecycleHandle>;

function getRegistry(): LifecycleRegistry {
  const host = globalThis as typeof globalThis & {
    [REGISTRY_KEY]?: LifecycleRegistry;
  };
  let registry = host[REGISTRY_KEY];
  if (!registry) {
    registry = new Map();
    host[REGISTRY_KEY] = registry;
  }
  return registry;
}

function runCleanups(cleanups: Array<() => void>): void {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    fn?.();
  }
}

function hasConnectedTargets(targets: readonly Element[]): boolean {
  return targets.length > 0 && targets.every((el) => el.isConnected);
}

/** Dispatch the typed article-TOC reinitialization event on `document`. */
export function dispatchArticleTocReinit(): void {
  if (typeof document === "undefined") return;
  document.dispatchEvent(new CustomEvent(ARTICLE_TOC_REINIT_EVENT));
}

/** Dispatch the typed tab-activation event on `document`. */
export function dispatchTabActivated(detail: TabActivatedDetail): void {
  if (typeof document === "undefined") return;
  document.dispatchEvent(
    new CustomEvent<TabActivatedDetail>(TAB_ACTIVATED_EVENT, { detail }),
  );
}

/**
 * Mount a per-page controller across Astro View Transitions with automatic
 * `AbortController` teardown on `astro:before-swap` and idempotent re-mount on
 * `astro:page-load`.
 */
export function mountOncePerPage(
  key: string,
  mount: (ctx: PageMountContext) => () => void,
  options?: PageMountOptions,
): LifecycleHandle;
export function mountOncePerPage(
  key: string,
  mount: (ctx: PageMountContext) => void,
  options?: PageMountOptions,
): LifecycleHandle;
export function mountOncePerPage(
  key: string,
  mount: (ctx: PageMountContext) => unknown,
  options: PageMountOptions = {},
): LifecycleHandle {
  const registry = getRegistry();
  registry.get(key)?.dispose();

  const globalController = new AbortController();
  let mountController: AbortController | null = null;
  let cleanups: Array<() => void> = [];
  let trackedTargets: Element[] = [];
  let hasMountedOnce = false;
  let mountedViaImmediate = false;
  let disposed = false;

  const unmount = () => {
    mountController?.abort();
    mountController = null;
    runCleanups(cleanups);
    cleanups = [];
    trackedTargets = [];
  };

  const runMount = (fromImmediate: boolean) => {
    if (disposed) return;
    unmount();
    const controller = new AbortController();
    mountController = controller;
    const isInitialLoad = !hasMountedOnce;
    hasMountedOnce = true;
    mountedViaImmediate = fromImmediate;

    const ctx: PageMountContext = {
      signal: controller.signal,
      isInitialLoad,
      onCleanup(fn) {
        if (controller.signal.aborted) {
          fn();
          return;
        }
        cleanups.push(fn);
      },
      track(...targets) {
        trackedTargets.push(...targets);
      },
    };

    const ret = mount(ctx);
    if (typeof ret === "function") {
      ctx.onCleanup(ret as () => void);
    }
  };

  const handlePageLoad = () => {
    if (mountedViaImmediate) {
      mountedViaImmediate = false;
      if (hasConnectedTargets(trackedTargets)) return;
    }
    runMount(false);
  };

  const handleBeforeSwap = () => {
    mountedViaImmediate = false;
    unmount();
  };

  if (typeof document !== "undefined") {
    document.addEventListener("astro:page-load", handlePageLoad, {
      signal: globalController.signal,
    });
    document.addEventListener("astro:before-swap", handleBeforeSwap, {
      signal: globalController.signal,
    });
    if (options.immediate) {
      if (document.readyState !== "loading") {
        runMount(true);
      } else {
        document.addEventListener(
          "DOMContentLoaded",
          () => {
            if (!hasMountedOnce) runMount(true);
          },
          { once: true, signal: globalController.signal },
        );
      }
    }
  }

  const handle: LifecycleHandle = {
    dispose() {
      if (disposed) return;
      disposed = true;
      mountedViaImmediate = false;
      unmount();
      globalController.abort();
      if (registry.get(key) === handle) {
        registry.delete(key);
      }
    },
    remount() {
      runMount(false);
    },
  };

  registry.set(key, handle);
  return handle;
}

/**
 * Register a persistent app-level runtime once per key, replacing any prior
 * instance. Exposes a scoped `AbortSignal` and typed View Transition hooks.
 */
export function mountPersistentRuntime(
  key: string,
  init: (ctx: PersistentRuntimeContext) => () => void,
): LifecycleHandle;
export function mountPersistentRuntime(
  key: string,
  init: (ctx: PersistentRuntimeContext) => void,
): LifecycleHandle;
export function mountPersistentRuntime(
  key: string,
  init: (ctx: PersistentRuntimeContext) => unknown,
): LifecycleHandle {
  const registry = getRegistry();
  registry.get(key)?.dispose();

  const controller = new AbortController();
  const { signal } = controller;
  const cleanups: Array<() => void> = [];
  let disposed = false;

  const listenDoc = (eventName: string, fn: () => void) => {
    if (typeof document === "undefined") return;
    document.addEventListener(eventName, fn, { signal });
  };

  const ctx: PersistentRuntimeContext = {
    signal,
    onPageLoad: (fn) => listenDoc("astro:page-load", fn),
    onBeforeSwap: (fn) => listenDoc("astro:before-swap", fn),
    onAfterSwap: (fn) => listenDoc("astro:after-swap", fn),
  };

  const ret = init(ctx);
  if (typeof ret === "function") cleanups.push(ret as () => void);

  const handle: LifecycleHandle = {
    dispose() {
      if (disposed) return;
      disposed = true;
      runCleanups(cleanups);
      controller.abort();
      if (registry.get(key) === handle) {
        registry.delete(key);
      }
    },
    remount() {
      if (disposed) return;
      mountPersistentRuntime(key, init);
    },
  };

  registry.set(key, handle);
  return handle;
}
