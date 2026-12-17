import { style } from "@vanilla-extract/css";
import { componentsLayer } from "@/core/styles/layers.css";
import { themeVars } from "@/core/styles/themeContract.css";

/**
 * Typed Vanilla Extract styles for `NetworkSwitcher.astro` (Gate C5).
 * Only rendered on sites that configure `wikiSiteConfig.networkSites` (>= 2).
 */
export const networkSwitcherClass = style({
  "@layer": {
    [componentsLayer]: {
      position: "relative",
      flex: "0 0 auto",
    },
  },
});

export const networkSwitcherSummaryClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
      padding: "4px 8px",
      border: `1px solid ${themeVars.color.border}`,
      borderRadius: themeVars.radius.default,
      background: themeVars.color.surface,
      color: themeVars.color.text,
      fontFamily: themeVars.font.body,
      fontSize: themeVars.fontSize.xs,
      fontWeight: 600,
      cursor: "pointer",
      listStyle: "none",
      whiteSpace: "nowrap",
      selectors: {
        "&::-webkit-details-marker": {
          display: "none",
        },
        "&:hover": {
          borderColor: themeVars.color.brand,
          color: themeVars.color.brand,
        },
      },
    },
  },
});

export const networkSwitcherMenuClass = style({
  "@layer": {
    [componentsLayer]: {
      position: "absolute",
      top: "calc(100% + 6px)",
      left: 0,
      minWidth: "200px",
      padding: themeVars.space[2],
      border: `1px solid ${themeVars.color.border}`,
      borderRadius: themeVars.radius.default,
      background: themeVars.color.surface,
      boxShadow: themeVars.shadow.floating,
      zIndex: themeVars.z.dropdown,
      display: "flex",
      flexDirection: "column",
      gap: "2px",
    },
  },
});

export const networkSwitcherItemClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      padding: "6px 8px",
      borderRadius: themeVars.radius.sm,
      color: themeVars.color.text,
      fontSize: themeVars.fontSize.sm,
      textDecoration: "none",
      selectors: {
        "&:hover": {
          background: themeVars.color.bg,
          color: themeVars.color.brand,
          textDecoration: "none",
        },
        '&[aria-current="page"]': {
          fontWeight: 700,
          color: themeVars.color.brand,
        },
      },
    },
  },
});
