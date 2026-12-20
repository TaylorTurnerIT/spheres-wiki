import {
  CONTENT_SCALE_STEPS,
  DEFAULT_CARD_VIEW,
  DEFAULT_CONTENT_SCALE,
  DEFAULT_SHOW_RECENT_HISTORY,
  formatExpiredSharedUiCookie,
  formatSharedUiCookie,
  normalizeCardView,
  normalizeContentScale,
  normalizeShowRecentHistory,
  readSharedUiCookie,
  readStoredCardView,
  readStoredContentScale,
  readStoredShowRecentHistory,
  readStoredTheme,
  resolveSharedCookieDomain,
  SHARED_UI_COOKIE_NAME,
  UI_PREF_KEYS,
} from "@spheres-wiki/core/lib/preferencesUi";
import { describe, expect, it } from "vitest";

describe("core preferencesUi", () => {
  it("normalizes content scale values to allowed steps", () => {
    expect(CONTENT_SCALE_STEPS).toContain(DEFAULT_CONTENT_SCALE);
    expect(normalizeContentScale("110")).toBe(110);
    expect(normalizeContentScale(85)).toBe(85);
    expect(normalizeContentScale("103")).toBe(DEFAULT_CONTENT_SCALE);
    expect(normalizeContentScale("bad")).toBe(DEFAULT_CONTENT_SCALE);
    expect(normalizeContentScale(null)).toBe(DEFAULT_CONTENT_SCALE);
  });

  it("normalizes collapsible card view", () => {
    expect(DEFAULT_CARD_VIEW).toBe("full");
    expect(normalizeCardView("compact")).toBe("compact");
    expect(normalizeCardView("full")).toBe("full");
    expect(normalizeCardView("other")).toBe("full");
    expect(normalizeCardView(undefined)).toBe("full");
  });

  it("formats and parses the shared first-party UI cookie", () => {
    const domain = resolveSharedCookieDomain(
      "kineticist.spheres.wiki",
      "spheres.wiki",
    );
    expect(domain).toBe(".spheres.wiki");
    expect(resolveSharedCookieDomain("spheres.wiki", "spheres.wiki")).toBe(
      ".spheres.wiki",
    );
    expect(resolveSharedCookieDomain("localhost", "spheres.wiki")).toBeNull();
    expect(resolveSharedCookieDomain("spheres.wiki")).toBeNull();

    const header = formatSharedUiCookie(
      {
        scale: 115,
        cardView: "compact",
        theme: "parchment",
        showRecentHistory: false,
      },
      domain,
    );
    expect(header).toContain(`${SHARED_UI_COOKIE_NAME}=`);
    expect(header).toContain("Domain=.spheres.wiki");
    expect(header).toContain("SameSite=Lax");
    expect(header).toContain("Secure");

    const cookiePair = header.split(";")[0];
    expect(readSharedUiCookie(`foo=bar; ${cookiePair}`)).toEqual({
      scale: 115,
      cardView: "compact",
      theme: "parchment",
      showRecentHistory: false,
    });
    expect(readSharedUiCookie(`${SHARED_UI_COOKIE_NAME}=not-json`)).toEqual({});
  });

  it("reads stored card view from localStorage first and falls back to cookie", () => {
    const store = {
      getItem: (key: string) =>
        key === UI_PREF_KEYS.cardView ? "compact" : null,
    };
    expect(readStoredCardView(store, "")).toBe("compact");

    const emptyStore = { getItem: () => null };
    const cookie = formatSharedUiCookie({ cardView: "compact" }, null).split(
      ";",
    )[0];
    expect(readStoredCardView(emptyStore, cookie)).toBe("compact");
    expect(readStoredCardView(emptyStore, "")).toBe("full");
  });

  it("reads stored content scale from localStorage first and falls back to cookie", () => {
    const store = {
      getItem: (key: string) =>
        key === UI_PREF_KEYS.contentScale ? "115" : null,
    };
    expect(readStoredContentScale(store, "")).toBe(115);

    const emptyStore = { getItem: () => null };
    const cookie = formatSharedUiCookie({ scale: 120 }, null).split(";")[0];
    expect(readStoredContentScale(emptyStore, cookie)).toBe(120);
    expect(readStoredContentScale(emptyStore, "")).toBe(100);
  });

  it("formats an expiring sw_ui cookie with Max-Age=0 and empty value", () => {
    expect(formatExpiredSharedUiCookie(".spheres.wiki")).toBe(
      `${SHARED_UI_COOKIE_NAME}=; Path=/; Domain=.spheres.wiki; Max-Age=0; SameSite=Lax; Secure`,
    );
    expect(formatExpiredSharedUiCookie(null)).toBe(
      `${SHARED_UI_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`,
    );
  });

  it("reads stored theme from localStorage first and treats whitespace as unset", () => {
    const cookie = formatSharedUiCookie({ theme: "dark-aon" }, null).split(
      ";",
    )[0];
    expect(
      readStoredTheme(
        "spheres-wiki-theme",
        { getItem: () => "parchment" },
        cookie,
      ),
    ).toBe("parchment");
    expect(
      readStoredTheme("spheres-wiki-theme", { getItem: () => "" }, cookie),
    ).toBe("dark-aon");
    expect(
      readStoredTheme("spheres-wiki-theme", { getItem: () => "   " }, cookie),
    ).toBe("dark-aon");
    expect(
      readStoredTheme("spheres-wiki-theme", { getItem: () => null }, cookie),
    ).toBe("dark-aon");
    expect(
      readStoredTheme("spheres-wiki-theme", { getItem: () => null }, ""),
    ).toBeNull();
  });

  it("normalizes and reads stored showRecentHistory with cookie fallback", () => {
    expect(DEFAULT_SHOW_RECENT_HISTORY).toBe(true);
    expect(normalizeShowRecentHistory("false")).toBe(false);
    expect(normalizeShowRecentHistory(" false ")).toBe(false);
    expect(normalizeShowRecentHistory(false)).toBe(false);
    expect(normalizeShowRecentHistory("true")).toBe(true);
    expect(normalizeShowRecentHistory(null)).toBe(true);
    expect(normalizeShowRecentHistory(undefined)).toBe(true);

    const hiddenStore = {
      getItem: (key: string) =>
        key === UI_PREF_KEYS.showRecentHistory ? "false" : null,
    };
    expect(readStoredShowRecentHistory(hiddenStore, "")).toBe(false);

    const emptyStore = { getItem: () => null };
    const cookie = formatSharedUiCookie(
      { showRecentHistory: false },
      null,
    ).split(";")[0];
    expect(readStoredShowRecentHistory(emptyStore, cookie)).toBe(false);
    expect(readStoredShowRecentHistory(emptyStore, "")).toBe(true);
  });
});
