import { globalStyle, style } from "@vanilla-extract/css";
import { componentsLayer } from "@/core/styles/layers.css";
import { themeVars } from "@/core/styles/themeContract.css";

/**
 * Typed Vanilla Extract styles for `ThemePresetPicker.astro`.
 * Replaces the component's scoped `<style>` block inside `@layer components`.
 */
export const themePickerClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "flex",
      flexDirection: "column",
      gap: themeVars.space[2],
    },
  },
});

export const presetsDisclosureClass = style({
  "@layer": {
    [componentsLayer]: {
      border: `1px solid ${themeVars.color.border}`,
      borderRadius: themeVars.radius.default,
      background: themeVars.color.surface,
    },
  },
});

export const presetsSummaryClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "flex",
      alignItems: "center",
      gap: themeVars.space[2],
      padding: `${themeVars.space[2]} ${themeVars.space[3]}`,
      minHeight: "40px",
      cursor: "pointer",
      listStyle: "none",
      userSelect: "none",
      transition: "color 0.15s ease, opacity 0.15s ease",
      selectors: {
        "&:active": {
          opacity: 0.78,
        },
      },
      "@media": {
        "(max-width: 768px)": {
          minHeight: "44px",
          flexWrap: "wrap",
        },
      },
    },
  },
});

globalStyle(`${presetsSummaryClass}::-webkit-details-marker`, {
  "@layer": {
    [componentsLayer]: {
      display: "none",
    },
  },
});

export const presetsChevronClass = style({
  "@layer": {
    [componentsLayer]: {
      display: "inline-block",
      fontSize: themeVars.fontSize.sm,
      color: themeVars.color.muted,
      transition: "transform 0.15s ease, color 0.15s ease",
      flexShrink: 0,
      selectors: {
        [`${presetsSummaryClass}:hover &`]: {
          color: themeVars.color.active,
        },
        [`${presetsDisclosureClass}[open] > ${presetsSummaryClass} &`]: {
          transform: "rotate(90deg)",
        },
      },
    },
  },
});

export const presetsTitleClass = style({
  "@layer": {
    [componentsLayer]: {
      fontFamily: themeVars.font.display,
      fontSize: themeVars.fontSize.xs,
      fontWeight: 700,
      letterSpacing: "0.03em",
      color: themeVars.color.text,
      selectors: {
        [`${presetsSummaryClass}:hover &`]: {
          color: themeVars.color.active,
        },
      },
    },
  },
});

export const presetsActiveClass = style({
  "@layer": {
    [componentsLayer]: {
      marginLeft: "auto",
      fontFamily: themeVars.font.display,
      fontSize: themeVars.fontSize["3xs"],
      fontWeight: 700,
      letterSpacing: "0.04em",
      textTransform: "uppercase",
      color: themeVars.color.muted,
      padding: "2px 8px",
      border: `1px solid ${themeVars.color.border}`,
      borderRadius: themeVars.radius.pill,
      background: themeVars.color.bg,
      selectors: {
        "&:empty": {
          display: "none",
        },
      },
    },
  },
});

export const presetsBodyClass = style({
  "@layer": {
    [componentsLayer]: {
      padding: themeVars.space[3],
      borderTop: `1px solid ${themeVars.color.border}`,
      background: themeVars.color.bg,
      borderRadius: `0 0 ${themeVars.radius.default} ${themeVars.radius.default}`,
    },
  },
});
