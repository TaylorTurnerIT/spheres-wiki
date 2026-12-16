import {
  decodeScrapeProofPayload,
  type ScrapeProofConfig,
} from "@/core/lib/scrapeProof";

const INTENT_EVENTS = [
  "pointerenter",
  "pointerdown",
  "focus",
  "contextmenu",
  "click",
] as const;

let activeController: AbortController | null = null;

function isValidConfig(raw: unknown): raw is ScrapeProofConfig {
  if (!raw || typeof raw !== "object") return false;
  const cfg = raw as Record<string, unknown>;
  return (
    typeof cfg.id === "string" &&
    cfg.id.length > 0 &&
    (cfg.type === "email" || cfg.type === "discord") &&
    typeof cfg.payload === "string"
  );
}

function hydrateAnchor(
  link: HTMLAnchorElement,
  config: ScrapeProofConfig,
): string {
  const value = decodeScrapeProofPayload(config.id, config.payload);
  if (link.dataset.spHydrated === "true") return value;
  if (config.type === "email") {
    link.href = `${"ma"}${"il"}to:${value}`;
    link.textContent = value;
    link.classList.add("sp-email-hydrated");
  } else {
    link.href = `${"ht"}tps://${"di"}${"sc"}ord.gg/${value}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  link.dataset.spHydrated = "true";
  return value;
}

function bindCopyButton(
  config: ScrapeProofConfig,
  link: HTMLAnchorElement,
  signal: AbortSignal,
  timers: ReturnType<typeof setTimeout>[],
): void {
  if (!config.copyButtonId) return;
  const button = document.getElementById(config.copyButtonId);
  if (!button) return;
  const statusEl = config.statusId
    ? document.getElementById(config.statusId)
    : null;

  button.addEventListener(
    "click",
    () => {
      const value = hydrateAnchor(link, config);
      const announce = (msg: string) => {
        if (!statusEl) return;
        statusEl.textContent = msg;
        timers.push(
          setTimeout(() => {
            if (!signal.aborted && statusEl.textContent === msg) {
              statusEl.textContent = "";
            }
          }, 2500),
        );
      };
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard
          .writeText(value)
          .then(() => announce("Copied email address."))
          .catch(() => announce("Email revealed — copy from link."));
      } else {
        announce("Email revealed — copy from link.");
      }
    },
    { signal },
  );
}

function bindScrapeProofElement(
  config: ScrapeProofConfig,
  signal: AbortSignal,
  timers: ReturnType<typeof setTimeout>[],
): void {
  const el = document.getElementById(config.id);
  if (!(el instanceof HTMLAnchorElement)) return;

  const onIntent = () => {
    hydrateAnchor(el, config);
  };
  for (const eventName of INTENT_EVENTS) {
    el.addEventListener(eventName, onIntent, { once: true, signal });
  }
  const card = el.closest(".contact-card");
  if (card) {
    card.addEventListener("pointerenter", onIntent, { once: true, signal });
  }
  bindCopyButton(config, el, signal, timers);
}

/**
 * Initialize all intent-hydrated ScrapeProof links on the current document.
 * Links stay free of raw addresses/invite codes in static HTML and passive DOM
 * dumps, hydrating synchronously on the first hover, focus, pointer, or click
 * intent so users open or copy in a single interaction.
 */
export function initScrapeProofLinks(): () => void {
  activeController?.abort();
  const controller = new AbortController();
  const timers: ReturnType<typeof setTimeout>[] = [];
  activeController = controller;

  const scripts = document.querySelectorAll<HTMLScriptElement>(
    'script[type="application/json"][data-scrape-proof-for]',
  );
  for (const script of scripts) {
    try {
      const parsed: unknown = JSON.parse(script.textContent ?? "");
      if (isValidConfig(parsed)) {
        bindScrapeProofElement(parsed, controller.signal, timers);
      }
    } catch {
      // Ignore malformed config blocks rather than breaking page load.
    }
  }

  return () => {
    controller.abort();
    for (const timer of timers) clearTimeout(timer);
    if (activeController === controller) activeController = null;
  };
}

if (typeof document !== "undefined") {
  document.addEventListener("astro:before-swap", () => {
    activeController?.abort();
    activeController = null;
  });
  document.addEventListener("astro:page-load", () => {
    initScrapeProofLinks();
  });
}
