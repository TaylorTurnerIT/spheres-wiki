import { style } from "@vanilla-extract/css";
import { componentsLayer } from "@/core/styles/layers.css";
import { themeVars } from "@/core/styles/themeContract.css";

/**
 * Typed Vanilla Extract styles for `BrowseControls.astro` and `BrowseTable.astro`.
 *
 * Semantic class names (`.browse-controls`, `.browse-table`, `.browse-row`,
 * `.browse-cell`) remain on the elements as stable hooks for `browseFilterClient.ts`
 * and equivalence checks.
 */
export const browseControlsClass = style({
  "@layer": {
    [componentsLayer]: {
      marginBottom: themeVars.space[3],
    },
  },
});

export const browseHeadingClass = style({
  "@layer": {
    [componentsLayer]: {
      fontFamily: themeVars.font.display,
      fontWeight: 700,
      fontSize: "2.25rem",
      letterSpacing: "0.02em",
      color: themeVars.color.active,
      textAlign: "center",
      margin: `0 0 ${themeVars.space[3]}`,
    },
  },
});

export const browseSearchbarClass = style({
  "@layer": {
    [componentsLayer]: {
      maxWidth: "720px",
      margin: `0 auto ${themeVars.space[3]}`,
      display: "flex",
      flexDirection: "column",
      gap: themeVars.space[2],
    },
  },
});

export const browseSearchInputWrapClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "flex",
      alignItems: "center",
      gap: "10px",
      background: themeVars.color.surface,
      border: `1px solid ${themeVars.color.controlBorder}`,
      borderRadius: themeVars.radius.default,
      padding: "10px 14px",
      transition: "border-color 0.2s ease, box-shadow 0.2s ease",
      selectors: {
        "&:focus-within": {
          borderColor: themeVars.color.brand,
          boxShadow: `0 0 0 3px color-mix(in srgb, ${themeVars.color.brand} 15%, transparent)`,
          outline: "none",
        },
      },
    },
  },
});

export const browseSearchIconClass = style({
  "@layer": {
    [componentsLayer]: {
      width: "18px",
      height: "18px",
      color: themeVars.color.muted,
      flexShrink: 0,
    },
  },
});

export const browseSearchInputClass = style({
  "@layer": {
    [componentsLayer]: {
      flex: 1,
      background: "none",
      border: "none",
      outline: "none",
      fontFamily: themeVars.font.body,
      fontSize: themeVars.fontSize.md,
      color: themeVars.color.text,
      selectors: {
        "&::placeholder": {
          color: themeVars.color.muted,
        },
      },
    },
  },
});

export const browseFilterLabelClass = style({
  "@layer": {
    [componentsLayer]: {
      fontFamily: themeVars.font.display,
      fontSize: themeVars.fontSize["3xs"],
      fontWeight: 700,
      letterSpacing: "0.06em",
      textTransform: "uppercase",
      color: themeVars.color.muted,
      whiteSpace: "nowrap",
    },
  },
});

export const browseTableWrapClass = style({
  "@layer": {
    [componentsLayer]: {
      width: "100%",
      overflowX: "auto",
      "@media": {
        "(min-width: 769px)": {
          overflowX: "visible",
        },
      },
    },
  },
});

export const browseCountSummaryClass = style({
  "@layer": {
    [componentsLayer]: {
      margin: 0,
      fontSize: themeVars.fontSize.xs,
      color: themeVars.color.muted,
      whiteSpace: "nowrap",
      selectors: {
        "&[hidden]": {
          display: "none",
        },
      },
    },
  },
});
