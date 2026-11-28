import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/args.ts";

describe("parseArgs", () => {
  it("has defaults: batch mode, no wait", () => {
    expect(parseArgs(["synthesize"])).toEqual({ command: "synthesize", options: { limit: null, ids: null, force: false, dryRun: false, yes: false, mode: "batch", wait: false, newOnly: false, staleDays: 90, includeFlagged: false, research: false } });
  });

  it("reads --mode, --wait and the shared flags", () => {
    const { command, options } = parseArgs(["synthesize", "--mode", "direct", "--wait", "--limit", "3", "--ids", "a, b", "--yes", "--dry-run", "--force"]);
    expect(command).toBe("synthesize");
    expect(options).toEqual({ limit: 3, ids: ["a", "b"], force: true, dryRun: true, yes: true, mode: "direct", wait: true, newOnly: false, staleDays: 90, includeFlagged: false, research: false });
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

  it("rejects an unknown or missing --mode and bad values", () => {
    expect(() => parseArgs(["synthesize", "--mode", "fast"])).toThrow(/--mode має бути batch або direct/);
    expect(() => parseArgs(["synthesize", "--mode"])).toThrow(/--mode має бути batch або direct/);
    expect(() => parseArgs(["synthesize", "--limit", "0"])).toThrow(/--limit/);
    expect(() => parseArgs(["synthesize", "--bogus"])).toThrow(/Невідомий параметр --bogus/);
    expect(() => parseArgs(["synthesize", "extra"])).toThrow(/Зайвий аргумент extra/);
  });
});
