import { createGlobalThemeContract } from "@vanilla-extract/css";

/**
 * Core semantic color tokens shared by every wiki built on `@spheres-wiki/core`.
 * Mapped 1:1 to exact unhashed `--clr-*` custom property names so plain CSS,
 * Vanilla Extract modules, and `@vanilla-extract/dynamic` live previews share
 * one compile-time checked contract.
 */
const COLOR_VAR_KEBAB: Record<string, string> = {
  controlBorder: "control-border",
  tagRules: "tag-rules",
};

function colorVarName(key: string): string {
  return `clr-${COLOR_VAR_KEBAB[key] ?? key}`;
}

export const coreColorVars = createGlobalThemeContract(
  {
    bg: null,
    surface: null,
    border: null,
    controlBorder: null,
    text: null,
    muted: null,
    brand: null,
    active: null,
    cta: null,
    tagRules: null,
  },
  (_value, path) => colorVarName(path[0]),
);

/**
 * Full core design token contract (colors, typography, spacing, radius,
 * z-index, and elevation shadows) mapped 1:1 to unhashed CSS custom properties.
 */
export const themeVars = createGlobalThemeContract(
  {
    color: {
      bg: null,
      surface: null,
      border: null,
      controlBorder: null,
      text: null,
      muted: null,
      brand: null,
      active: null,
      ns: null,
      cta: null,
      tagRules: null,
    },
    font: {
      display: null,
      body: null,
    },
    fontSize: {
      xl: null,
      lg: null,
      body: null,
      md: null,
      base: null,
      sm: null,
      xs: null,
      "2xs": null,
      "3xs": null,
    },
    space: {
      1: null,
      2: null,
      3: null,
      4: null,
      5: null,
      6: null,
      7: null,
      8: null,
    },
    radius: {
      sm: null,
      md: null,
      default: null,
      lg: null,
      xl: null,
      pill: null,
    },
    z: {
      base: null,
      raised: null,
      sticky: null,
      dropdown: null,
      header: null,
      modal: null,
      floating: null,
      skip: null,
      tooltip: null,
    },
    shadow: {
      raised: null,
      floating: null,
      lifted: null,
    },
  },
  (_value, path) => {
    const [group, key] = path;
    if (group === "color") {
      return colorVarName(key);
    }
    if (group === "font") return `font-${key}`;
    if (group === "fontSize") return `fs-${key}`;
    if (group === "space") return `sp-${key}`;
    if (group === "radius")
      return key === "default" ? "radius" : `radius-${key}`;
    if (group === "z") return `z-${key}`;
    if (group === "shadow") return `shadow-${key}`;
    return path.join("-");
  },
);
