// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";
import {
  decodeScrapeProofPayload,
  encodeScrapeProofPayload,
  serializeScrapeProofConfig,
} from "@/lib/scrapeProof";
import { initScrapeProofLinks } from "@/lib/scrapeProofClient";

describe("ScrapeProof serialization and client reveal (#273, #275)", () => {
  let cleanup = () => {};

  afterEach(() => {
    cleanup();
    cleanup = () => {};
    document.body.innerHTML = "";
  });

  it("round-trips XOR-obfuscated email and Discord payloads", () => {
    const uid = "sp-abc1234";
    const encodedEmail = encodeScrapeProofPayload(uid, "admin@spheres.wiki");
    expect(encodedEmail).not.toContain("admin@spheres.wiki");
    expect(decodeScrapeProofPayload(uid, encodedEmail)).toBe(
      "admin@spheres.wiki",
    );

    const encodedDiscord = encodeScrapeProofPayload(uid, "EfDKxcH");
    expect(encodedDiscord).not.toContain("EfDKxcH");
    expect(decodeScrapeProofPayload(uid, encodedDiscord)).toBe("EfDKxcH");
  });

  it("escapes < as \\u003c in serialized JSON config to prevent </script> breakout", () => {
    const serialized = serializeScrapeProofConfig({
      id: "sp-test",
      type: "discord",
      payload: encodeScrapeProofPayload("sp-test", "EfDKxcH"),
      label: "</script><script>alert(1)</script>",
      className: 'btn"><script>',
      reveal: true,
    });

    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script>");
    expect(JSON.parse(serialized)).toMatchObject({
      id: "sp-test",
      label: "</script><script>alert(1)</script>",
    });
  });

  it("keeps reveal=true links out of the DOM until click and builds safe anchors", () => {
    const emailConfig = serializeScrapeProofConfig({
      id: "sp-email1",
      type: "email",
      payload: encodeScrapeProofPayload("sp-email1", "admin@spheres.wiki"),
      className: "contact-link",
      reveal: true,
    });
    const discordConfig = serializeScrapeProofConfig({
      id: "sp-disc1",
      type: "discord",
      payload: encodeScrapeProofPayload("sp-disc1", "EfDKxcH"),
      label: "Join DDS Discord",
      className: "contact-link",
      reveal: false,
    });

    document.body.innerHTML = `
      <button id="sp-email1" type="button">Show email</button>
      <script type="application/json" data-scrape-proof-for="sp-email1">${emailConfig}</script>
      <span id="sp-disc1"></span>
      <script type="application/json" data-scrape-proof-for="sp-disc1">${discordConfig}</script>
    `;

    cleanup = initScrapeProofLinks();

    // reveal=false replaces immediately
    const discordLink = document.querySelector<HTMLAnchorElement>(
      'a[href="https://discord.gg/EfDKxcH"]',
    );
    expect(discordLink).not.toBeNull();
    expect(discordLink?.textContent).toBe("Join DDS Discord");
    expect(discordLink?.target).toBe("_blank");
    expect(discordLink?.rel).toBe("noopener noreferrer");

    // reveal=true stays a button until clicked
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
    document.getElementById("sp-email1")?.click();

    const emailLink = document.querySelector<HTMLAnchorElement>(
      'a[href="mailto:admin@spheres.wiki"]',
    );
    expect(emailLink).not.toBeNull();
    expect(emailLink?.textContent).toBe("admin@spheres.wiki");
    expect(emailLink?.className).toBe("contact-link");
  });
});
