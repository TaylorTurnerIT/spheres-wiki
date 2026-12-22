/**
 * Single-flight async loaders for browse catalog description text and tail rows
 * (with in-memory virtual tail filtering and chunked unfiltered mounting), plus
 * View-Transitions-safe idle/deferred scheduling.
 * Side-effect free on import.
 */

import {
  type ClientEntryPolicy,
  getClientEntryPolicy,
} from "../contracts/entryPolicy";
import {
  type BrowseState,
  hasActiveBrowseFilters,
  isDefaultSort,
} from "./browseFilter";
import type {
  BrowseContext,
  BrowseTailPayload,
  BrowseTailRendererApi,
  TailRow,
} from "./browseTypes";
import { fetchSameOriginText } from "./safeDom";

const UNFILTERED_MOUNT_CHUNK = 300;
const yieldToMain = () => new Promise<void>((r) => setTimeout(r, 0));

let tailRendererPromise: Promise<typeof import("./browseTailRenderer")> | null =
  null;

function loadTailRenderer(): Promise<typeof import("./browseTailRenderer")> {
  tailRendererPromise ??= import("./browseTailRenderer");
  return tailRendererPromise;
}

export function isTailLoaded(ctx: BrowseContext): boolean {
  return (
    !ctx.tailUrl ||
    ctx.tailLoaded ||
    ctx.tailLoader.getState().status === "loaded"
  );
}

function isTailFailed(ctx: BrowseContext): boolean {
  return ctx.tailLoader.getState().status === "failed";
}

export function isTailPending(ctx: BrowseContext): boolean {
  return Boolean(ctx.tailUrl) && !isTailLoaded(ctx) && !isTailFailed(ctx);
}

function isTailLoading(ctx: BrowseContext): boolean {
  return ctx.tailLoader.getState().status === "loading";
}

export function setDescStatus(
  ctx: BrowseContext,
  message: string | null,
): void {
  const el = ctx.els.descStatus;
  if (!el) return;
  el.textContent = message ?? "";
  el.hidden = !message;
}

/** Fetch description text JSON through same-origin guard and validate shape. */
export async function fetchDescTextPayload(
  endpoint: string,
  signal: AbortSignal,
): Promise<Record<string, string>> {
  const raw = await fetchSameOriginText(endpoint, { signal });
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid descriptions payload");
  }
  return parsed as Record<string, string>;
}

/** Load description text once; concurrent callers share one request; failures retry. */
export async function loadDescText(ctx: BrowseContext): Promise<void> {
  if (!ctx.searchTextUrl || ctx.destroyed) {
    setDescStatus(ctx, null);
    return;
  }
  if (ctx.descLoader.getState().status === "loaded") {
    setDescStatus(ctx, null);
    return;
  }
  setDescStatus(ctx, null);
  try {
    const descText = await ctx.descLoader.load();
    if (ctx.destroyed) return;
    ctx.descText = descText;
    setDescStatus(ctx, null);
  } catch {
    if (ctx.destroyed) return;
    setDescStatus(
      ctx,
      "Couldn't load descriptions. Uncheck and re-check to retry.",
    );
  }
}

export interface TailLoadCallbacks {
  getState: () => BrowseState;
  isEntryAllowed: (
    system: string,
    provenance: string,
    policy: ClientEntryPolicy,
    visCache: Map<string, boolean>,
  ) => boolean;
  onApply: (options?: { forceSort?: boolean }) => void;
}

function setTailStatus(
  status: HTMLElement | null,
  state: "loading" | "done" | "error",
  message: string,
): void {
  if (!status) return;
  status.hidden = state === "done";
  status.dataset.state = state;
  status.textContent = message;
}

/** Fetch and validate the browse tail JSON payload via same-origin guard. */
async function fetchBrowseTailPayload(
  tailUrl: string,
  signal: AbortSignal,
): Promise<BrowseTailPayload> {
  const raw = await fetchSameOriginText(tailUrl, { signal });
  const data: unknown = JSON.parse(raw);
  if (
    !data ||
    typeof data !== "object" ||
    !Array.isArray((data as BrowseTailPayload).tail) ||
    typeof (data as BrowseTailPayload).total !== "number"
  ) {
    throw new Error("Invalid browse tail payload");
  }
  return data as BrowseTailPayload;
}

function partitionUnfilteredSlice(
  all: readonly TailRow[],
  start: number,
  end: number,
  policy: ClientEntryPolicy,
  visCache: Map<string, boolean>,
  keptUnmounted: TailRow[],
  isAllowed: TailLoadCallbacks["isEntryAllowed"],
): TailRow[] {
  const toMount: TailRow[] = [];
  for (let i = start; i < end; i++) {
    const row = all[i];
    if (!row) continue;
    const dataSystem = row.syss?.length ? row.syss.join(" ") : row.sys;
    if (isAllowed(dataSystem, row.pr ?? "", policy, visCache)) {
      toMount.push(row);
    } else {
      keptUnmounted.push(row);
    }
  }
  return toMount;
}

