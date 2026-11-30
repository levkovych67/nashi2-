import { describe, expect, it } from "vitest";
import { parseArgs, parseIdsFile } from "../src/args.ts";

const DEFAULTS = {
  limit: null, ids: null, idsFile: null, force: false, dryRun: false, yes: false, mode: "batch", wait: false, newOnly: false, staleDays: 90, includeFlagged: false, research: false,
  disciplines: null, maxUsd: null, budget: null, estimate: false, all: false, portraits: false, claudePick: false, export: false,
};

describe("parseArgs", () => {
  it("has defaults: batch mode, no wait, no cap, every discipline", () => {
    expect(parseArgs(["synthesize"])).toEqual({ command: "synthesize", options: DEFAULTS });
  });

  it("reads --mode, --wait and the shared flags", () => {
    const { command, options } = parseArgs(["synthesize", "--mode", "direct", "--wait", "--limit", "3", "--ids", "a, b", "--yes", "--dry-run", "--force"]);
    expect(command).toBe("synthesize");
    expect(options).toEqual({ ...DEFAULTS, limit: 3, ids: ["a", "b"], force: true, dryRun: true, yes: true, mode: "direct", wait: true });
    expect(parseArgs(["synthesize", "--mode", "batch"]).options.mode).toBe("batch");
  });

  it("reads the run and export flags", () => {
    const { options } = parseArgs(["run", "--new-only", "--stale-days", "30", "--include-flagged"]);
    expect(options).toMatchObject({ newOnly: true, staleDays: 30, includeFlagged: true });
    expect(() => parseArgs(["run", "--stale-days", "x"])).toThrow(/--stale-days/);
  });

  it("reads --research for collect and run", () => {
    expect(parseArgs(["collect", "--research", "--limit", "2"]).options).toMatchObject({ research: true, limit: 2 });
    expect(parseArgs(["run", "--research", "--yes"]).options).toMatchObject({ research: true, yes: true });
  });

  it("reads --discipline, --max-usd, --budget and --ids-file (D-149)", () => {
    const { options } = parseArgs(["run", "--discipline", "painting,sculpture", "--max-usd", "300", "--budget", "art-2026-12", "--ids-file", "ids.txt"]);
    expect(options).toMatchObject({ disciplines: ["PAINTING", "SCULPTURE"], maxUsd: 300, budget: "art-2026-12", idsFile: "ids.txt" });
    expect(parseArgs(["synthesize", "--max-usd", "0"]).options.maxUsd).toBe(0);
    expect(parseArgs(["synthesize", "--max-usd", "12.5"]).options.maxUsd).toBe(12.5);
    expect(() => parseArgs(["synthesize", "--max-usd", "-1"])).toThrow(/--max-usd/);
    expect(() => parseArgs(["synthesize", "--max-usd", "lots"])).toThrow(/--max-usd/);
    expect(() => parseArgs(["synthesize", "--discipline", "opera"])).toThrow(/Невідома дисципліна/);
    expect(() => parseArgs(["synthesize", "--budget", "a b"])).toThrow(/--budget/);
    expect(() => parseArgs(["portraits", "--ids-file"])).toThrow(/--ids-file/);
  });

  it("reads report --estimate and the portrait-mode flags", () => {
    expect(parseArgs(["report", "--estimate", "--all", "--mode", "direct"]).options).toMatchObject({ estimate: true, all: true, mode: "direct" });
    expect(parseArgs(["report", "--estimate", "--portraits", "--claude-pick"]).options).toMatchObject({ estimate: true, portraits: true, claudePick: true });
    expect(parseArgs(["portraits", "--export", "--claude-pick"]).options).toMatchObject({ export: true, claudePick: true });
  });

  it("rejects an unknown or missing --mode and bad values", () => {
    expect(() => parseArgs(["synthesize", "--mode", "fast"])).toThrow(/--mode має бути batch або direct/);
    expect(() => parseArgs(["synthesize", "--mode"])).toThrow(/--mode має бути batch або direct/);
    expect(() => parseArgs(["synthesize", "--limit", "0"])).toThrow(/--limit/);
    expect(() => parseArgs(["synthesize", "--bogus"])).toThrow(/Невідомий параметр --bogus/);
    expect(() => parseArgs(["synthesize", "extra"])).toThrow(/Зайвий аргумент extra/);
  });
});

describe("parseIdsFile", () => {
  it("reads one id or slug per line, skipping blanks, comments and repeats", () => {
    expect(parseIdsFile("# без аватарки, 2026-12-01\n6b0a9fb7176a1132c4ab5e46\n\nandrii-bobyr  # slug\r\n6b0a9fb7176a1132c4ab5e46\n")).toEqual(["6b0a9fb7176a1132c4ab5e46", "andrii-bobyr"]);
  });

  it("reads a JSON array of strings", () => {
    expect(parseIdsFile(' ["a1", " a2 ", "a1"] ')).toEqual(["a1", "a2"]);
    expect(() => parseIdsFile("[1, 2]")).toThrow(/масивом рядків/);
  });
});
