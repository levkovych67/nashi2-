import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeJsonAtomic } from "../src/store/files.ts";
import { countStates, emptyState, readState, writeState } from "../src/store/state.ts";

let dir: string;
beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), "scraper-state-"))));
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("writeJsonAtomic", () => {
  it("creates parent directories and leaves no temp files", async () => {
    const file = join(dir, "a", "b", "x.json");
    await writeJsonAtomic(file, { n: 1 });
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ n: 1 });
    expect(await readdir(join(dir, "a", "b"))).toEqual(["x.json"]);
  });

  it("overwrites an existing file and keeps the old one if serialisation fails", async () => {
    const file = join(dir, "x.json");
    await writeJsonAtomic(file, { n: 1 });
    await writeJsonAtomic(file, { n: 2 });
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ n: 2 });
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    await expect(writeJsonAtomic(file, cyclic)).rejects.toThrow();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ n: 2 });
    expect(await readdir(dir)).toEqual(["x.json"]);
  });
});

describe("state store", () => {
  it("returns null for an unknown artist", async () => {
    expect(await readState("nope", dir)).toBeNull();
  });

  it("round-trips a state", async () => {
    const s = emptyState("id1", "some-slug");
    s.collect = { at: "2026-11-28T10:00:00.000Z", bundleHash: "h", errors: [] };
    await writeState(s, dir);
    expect(await readState("id1", dir)).toEqual(s);
    expect(JSON.parse(await readFile(join(dir, "state", "id1.json"), "utf8")).slug).toBe("some-slug");
  });

  it("counts states by stage", async () => {
    expect(await countStates(dir)).toEqual({ total: 0, collected: 0, synthesized: 0, exported: 0, failed: 0 });
    const a = emptyState("a", "a");
    a.collect = { at: "t", bundleHash: "h", errors: [] };
    const b = emptyState("b", "b");
    b.collect = { at: "t", bundleHash: "h", errors: [] };
    b.synthesize = { at: "t", bundleHash: "h", promptVersion: "1", model: "m", status: "done" };
    b.export = { at: "t", contentHash: "c", status: "done", errors: [] };
    const c = emptyState("c", "c");
    c.export = { at: "t", contentHash: "c", status: "failed", errors: ["bad"] };
    for (const s of [a, b, c, emptyState("d", "d")]) await writeState(s, dir);
    await mkdir(join(dir, "state"), { recursive: true });
    await writeFile(join(dir, "state", "notes.txt"), "ignored");
    expect(await countStates(dir)).toEqual({ total: 4, collected: 2, synthesized: 1, exported: 1, failed: 1 });
  });
});
