import { describe, expect, it } from "vitest";
import { validateClassTable } from "../../scripts/lib/class-table-validation.mjs";

describe("validateClassTable valid cases", () => {
  it("accepts a valid standard classTable", () => {
    const raw = JSON.stringify({
      extraHeaders: ["Skill Talents (Any)", "Skill Talents (Utility)"],
      specialSource: { "1": "Conspiracy" },
      extraRowData: { "1": ["1", "0"], "2": ["2", "1"] },
    });
    expect(validateClassTable(raw, "mastermind.md")).toEqual([]);
  });

  it("accepts valid customSaveHeaders and matching customSaveRows", () => {
    const raw = JSON.stringify({
      extraHeaders: ["Combat Talents"],
      specialSource: { "1": "Cyberware" },
      extraRowData: { "1": ["0"] },
      customSaveHeaders: ["Good Saves", "Poor Saves"],
      customSaveRows: { "1": ["+1", "+0"] },
    });
    expect(validateClassTable(raw, "cyborg.md")).toEqual([]);
  });
});

describe("validateClassTable invalid cases", () => {
  it("rejects empty customSaveHeaders paired with customSaveRows", () => {
    const raw = JSON.stringify({
      extraHeaders: ["Skill Talents"],
      extraRowData: { "1": ["0"] },
      customSaveHeaders: [],
      customSaveRows: { "1": ["+2", "+0", "+2", "Leader", "0"] },
    });
    const errors = validateClassTable(raw, "advisor.md");
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects mismatched customSaveRows or extraRowData column counts", () => {
    const badExtra = JSON.stringify({
      extraHeaders: ["A", "B"],
      extraRowData: { "1": ["only-one"] },
    });
    expect(validateClassTable(badExtra, "bad-extra.md").length).toBe(1);

    const badSaves = JSON.stringify({
      customSaveHeaders: ["Fort", "Ref", "Will"],
      customSaveRows: { "1": ["+2", "+0"] },
    });
    expect(validateClassTable(badSaves, "bad-saves.md").length).toBe(1);
  });

  it("rejects level-ordinal shifts in extraRowData", () => {
    const raw = JSON.stringify({
      extraHeaders: ["Skill Talents"],
      extraRowData: { "1": ["1st"], "2": ["2nd"] },
    });
    const errors = validateClassTable(raw, "agent.md");
    expect(errors.some((e) => e.includes("shifted level ordinals"))).toBe(true);
  });

  it("rejects invalid JSON strings", () => {
    const errors = validateClassTable("{bad-json", "broken.md");
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain("invalid classTable JSON");
  });
});
