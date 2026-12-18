// Browser shell boot for Spheres Wiki layouts.
// Registers `spheresClientEntryPolicy` synchronously on load and manages
// DOM preference filtering + import-queue nav across View Transitions.
import { initSpheresClientEntryPolicy } from "@/spheres/clientEntryPolicy";
import { initImportQueueNav } from "@/spheres/lib/importQueueNavClient";
import { applyDomPreferenceFilters } from "@/spheres/lib/preferencesDomClient";

initSpheresClientEntryPolicy();

const runtimeKey = "__spheresWikiShellBootRuntime";
const win = globalThis as typeof globalThis & { [runtimeKey]?: boolean };

if (typeof document !== "undefined" && !win[runtimeKey]) {
  win[runtimeKey] = true;
  let cleanupImportQueueNav = () => {};

  document.addEventListener("astro:before-swap", () => {
    cleanupImportQueueNav();
    cleanupImportQueueNav = () => {};
  });

  document.addEventListener("astro:page-load", () => {
    applyDomPreferenceFilters();
    cleanupImportQueueNav();
    cleanupImportQueueNav = initImportQueueNav();
  });
}