async function mountUnfilteredTailInChunks(
  ctx: BrowseContext,
  table: HTMLElement,
  callbacks: TailLoadCallbacks,
  renderer: BrowseTailRendererApi,
): Promise<void> {
  const keptUnmounted: TailRow[] = [];
  const policy = getClientEntryPolicy();
  const visCache = new Map<string, boolean>();
  let offset = 0;
  const all = ctx.unmountedTail;
  while (offset < all.length) {
    if (ctx.destroyed) return;
    if (hasActiveBrowseFilters(callbacks.getState())) break;
    const end = Math.min(offset + UNFILTERED_MOUNT_CHUNK, all.length);
    const toMount = partitionUnfilteredSlice(
      all,
      offset,
      end,
      policy,
      visCache,
      keptUnmounted,
      callbacks.isEntryAllowed,
    );
    offset = end;
    renderer.mountTailRows(ctx, table, toMount);
    if (offset < all.length) await yieldToMain();
  }
  if (ctx.destroyed) return;
  ctx.unmountedTail =
    offset < all.length
      ? [...keptUnmounted, ...all.slice(offset)]
      : keptUnmounted;
}

function copyRecordNullProto<T>(
  raw: Record<string, T> | undefined,
): Record<string, T> {
  const out: Record<string, T> = Object.create(null);
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw)) {
    out[key] = value;
  }
  return out;
}

/** Execute the v2 tail fetch + virtual/chunked hydration inside the single-flight loader. */
export async function runTailLoad(
  ctx: BrowseContext,
  callbacks: TailLoadCallbacks,
): Promise<void> {
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
  setTailStatus(
    status,
    "loading",
    `Loading remaining ${ctx.noun.toLowerCase()}…`,
  );

  const data = await fetchBrowseTailPayload(ctx.tailUrl, ctx.controller.signal);
  const table = ctx.els.table.querySelector("table");
  if (!table || ctx.destroyed) return;

  const tailRenderer = await loadTailRenderer();
  if (ctx.destroyed) return;

  ctx.tailRenderer = tailRenderer;
  const { labels, dicts } = tailRenderer.ingestTailDictionaries(ctx, data);
  ctx.tailLabels = labels;
  ctx.tailTooltips = copyRecordNullProto(data.tooltips);
  ctx.unmountedTail = data.tail.map((raw) =>
    tailRenderer.normalizeTailRow(raw, dicts, ctx.systems),
  );

  if (
    !hasActiveBrowseFilters(callbacks.getState()) &&
    ctx.unmountedTail.length > UNFILTERED_MOUNT_CHUNK
  ) {
    await mountUnfilteredTailInChunks(ctx, table, callbacks, tailRenderer);
    if (ctx.destroyed) return;
  }

  ctx.tailLoaded = true;
  setTailStatus(status, "done", "");
  callbacks.onApply({ forceSort: !isDefaultSort(ctx.sort) });
}

/** Load the tail once; concurrent callers share the in-flight request; failures retry. */
export async function loadBrowseTail(
  ctx: BrowseContext,
  callbacks: TailLoadCallbacks,
): Promise<void> {
  if (!ctx.tailUrl || isTailLoaded(ctx) || ctx.destroyed) return;
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
  try {
    await ctx.tailLoader.load();
  } catch {
    if (ctx.destroyed) return;
    callbacks.onApply();
    setTailStatus(
      status,
      "error",
      "Some entries could not be loaded. Click to retry.",
    );
    status?.addEventListener(
      "click",
      () => {
        if (status.dataset.state === "error" && !ctx.destroyed) {
          ctx.tailLoader.reset();
          callbacks.onApply();
          void loadBrowseTail(ctx, callbacks);
        }
      },
      { once: true, signal: ctx.controller.signal },
    );
  }
}

function observeDeferredTail(
  ctx: BrowseContext,
  callbacks: TailLoadCallbacks,
): void {
  const status = document.querySelector<HTMLElement>(
    "[data-browse-tail-status]",
  );
  if (!status) return;
  status.addEventListener(
    "click",
    () => {
      if (
        status.dataset.state !== "error" &&
        !isTailLoaded(ctx) &&
        !isTailLoading(ctx)
      ) {
        void loadBrowseTail(ctx, callbacks);
      }
    },
    { once: true, signal: ctx.controller.signal },
  );
  if (typeof IntersectionObserver === "undefined") return;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void loadBrowseTail(ctx, callbacks);
    },
    { rootMargin: "400px 0px" },
  );
  observer.observe(status);
  ctx.controller.signal.addEventListener("abort", () => observer.disconnect(), {
    once: true,
  });
}

/** Cancel any pending idle/timer tail trigger for this browse context. */
export function cancelScheduledTail(ctx: BrowseContext): void {
  if (!ctx.cancelIdle) return;
  const cancel = ctx.cancelIdle;
  ctx.cancelIdle = null;
  cancel();
}

/** Schedule tail loading via observer (deferred) or cancellable idle callback. */
export function scheduleTailLoad(
  ctx: BrowseContext,
  callbacks: TailLoadCallbacks,
): void {
  if (!ctx.tailUrl || ctx.destroyed) return;
  if (ctx.tailDefer) {
    observeDeferredTail(ctx, callbacks);
    return;
  }
  cancelScheduledTail(ctx);
  const run = () => {
    ctx.cancelIdle = null;
    if (!ctx.destroyed) void loadBrowseTail(ctx, callbacks);
  };
  if ("requestIdleCallback" in window) {
    const handle = window.requestIdleCallback(run, { timeout: 2000 });
    ctx.cancelIdle = () => {
      if (typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(handle);
      }
    };
  } else {
    const handle = setTimeout(run, 200);
    ctx.cancelIdle = () => clearTimeout(handle);
  }
}
