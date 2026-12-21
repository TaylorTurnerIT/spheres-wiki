---
id: privacy
name: "Privacy Policy"
type: article
tags: []
summary: "Explains the wiki's no-tracking policy, Google Search Console aggregate search reporting, hosting logs, and browser storage keys."
---

*Last updated: 2026-12-20.*

Spheres Wiki is a free, non-commercial reference site. We run no on-site analytics scripts, use no tracking cookies, and require no accounts. We review aggregated search-performance reports in [Google Search Console](#google-search-console).

## Browser Storage

This site writes small values to your browser's local and session storage to remember UI preferences configured on [Content Preferences](/preferences/). No storage is used for tracking or analytics.

<table class="wiki-table">
  <thead>
    <tr>
      <th>Key</th>
      <th>Storage</th>
      <th>Purpose</th>
      <th>Retention</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><code>pref:hidden-publishers</code></td>
      <td>localStorage</td>
      <td>JSON array of publisher slugs hidden from search, catalogs, and listings (removed when empty)</td>
      <td>Indefinite (cleared via Restore Defaults on Preferences)</td>
    </tr>
    <tr>
      <td><code>pref:show-april-fools</code></td>
      <td>localStorage</td>
      <td>Set to <code>false</code> when April Fools supplements are hidden (removed when shown)</td>
      <td>Indefinite (cleared via Restore Defaults on Preferences)</td>
    </tr>
    <tr>
      <td><code>pref:power-edition</code></td>
      <td>localStorage</td>
      <td>Set to <code>ultimate</code> to show Ultimate Spheres of Power without the Diamond-Polished reworks, or <code>original</code> to show Original Spheres of Power rules and hide Ultimate and Polished Power entries (removed for the default Polished mode, which shows Ultimate plus the Polished reworks and hides Original Power entries)</td>
      <td>Indefinite (cleared via Restore Defaults on Preferences)</td>
    </tr>
    <tr>
      <td><code>pref:content-scale</code></td>
      <td>localStorage</td>
      <td>Stores reading text and entry-card size percentage from 85 to 125 (removed at 100%)</td>
      <td>Indefinite (cleared via Reset on Preferences, Restore Defaults, or browser data clear)</td>
    </tr>
    <tr>
      <td><code>sw_ui</code></td>
      <td>First-party cookie (<code>.spheres.wiki</code>)</td>
      <td>Optional cross-subdomain UI sync for color theme, reading text scale, sphere card density, and recent history visibility when customized</td>
      <td>Up to 1 year (expired immediately with <code>Max-Age=0</code> when theme, scale, card view, and recent history all match defaults; reset via Restore Defaults, theme reset, or browser site data clear)</td>
    </tr>
    <tr>
      <td><code>pref:sphere-card-view</code></td>
      <td>localStorage</td>
      <td>Set to <code>compact</code> when sphere talent and feat cards default to collapsed summaries (removed for the default expanded full-text view)</td>
      <td>Indefinite (cleared via Restore Defaults on Preferences)</td>
    </tr>
    <tr>
      <td><code>pref:show-recent-history</code></td>
      <td>localStorage</td>
      <td>Set to <code>false</code> when the recent history strip below the search bar is hidden on the Home and Search pages (removed when shown)</td>
      <td>Indefinite (cleared via Restore Defaults on Preferences)</td>
    </tr>
    <tr>
      <td><code>pref:show-unverified-imports</code></td>
      <td>localStorage</td>
      <td>Set to <code>true</code> when the opt-in Unverified Imports queue preview is enabled (removed when disabled)</td>
      <td>Indefinite (cleared via Restore Defaults on Preferences)</td>
    </tr>
    <tr>
      <td><code>spheres-wiki-theme</code></td>
      <td>localStorage</td>
      <td>Remembers the selected color theme preference (any built-in preset or <code>custom</code>; removed when following the OS color-scheme default) so it persists across visits</td>
      <td>Until a different theme is selected, reset to OS default, or browser data is cleared</td>
    </tr>
    <tr>
      <td><code>spheres-wiki-custom-theme</code></td>
      <td>localStorage</td>
      <td>Stores the validated JSON payload of user-created custom palette tokens from the Theme Builder (schema version, display name, polarity, hex tokens, and optional recipe parameters; contains no personal information or rendered HTML)</td>
      <td>Indefinite until cleared via Reset/Delete in the Theme Builder or browser data clear</td>
    </tr>
    <tr>
      <td><code>scroll-y:*</code></td>
      <td>sessionStorage</td>
      <td>Restores scroll position on page transitions</td>
      <td>Current browser session only</td>
    </tr>
    <tr>
      <td><code>spheres-wiki:saved-casting-traditions</code></td>
      <td>localStorage</td>
      <td>Stores named saved casting traditions created via the Save button in the Casting Tradition Builder or the Save to My Traditions button on a shared tradition preview. Each record includes a stable id, display name, optional notes, updated timestamp, schema version, and compact selection state</td>
      <td>Indefinite until deleted via the Builder's Delete button or browser data clear. Users can export saved traditions as a portable JSON backup via the Export Catalog button, and import them via the Import Catalog button. Reset to Defaults clears the active builder state without deleting saved traditions</td>
    </tr>
    <tr>
      <td><code>spheres-wiki-recent-pages</code></td>
      <td>localStorage</td>
      <td>Stores up to 12 recently visited and user-pinned page links (normalized path, display title, optional system and entry kind, pin status, and visit timestamp) in browser storage to populate the local Quick-Jump strip and empty-query Quick-Search list</td>
      <td>Indefinite until cleared via the Clear button in the Quick-Search Pinned &amp; Recent dropdown or by clearing browser site data</td>
    </tr>
  </tbody>
</table>

**Casting Tradition Builder data:** Saved builder storage contains only user-created tradition selections (`spheres-wiki:saved-casting-traditions`). It does not contain rendered HTML, personal information, or analytics data. Active builder selections live in the page URL query string, and shareable tradition links encode custom tradition data inside the URL hash fragment (`#v1.…`) so shared payloads stay client-side without being sent to server logs or writing draft data to browser storage. The Reset to Defaults button in the Builder resets the active form state without deleting saved traditions. The Delete button in the Builder removes a single saved tradition from <code>spheres-wiki:saved-casting-traditions</code> after confirmation. The Export Catalog button downloads all saved traditions as a portable JSON file; the Import Catalog button accepts a JSON backup and offers merge or replace behavior.

You can clear all stored values via your browser's developer tools (Application → Storage → Clear site data) or by clearing browser data for this site.

## Hosting

This site is hosted on **GitHub Pages** (GitHub, Inc. / Microsoft). GitHub automatically collects server access logs including IP addresses for security and operational purposes. This is outside our control. GitHub's privacy statement: [docs.github.com](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Google Search Console

We use **Google Search Console** to monitor indexing health, crawl errors, and how Spheres Wiki appears in Google Search results. Google provides aggregated, non-personally-identifiable search analytics, including search queries, impressions, clicks, average ranking position, and country or device summaries. This data comes from Google Search activity, not from on-site tracking.

Google Search Console adds no scripts, tracking pixels, or cookies to Spheres Wiki. It does not track your browsing activity on this site. Google collects that search activity when you use Google Search, under Google's privacy policy: [policies.google.com/privacy](https://policies.google.com/privacy).

## Third-Party Links

This site links to external services including GitHub, Discord, Google Docs, Drop Dead Studios, and DriveThruRPG. Outbound store links to DriveThruRPG append an affiliate identifier (`affiliate_id`) that goes directly to Rednal of the original [Spheres of Power Wiki](http://spheresofpower.wikidot.com/) — Spheres Wiki is provided as a public good at the maintainer's own expense and earns no revenue. Those links are governed by DriveThruRPG's own privacy policy, while Spheres Wiki itself runs no on-site analytics scripts or tracking cookies. External services have their own privacy policies independent of this site. Following an external link means you are subject to that service's terms, not ours.

## Contact

Questions or concerns about data handling: use the [Admin Email](/contact/#email) on the Contact page, reach out on the [Drop Dead Studios Discord](/contact/#dds-discord) (**@Chef**), or open an issue on [GitHub](https://github.com/TaylorTurnerIT/spheres-wiki/issues).
