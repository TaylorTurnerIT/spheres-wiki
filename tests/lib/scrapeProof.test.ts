// @vitest-environment happy-dom

import {
  buildDeterministicScrapeProofId,
  decodeScrapeProofPayload,
  encodeScrapeProofPayload,
  formatNoScriptHint,
  serializeScrapeProofConfig,
} from "@spheres-wiki/core/lib/scrapeProof";
import { initScrapeProofLinks } from "@spheres-wiki/core/lib/scrapeProofClient";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ScrapeProof intent-hydrated links and serialization (#273, #275)", () => {
  let cleanup = () => {};

  afterEach(() => {
    cleanup();
    cleanup = () => {};
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("derives deterministic IDs and round-trips XOR-obfuscated payloads", () => {
    const emailId = buildDeterministicScrapeProofId(
      "email",
      "admin@spheres.wiki",
    );
    expect(emailId).toBe(
      buildDeterministicScrapeProofId("email", "admin@spheres.wiki"),
    );
    expect(emailId).toMatch(/^sp-email-[a-z0-9]+$/);

    const encodedEmail = encodeScrapeProofPayload(
      emailId,
      "admin@spheres.wiki",
    );
    expect(encodedEmail).not.toContain("admin@spheres.wiki");
    expect(decodeScrapeProofPayload(emailId, encodedEmail)).toBe(
      "admin@spheres.wiki",
    );

    const discordId = buildDeterministicScrapeProofId("discord", "EfDKxcH");
    const encodedDiscord = encodeScrapeProofPayload(discordId, "EfDKxcH");
    expect(encodedDiscord).not.toContain("EfDKxcH");
    expect(decodeScrapeProofPayload(discordId, encodedDiscord)).toBe("EfDKxcH");
  });

  it("formats <noscript> hints without exposing raw email addresses or invite codes", () => {
    const emailHint = formatNoScriptHint("email", "admin@spheres.wiki");
    expect(emailHint).toBe("admin [at] spheres [dot] wiki");
    expect(emailHint).not.toContain("@");

    const discordHint = formatNoScriptHint("discord", "Q89NBmmK6a");
    expect(discordHint).not.toContain("Q89NBmmK6a");
  });

  it("escapes < as \\u003c in serialized JSON config to prevent </script> breakout", () => {
    const serialized = serializeScrapeProofConfig({
      id: "sp-test</script><script>alert(1)</script>",
      type: "discord",
      payload: encodeScrapeProofPayload("sp-test", "EfDKxcH"),
    });

    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script>");
    expect(JSON.parse(serialized)).toMatchObject({
      id: "sp-test</script><script>alert(1)</script>",
    });
  });

  it("keeps raw contacts out of the initial DOM and hydrates synchronously on first user intent without replacing the anchor", () => {
    const emailId = buildDeterministicScrapeProofId(
      "email",
      "admin@spheres.wiki",
    );
    const discordId = buildDeterministicScrapeProofId("discord", "EfDKxcH");
    const emailConfig = serializeScrapeProofConfig({
      id: emailId,
      type: "email",
      payload: encodeScrapeProofPayload(emailId, "admin@spheres.wiki"),
      copyButtonId: `${emailId}-copy`,
      statusId: `${emailId}-status`,
    });
    const discordConfig = serializeScrapeProofConfig({
      id: discordId,
      type: "discord",
      payload: encodeScrapeProofPayload(discordId, "EfDKxcH"),
    });

    document.body.innerHTML = `
      <div class="contact-card">
        <a id="${emailId}" href="#email" class="btn">Email site admin →</a>
        <button id="${emailId}-copy" type="button" class="btn">Copy email</button>
        <span id="${emailId}-status" role="status" aria-live="polite"></span>
        <script type="application/json" data-scrape-proof-for="${emailId}">${emailConfig}</script>
      </div>
      <div class="contact-card">
        <a id="${discordId}" href="#dds-discord" class="btn">Join DDS Discord →</a>
        <script type="application/json" data-scrape-proof-for="${discordId}">${discordConfig}</script>
      </div>
    `;

    cleanup = initScrapeProofLinks();

    // Passive DOM dump before any user intent must contain neither contact target
    expect(document.body.innerHTML).not.toContain("admin@spheres.wiki");
    expect(document.body.innerHTML).not.toContain("mailto:");
    expect(document.body.innerHTML).not.toContain("EfDKxcH");
    expect(document.body.innerHTML).not.toContain("discord.gg");

    const discordLink = document.getElementById(discordId) as HTMLAnchorElement;
    // Focus (keyboard Tab) hydrates the exact same <a> element in place
    discordLink.dispatchEvent(new FocusEvent("focus"));
    expect(document.getElementById(discordId)).toBe(discordLink);
    expect(discordLink.href).toBe("https://discord.gg/EfDKxcH");
    expect(discordLink.target).toBe("_blank");
    expect(discordLink.rel).toBe("noopener noreferrer");
    expect(discordLink.textContent).toBe("Join DDS Discord →");

    const emailLink = document.getElementById(emailId) as HTMLAnchorElement;
    // Right-click (contextmenu) or hover hydrates email in place before menu opens
    emailLink.dispatchEvent(new MouseEvent("contextmenu"));
    expect(document.getElementById(emailId)).toBe(emailLink);
    expect(emailLink.href).toBe("mailto:admin@spheres.wiki");
    expect(emailLink.textContent).toBe("admin@spheres.wiki");
    expect(emailLink.classList.contains("sp-email-hydrated")).toBe(true);
  });

  it("copies email address and reveals the link on one click of the Copy button", async () => {
    const emailId = buildDeterministicScrapeProofId(
      "email",
      "admin@spheres.wiki",
    );
    const emailConfig = serializeScrapeProofConfig({
      id: emailId,
      type: "email",
      payload: encodeScrapeProofPayload(emailId, "admin@spheres.wiki"),
      copyButtonId: `${emailId}-copy`,
      statusId: `${emailId}-status`,
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    document.body.innerHTML = `
      <a id="${emailId}" href="#email" class="btn">Email site admin →</a>
      <button id="${emailId}-copy" type="button" class="btn">Copy email</button>
      <span id="${emailId}-status" role="status" aria-live="polite"></span>
      <script type="application/json" data-scrape-proof-for="${emailId}">${emailConfig}</script>
    `;

    cleanup = initScrapeProofLinks();
    document.getElementById(`${emailId}-copy`)?.click();
    await Promise.resolve();

    expect(writeText).toHaveBeenCalledWith("admin@spheres.wiki");
    expect((document.getElementById(emailId) as HTMLAnchorElement).href).toBe(
      "mailto:admin@spheres.wiki",
    );
    expect(document.getElementById(`${emailId}-status`)?.textContent).toBe(
      "Copied email address.",
    );
  });
});
