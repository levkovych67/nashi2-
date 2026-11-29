import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assemble, outPath } from "../src/assemble/assemble.ts";
import { AdminApiError, NashiAdminClient } from "../src/backend/client.ts";
import type { EnrichmentInput, EnrichmentResult, EnrichmentTarget } from "../src/backend/types.ts";
import { exportProfiles, removeProfiles, type AdminClient } from "../src/export/export.ts";
import { writeJsonAtomic } from "../src/store/files.ts";
import { emptyState, readState, writeState } from "../src/store/state.ts";
import { targetsPath } from "../src/sync.ts";
import { makeBundle, validDraft } from "./helpers/claude.ts";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "scraper-export-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

interface Seed {
  serverHash?: string | null;
  needsReview?: boolean;
  input?: (i: EnrichmentInput) => EnrichmentInput;
}

/** Writes targets.json, out files and states for the given ids. */
async function seed(ids: string[], per: Record<string, Seed> = {}): Promise<Record<string, EnrichmentInput>> {
  const inputs: Record<string, EnrichmentInput> = {};
  const targets: EnrichmentTarget[] = [];
  for (const id of ids) {
    const s = per[id] ?? {};
    const b = makeBundle(id);
    // a different note per artist makes the hashes differ
    let input = assemble(b, validDraft(id), "claude-opus-5-5").input;
    if (s.input) input = s.input(input);
    inputs[id] = input;
    await writeJsonAtomic(outPath(dir, id), input);
    const state = emptyState(id, b.artist.slug);
    if (s.needsReview !== undefined) state.synthesize = { at: "x", bundleHash: "h", promptVersion: "p", model: "m", status: "done", needsReview: s.needsReview };
    await writeState(state, dir);
    targets.push({ ...b.artist, enrichment: s.serverHash === undefined || s.serverHash === null ? null : { contentHash: s.serverHash, updatedAt: "2026-11-01T00:00:00Z" } });
  }
  await writeJsonAtomic(targetsPath(dir), targets);
  return inputs;
}

const result = (id: string, over: Partial<EnrichmentResult> = {}): EnrichmentResult => ({ artistId: id, slug: `slug-${id}`, storedImages: 1, linkedImages: 0, skippedImages: [], updatedAt: "2026-11-28T12:00:00Z", ...over });

class FakeAdmin implements AdminClient {
  puts: string[] = [];
  deletes: string[] = [];
  onPut: (id: string, input: EnrichmentInput) => EnrichmentResult | Promise<EnrichmentResult> = (id) => result(id);
  onDelete: (id: string) => void = () => {};
  listTargets = async () => [];
  putEnrichment = async (id: string, input: EnrichmentInput) => {
    this.puts.push(id);
    return this.onPut(id, input);
  };
  deleteEnrichment = async (id: string) => {
    this.deletes.push(id);
    this.onDelete(id);
  };
}

