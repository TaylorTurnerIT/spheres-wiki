import {
  decodeScrapeProofPayload,
  type ScrapeProofConfig,
} from "@/lib/scrapeProof";

let activeController: AbortController | null = null;

function isValidConfig(raw: unknown): raw is ScrapeProofConfig {
  if (!raw || typeof raw !== "object") return false;
  const cfg = raw as Record<string, unknown>;
  return (
    typeof cfg.id === "string" &&
    cfg.id.length > 0 &&
    (cfg.type === "email" || cfg.type === "discord") &&
    typeof cfg.payload === "string" &&
    typeof cfg.reveal === "boolean"
  );
}

function buildContactAnchor(config: ScrapeProofConfig): HTMLAnchorElement {
  const value = decodeScrapeProofPayload(config.id, config.payload);
  const anchor = document.createElement("a");
  if (config.className) anchor.className = config.className;
  if (config.type === "email") {
    anchor.href = `${"ma"}${"il"}to:${value}`;
    anchor.textContent = value;
  } else {
    anchor.href = `${"ht"}tps://${"di"}${"sc"}ord.gg/${value}`;
    anchor.textContent = config.label || "Join Discord";
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  }
  return anchor;
}

function bindScrapeProofElement(
  config: ScrapeProofConfig,
  signal: AbortSignal,
): void {
  const el = document.getElementById(config.id);
  if (!el || el.tagName === "A") return;
  if (!config.reveal) {
    el.replaceWith(buildContactAnchor(config));
    return;
  }
  el.addEventListener(
    "click",
    () => {
      el.replaceWith(buildContactAnchor(config));
    },
    { once: true, signal },
  );
}

/** Initialize all ScrapeProof placeholders on the current document. Returns a cleanup function. */
export function initScrapeProofLinks(): () => void {
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;

  const scripts = document.querySelectorAll<HTMLScriptElement>(
    'script[type="application/json"][data-scrape-proof-for]',
  );
  for (const script of scripts) {
    try {
      const parsed: unknown = JSON.parse(script.textContent ?? "");
      if (isValidConfig(parsed)) {
        bindScrapeProofElement(parsed, controller.signal);
      }
    } catch {
      // Ignore malformed config blocks rather than breaking page load.
    }
  }

  return () => {
    controller.abort();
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
