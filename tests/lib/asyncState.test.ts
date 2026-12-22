import {
  createSerialTaskRunner,
  createSingleFlightLoader,
  hasOwnKey,
  ownGet,
} from "@spheres-wiki/core/lib/asyncState";
import { describe, expect, it, vi } from "vitest";

describe("asyncState helpers", () => {
  it("tracks monotonic serials for stale response rejection", () => {
    const runner = createSerialTaskRunner();
    const s1 = runner.next();
    expect(runner.isLatest(s1)).toBe(true);
    const s2 = runner.next();
    expect(runner.isLatest(s1)).toBe(false);
    expect(runner.isLatest(s2)).toBe(true);
    runner.invalidate();
    expect(runner.isLatest(s2)).toBe(false);
  });

  it("deduplicates concurrent loads, retries transient failures, and ignores stale reset completions", async () => {
    let resolveFirst!: (val: string) => void;
    let rejectSecond!: (err: Error) => void;
    let callCount = 0;

    const loader = createSingleFlightLoader<string>(() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise<string>((resolve) => {
          resolveFirst = resolve;
        });
      }
      if (callCount === 2) {
        return new Promise<string>((_, reject) => {
          rejectSecond = reject;
        });
      }
      return Promise.resolve("fresh");
    });

    expect(loader.getState().status).toBe("idle");

    const p1 = loader.load();
    const p2 = loader.load();
    expect(p1).toBe(p2);
    expect(callCount).toBe(1);
    expect(loader.getState().status).toBe("loading");

    // Reset before first resolves: stale completion must not overwrite idle state.
    loader.reset();
    expect(loader.getState().status).toBe("idle");
    resolveFirst("stale");
    await p1;
    expect(loader.getState().status).toBe("idle");

    // Second call fails transiently, then third call retries and succeeds.
    const failing = loader.load();
    expect(callCount).toBe(2);
    rejectSecond(new Error("boom"));
    await expect(failing).rejects.toThrow("boom");
    expect(loader.getState().status).toBe("failed");

    const retry = await loader.load();
    expect(retry).toBe("fresh");
    expect(callCount).toBe(3);
    expect(loader.getState().status).toBe("loaded");

    // Cached value returned without calling loader again.
    expect(await loader.load()).toBe("fresh");
    expect(callCount).toBe(3);
  });

  it("guards dictionary lookups against prototype collisions", () => {
    const dict: Record<string, string> = { power: "Power" };
    expect(hasOwnKey(dict, "power")).toBe(true);
    expect(hasOwnKey(dict, "constructor")).toBe(false);
    expect(hasOwnKey(dict, "toString")).toBe(false);
    expect(hasOwnKey(null, "power")).toBe(false);

    expect(ownGet(dict, "power")).toBe("Power");
    expect(ownGet(dict, "constructor")).toBeUndefined();
    expect(ownGet(dict, "__proto__")).toBeUndefined();
    expect(ownGet(undefined, "power")).toBeUndefined();

    const spy = vi.fn();
    expect(ownGet({ fn: spy }, "fn")).toBe(spy);
  });
});