describe("exportProfiles", () => {
  it("sends changed profiles one by one, skips the ones the server already has, and totals the result", async () => {
    const inputs = await seed(["a1", "a2", "a3"]);
    await seed(["a1", "a2", "a3"], { a2: { serverHash: inputs["a2"]!.contentHash } });
    const admin = new FakeAdmin();
    admin.onPut = (id) => result(id, { storedImages: 2, linkedImages: 1, skippedImages: [{ url: "https://x.example.com/a.jpg", reason: "NOT_FREE_LICENSE" }] });
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a1", "a3"]);
    expect(s).toMatchObject({ exported: 2, unchanged: 1, flagged: 0, failed: 0, storedImages: 4, linkedImages: 2, skippedImages: 2 });
    expect((await readState("a1", dir))?.export).toMatchObject({ status: "done", contentHash: inputs["a1"]!.contentHash, errors: [] });
    // targets.json now knows the new hash, so the next run is a no-op
    const again = new FakeAdmin();
    expect(await exportProfiles({ dataDir: dir }, again, {})).toMatchObject({ exported: 0, unchanged: 3 });
    expect(again.puts).toEqual([]);
  });

  it("does not send needsReview profiles unless --include-flagged", async () => {
    await seed(["a1", "a2"], { a1: { needsReview: true }, a2: { needsReview: false } });
    const admin = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a2"]);
    expect(s.flagged).toBe(1);
    const admin2 = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, admin2, { includeFlagged: true });
    expect(admin2.puts).toEqual(["a1"]);
  });

  it("records a 400 with its field errors and goes on with the next artist", async () => {
    await seed(["a1", "a2"]);
    const admin = new FakeAdmin();
    admin.onPut = (id) => {
      if (id === "a1") throw new AdminApiError(400, "VALIDATION", "Сервер відхилив дані", [{ field: "images[0].credit.sourceUrl", message: "обов'язкове" }]);
      return result(id);
    };
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a1", "a2"]);
    expect(s).toMatchObject({ exported: 1, failed: 1 });
    expect((await readState("a1", dir))?.export).toMatchObject({ status: "failed", fieldErrors: [{ field: "images[0].credit.sourceUrl", message: "обов'язкове" }] });
    expect((await readState("a2", dir))?.export?.status).toBe("done");
  });

  it("records a 404 and goes on", async () => {
    await seed(["a1", "a2"]);
    const admin = new FakeAdmin();
    admin.onPut = (id) => {
      if (id === "a1") throw new AdminApiError(404, "NOT_FOUND", "Митця не знайдено на сервері");
      return result(id);
    };
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(s).toMatchObject({ exported: 1, failed: 1, unauthorized: false });
    expect((await readState("a1", dir))?.export).toMatchObject({ status: "failed", errors: ["Митця не знайдено на сервері"] });
  });

  it("stops everything on a 401 and leaves the artist's state alone", async () => {
    await seed(["a1", "a2", "a3"]);
    const admin = new FakeAdmin();
    admin.onPut = (id) => {
      if (id === "a2") throw new AdminApiError(401, "UNAUTHORIZED", "Неправильний NASHI_ADMIN_API_TOKEN");
      return result(id);
    };
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a1", "a2"]);
    expect(s).toMatchObject({ exported: 1, unauthorized: true, failed: 0 });
    expect((await readState("a2", dir))?.export).toBeUndefined();
    // what was exported before the stop is remembered
    const targets = JSON.parse(await readFile(targetsPath(dir), "utf8")) as EnrichmentTarget[];
    expect(targets.find((t) => t.id === "a1")?.enrichment?.contentHash).toBeTruthy();
    expect(targets.find((t) => t.id === "a3")?.enrichment).toBeNull();
  });

  it("stops after repeated server failures", async () => {
    await seed(["a1", "a2", "a3", "a4", "a5"]);
    const admin = new FakeAdmin();
    admin.onPut = () => {
      throw new AdminApiError(0, "NETWORK", "немає відповіді");
    };
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toHaveLength(3);
    expect(s).toMatchObject({ serverDown: true, failed: 3 });
  });

  it("--dry-run sends nothing and changes nothing", async () => {
    await seed(["a1", "a2"]);
    const admin = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, admin, { dryRun: true });
    expect(admin.puts).toEqual([]);
    expect(s).toMatchObject({ wouldExport: 2, exported: 0 });
    expect(await readState("a1", dir)).toMatchObject({ id: "a1" });
    expect((await readState("a1", dir))?.export).toBeUndefined();
  });

  it("does not send a profile that fails validation and records why", async () => {
    await seed(["a1", "a2"], { a1: { input: (i) => ({ ...i, videos: [{ youtubeId: "bad", title: "x" }] }) } });
    const admin = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a2"]);
    expect(s).toMatchObject({ exported: 1, failed: 1 });
    expect((await readState("a1", dir))?.export).toMatchObject({ status: "failed", fieldErrors: [{ field: "videos[0].youtubeId" }] });
  });

  it("sends an unchanged profile again when the last export had a DOWNLOAD_FAILED photo, but not for other reasons", async () => {
    const inputs = await seed(["a1", "a2"]);
    await seed(["a1", "a2"], { a1: { serverHash: inputs["a1"]!.contentHash }, a2: { serverHash: inputs["a2"]!.contentHash } });
    for (const [id, reason] of [["a1", "DOWNLOAD_FAILED"], ["a2", "NOT_FREE_LICENSE"]] as const) {
      const st = (await readState(id, dir))!;
      st.export = { at: "x", contentHash: inputs[id]!.contentHash, status: "done", errors: [], result: { storedImages: 0, linkedImages: 1, skippedImages: [{ url: "https://x.example.com/a.jpg", reason }] } };
      await writeState(st, dir);
    }
    const admin = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a1"]);
    expect(s).toMatchObject({ exported: 1, unchanged: 1 });
    // the retry came back clean: no more re-sends
    const next = new FakeAdmin();
    expect(await exportProfiles({ dataDir: dir }, next, {})).toMatchObject({ exported: 0, unchanged: 2 });
  });

  it("keeps the DOWNLOAD_FAILED flag across a failed attempt", async () => {
    const inputs = await seed(["a1"]);
    await seed(["a1"], { a1: { serverHash: inputs["a1"]!.contentHash } });
    const st = (await readState("a1", dir))!;
    st.export = { at: "x", contentHash: inputs["a1"]!.contentHash, status: "done", errors: [], result: { storedImages: 0, linkedImages: 0, skippedImages: [{ url: "https://x.example.com/a.jpg", reason: "DOWNLOAD_FAILED" }] } };
    await writeState(st, dir);
    const admin = new FakeAdmin();
    admin.onPut = () => {
      throw new AdminApiError(404, "NOT_FOUND", "x");
    };
    await exportProfiles({ dataDir: dir }, admin, {});
    const again = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, again, {});
    expect(again.puts).toEqual(["a1"]);
  });

  it("honours --limit and --ids", async () => {
    await seed(["a1", "a2", "a3"]);
    const a = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, a, { limit: 2 });
    expect(a.puts).toEqual(["a1", "a2"]);
    const b = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, b, { ids: ["slug-a3", "zzz"] });
    expect(b.puts).toEqual(["a3"]);
    expect(s.notFound).toEqual(["zzz"]);
  });

  it("skips profiles of artists missing from targets.json", async () => {
    await seed(["a1", "a2"]);
    const targets = (JSON.parse(await readFile(targetsPath(dir), "utf8")) as EnrichmentTarget[]).filter((t) => t.id !== "a2");
    await writeJsonAtomic(targetsPath(dir), targets);
    const admin = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a1"]);
    expect(s.notInTargets).toBe(1);
  });
});

