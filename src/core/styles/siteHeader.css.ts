import { style } from "@vanilla-extract/css";
import { componentsLayer } from "@/core/styles/layers.css";
import { themeVars } from "@/core/styles/themeContract.css";

/**
 * Typed Vanilla Extract styles for `SiteHeader.astro` chrome.
 * Paired with existing semantic hooks (`.site-title`, `.search-bar`,
 * `.header-nav`) for responsive overrides and client runtime bindings.
 */
export const siteTitleClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "flex",
      alignItems: "center",
      gap: "10px",
      flex: "0 0 auto",
      selectors: {
        "&:hover": {
          textDecoration: "none",
        },
      },
    },
  },
});

export const siteLogoSvgClass = style({
  "@layer": {
    [componentsLayer]: {
      width: "36px",
      height: "36px",
      flexShrink: 0,
      transition: "transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)",
      selectors: {
        [`${siteTitleClass}:hover &`]: {
          transform: "scale(1.06)",
        },
      },
    },
  },
});

export const headerNavClass = style({
  "@layer": {
    [componentsLayer]: {
      flex: "0 0 auto",
      display: "flex",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: "20px",
      fontFamily: themeVars.font.body,
      fontWeight: 600,
      fontSize: themeVars.fontSize.base,
    },
  },
});

export const searchBarClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "flex",
      alignItems: "center",
      gap: "10px",
      background: themeVars.color.bg,
      border: `1px solid ${themeVars.color.controlBorder}`,
      borderRadius: themeVars.radius.default,
      padding: "0 16px 0 14px",
      height: "38px",
      width: "100%",
      pointerEvents: "all",
      transition:
        "border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease",
      selectors: {
        "&:focus-within": {
          borderColor: themeVars.color.brand,
          boxShadow: `0 0 0 2px ${themeVars.color.brand}`,
          background: themeVars.color.surface,
        },
      },
    },
  },
});
