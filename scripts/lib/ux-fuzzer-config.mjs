/**
 * Site-specific UX fuzzer routes, selectors, and interactive check definitions.
 * Shared by `wiki.verify.config.mjs` (for `spheres-verify.mjs`) and the
 * Node-executed `scripts/fuzz-ux.mjs` runner so both consume one source of truth.
 */

export const SPHERES_UX_FUZZ_CONFIG = {
  routes: [
    "/",
    "/power/",
    "/power/alteration/",
    "/power/casting-traditions/",
    "/feats/",
    "/tags/",
    "/power/classes/shifter/",
    "/search/",
    "/store/",
    "/preferences/",
    "/pages/",
  ],
  systemBannerRoutes: ["/power/", "/might/", "/guile/", "/champions/"],
  toolbarRowSelectors: [
    ".builder-save-row",
    ".builder-catalog-row",
    ".builder-export-tabs",
    ".tb-buttons",
    ".sphere-wb-row",
    ".sphere-wb-selects",
    ".browse-filters",
    ".search-page-filters",
    ".iq-toolbar",
    ".iq-summary-actions",
    ".iq-preview-actions",
    ".sp-action-row",
    ".pref-actions",
    ".browse-empty-actions",
    ".sphere-empty-actions",
    ".pages-other-links",
  ],
  builderRoute: "/power/casting-traditions/",
  builderTabSelector: "#tab-container-tab-builder",
  builderReadySelector: "#tb-name",
  darkTheme: {
    name: "dark-night",
    polarity: "dark",
  },
  mobileReadyChecks: {
    "/feats/": ".feats-tail-status",
  },
  bannerSelectors: {
    breadcrumb: ".system-collage-copy .breadcrumb, .breadcrumb",
    heading: ".system-collage-copy h1, main h1, h1",
    container: ".system-collage-banner",
    referenceRoute: "/power/",
  },
  iconCenteringChecks: [
    {
      route: "/power/",
      selector: "#theme-cycle-btn",
    },
    {
      route: "/power/",
      clickBefore: "#theme-cycle-btn",
      waitForSelector: ".theme-modal-close",
      selector: ".theme-modal-close",
      clickAfter: ".theme-modal-close",
    },
    {
      route: "/power/",
      scrollY: 600,
      waitForSelector: "#scroll-to-top",
      selector: "#scroll-to-top",
    },
    {
      route: "/power/casting-traditions/",
      clickBefore: "#tab-container-tab-builder",
      waitForSelector: "#tb-delete-saved",
      scrollIntoView: "#tb-delete-saved",
      reportRoute: "/power/casting-traditions/#builder",
      selector: "#tb-delete-saved",
    },
  ],
};