describe("removeProfiles", () => {
  it("deletes on the server, marks the artist and is not exported again unless named", async () => {
    const inputs = await seed(["a1", "a2"]);
    await seed(["a1", "a2"], { a1: { serverHash: inputs["a1"]!.contentHash } });
    const admin = new FakeAdmin();
    const r = await removeProfiles({ dataDir: dir }, admin, ["slug-a1", "nobody"]);
    expect(admin.deletes).toEqual(["a1"]);
    expect(r).toMatchObject({ removed: ["a1"], unknown: ["nobody"] });
    expect((await readState("a1", dir))?.export).toMatchObject({ status: "removed", contentHash: "" });
    const targets = JSON.parse(await readFile(targetsPath(dir), "utf8")) as EnrichmentTarget[];
    expect(targets.find((t) => t.id === "a1")?.enrichment).toBeNull();

    const next = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, next, {});
    expect(next.puts).toEqual(["a2"]);
    expect(s.removed).toBe(1);
    const named = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, named, { ids: ["a1"] });
    expect(named.puts).toEqual(["a1"]);
  });

  it("a profile removed outside the scraper (sent before, server stamp now null) is marked removed and not sent again unless named", async () => {
    await seed(["a1", "a2"]);
    expect((await exportProfiles({ dataDir: dir }, new FakeAdmin(), {})).exported).toBe(2);
    // DELETE from infra/DEPLOY.md §5a, then a sync: a1's stamp is null again
    const targets = JSON.parse(await readFile(targetsPath(dir), "utf8")) as EnrichmentTarget[];
    await writeJsonAtomic(targetsPath(dir), targets.map((t) => (t.id === "a1" ? { ...t, enrichment: null } : t)));

    const logs: string[] = [];
    const dry = new FakeAdmin();
    expect(await exportProfiles({ dataDir: dir }, dry, { dryRun: true, log: (m) => logs.push(m) })).toMatchObject({ removed: 1, wouldExport: 0 });
    expect((await readState("a1", dir))?.export?.status).toBe("done"); // --dry-run changes nothing

    const next = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, next, { log: (m) => logs.push(m) });
    expect(next.puts).toEqual([]);
    expect(s).toMatchObject({ removed: 1, unchanged: 1, exported: 0 });
    expect((await readState("a1", dir))?.export).toMatchObject({ status: "removed", reason: "server" });
    expect(logs.some((m) => m.includes("не скрейпером") && m.includes("export --ids slug-a1"))).toBe(true);
    expect((await exportProfiles({ dataDir: dir }, new FakeAdmin(), {})).removed).toBe(1);

    const named = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, named, { ids: ["slug-a1"] });
    expect(named.puts).toEqual(["a1"]);
    expect((await readState("a1", dir))?.export?.status).toBe("done");
  });

  it("a never-sent or only-rejected profile with a null stamp is still sent", async () => {
    await seed(["a1", "a2"]);
    const s2 = (await readState("a2", dir))!;
    s2.export = { at: "x", contentHash: "old", status: "failed", errors: ["HTTP 503"] };
    await writeState(s2, dir);
    const admin = new FakeAdmin();
    expect(await exportProfiles({ dataDir: dir }, admin, {})).toMatchObject({ exported: 2, removed: 0 });
    expect(admin.puts).toEqual(["a1", "a2"]);
  });

  it("treats a 404 as already removed and stops on a 401", async () => {
    await seed(["a1", "a2", "a3"]);
    const admin = new FakeAdmin();
    admin.onDelete = (id) => {
      if (id === "a1") throw new AdminApiError(404, "NOT_FOUND", "x");
      if (id === "a2") throw new AdminApiError(401, "UNAUTHORIZED", "x");
    };
    const r = await removeProfiles({ dataDir: dir }, admin, ["a1", "a2", "a3"]);
    expect(r).toMatchObject({ notOnServer: ["a1"], unauthorized: true, removed: [] });
    expect(admin.deletes).toEqual(["a1", "a2"]);
  });
});

