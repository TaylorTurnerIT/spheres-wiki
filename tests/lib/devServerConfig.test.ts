import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

const configUrl = new URL(
  "../../sites/spheres/astro.config.mjs",
  import.meta.url,
);
const configSource = readFileSync(fileURLToPath(configUrl), "utf8");

async function loadConfig(env: Record<string, string | undefined>) {
  vi.resetModules();
  const savedHost = process.env.DEV_HOST;
  const savedAllowed = process.env.DEV_ALLOWED_HOSTS;
  try {
    if (env.DEV_HOST === undefined) delete process.env.DEV_HOST;
    else process.env.DEV_HOST = env.DEV_HOST;

    if (env.DEV_ALLOWED_HOSTS === undefined)
      delete process.env.DEV_ALLOWED_HOSTS;
    else process.env.DEV_ALLOWED_HOSTS = env.DEV_ALLOWED_HOSTS;

    const mod = await import("../../sites/spheres/astro.config.mjs");
    const cfg = mod.default;
    const server =
      typeof cfg.server === "function"
        ? cfg.server({ command: "dev" })
        : cfg.server;
    return { server, viteServer: cfg.vite?.server };
  } finally {
    if (savedHost === undefined) delete process.env.DEV_HOST;
    else process.env.DEV_HOST = savedHost;
    if (savedAllowed === undefined) delete process.env.DEV_ALLOWED_HOSTS;
    else process.env.DEV_ALLOWED_HOSTS = savedAllowed;
  }
}

describe("astro.config.mjs dev server hardening (#272)", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("never hardcodes wildcard allowedHosts, 0.0.0.0/true host, or fs.allow above repo root", () => {
    expect(configSource).not.toMatch(/allowedHosts\s*:\s*true/);
    expect(configSource).not.toMatch(/host\s*:\s*true/);
    expect(configSource).not.toContain('"../../.."');
    expect(configSource).not.toContain("'../../..'");
  });

  it("defaults to loopback 127.0.0.1, omits allowedHosts, and scopes fs.allow to workspace", async () => {
    const { server, viteServer } = await loadConfig({
      DEV_HOST: undefined,
      DEV_ALLOWED_HOSTS: undefined,
    });
    expect(server?.host).toBe("127.0.0.1");
    expect(server?.allowedHosts).toBeUndefined();
    expect(viteServer?.allowedHosts).toBeUndefined();
    expect(viteServer?.fs?.allow).toEqual(["../.."]);
  });

  it("supports explicit opt-in DEV_HOST and comma-separated DEV_ALLOWED_HOSTS for LAN use", async () => {
    const { server, viteServer } = await loadConfig({
      DEV_HOST: "0.0.0.0",
      DEV_ALLOWED_HOSTS: "wiki.tailnet.ts.net, 192.168.1.20 ",
    });
    expect(server?.host).toBe("0.0.0.0");
    expect(server?.allowedHosts).toEqual([
      "wiki.tailnet.ts.net",
      "192.168.1.20",
    ]);
    expect(viteServer?.allowedHosts).toEqual([
      "wiki.tailnet.ts.net",
      "192.168.1.20",
    ]);

    const allIfaces = await loadConfig({
      DEV_HOST: "true",
      DEV_ALLOWED_HOSTS: "",
    });
    expect(allIfaces.server?.host).toBe(true);
    expect(allIfaces.server?.allowedHosts).toBeUndefined();
  });
});