describe("export: rejected profiles, targets.json failure, lock", () => {
  it("does not re-send a profile the server rejected until it changes or is named", async () => {
    await seed(["a1", "a2"]);
    const admin = new FakeAdmin();
    admin.onPut = (id) => {
      if (id === "a1") throw new AdminApiError(400, "VALIDATION", "x", [{ field: "images[0].url", message: "погано" }]);
      return result(id);
    };
    await exportProfiles({ dataDir: dir }, admin, {});
    expect((await readState("a1", dir))?.export?.rejectedHash).toBeTruthy();
    const again = new FakeAdmin();
    const s = await exportProfiles({ dataDir: dir }, again, {});
    expect(again.puts).toEqual([]);
    expect(s.rejected).toBe(1);
    const named = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, named, { ids: ["a1"] });
    expect(named.puts).toEqual(["a1"]);
    // a changed profile goes out again
    await seed(["a1"], { a1: { input: (i) => ({ ...i, contentHash: "f".repeat(64) }) } });
    const changed = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, changed, {});
    expect(changed.puts).toEqual(["a1"]);
  });

  it("a body too large is recorded as rejected for that hash and does not count toward the stop after 3 failures", async () => {
    const big = (i: EnrichmentInput): EnrichmentInput => ({ ...i, images: [{ ...i.images[0]!, credit: { ...i.images[0]!.credit, author: "ж".repeat(300_000) } }] });
    await seed(["a1", "a2", "a3", "a4", "a5"], { a1: { input: big }, a2: { input: big }, a3: { input: big } });
    const real = new NashiAdminClient("http://127.0.0.1:9/api", "t", async () => {
      throw new Error("the client must refuse a too-large body before any request");
    });
    const admin = new FakeAdmin();
    admin.onPut = (id, input) => {
      if (id === "a4") throw new AdminApiError(0, "NETWORK", "немає відповіді");
      return id === "a5" ? result(id) : real.putEnrichment(id, input);
    };
    const s = await exportProfiles({ dataDir: dir }, admin, {});
    expect(admin.puts).toEqual(["a1", "a2", "a3", "a4", "a5"]);
    expect(s).toMatchObject({ serverDown: false, failed: 4, exported: 1 });
    expect((await readState("a1", dir))?.export).toMatchObject({ status: "failed", rejectedHash: (await readState("a1", dir))?.export?.contentHash });
    expect((await readState("a1", dir))?.export?.errors[0]).toMatch(/завелике/);
    expect((await readState("a4", dir))?.export?.rejectedHash).toBeUndefined();
    // not sent again until the profile changes or is named
    const again = new FakeAdmin();
    const s2 = await exportProfiles({ dataDir: dir }, again, {});
    expect(again.puts).toEqual(["a4"]);
    expect(s2.rejected).toBe(3);
  });

  it("a 5xx failure is not remembered as a rejection", async () => {
    await seed(["a1"]);
    const admin = new FakeAdmin();
    admin.onPut = () => {
      throw new AdminApiError(503, "HTTP_503", "x");
    };
    await exportProfiles({ dataDir: dir }, admin, {});
    const again = new FakeAdmin();
    await exportProfiles({ dataDir: dir }, again, {});
    expect(again.puts).toEqual(["a1"]);
  });

  it("an updateTargets failure does not mask the original error", async () => {
    await seed(["a1", "a2"]);
    const admin = new FakeAdmin();
    admin.onPut = async (id) => {
      if (id === "a2") {
        await rm(targetsPath(dir));
        await mkdir(targetsPath(dir)); // reading it now fails
        throw new Error("boom");
      }
      return result(id);
    };
    await expect(exportProfiles({ dataDir: dir }, admin, {})).rejects.toThrow("boom");
  });

  it("a second concurrent export or run is refused by the lock", async () => {
    await seed(["a1"]);
    await writeJsonAtomic(join(dir, ".lock"), { pid: process.pid, startedAt: new Date().toISOString(), command: "run" });
    const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("ANTHROPIC_") && !k.startsWith("SCRAPER_") && !k.startsWith("NASHI_")));
    Object.assign(env, { SCRAPER_DATA_DIR: dir, NASHI_ADMIN_API_TOKEN: "t", NASHI_API_BASE: "http://127.0.0.1:9/api" });
    for (const args of [["export"], ["run", "--mode", "direct"], ["remove", "--ids", "a1"]]) {
      const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", join(import.meta.dirname, "..", "src", "cli.ts"), ...args], { env, encoding: "utf8" });
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/Інший запуск скрейпера вже працює/);
    }
    expect((await readState("a1", dir))?.export).toBeUndefined();
  });
});
