import { describe, expect, it } from "vitest";
import { getConfig, loadConfig, resetConfig } from "../src/config.ts";

describe("loadConfig", () => {
  it("applies defaults", () => {
    const c = loadConfig({});
    expect(c).toMatchObject({
      apiBase: "https://nashi.now/api/v2",
      adminToken: null,
      anthropicApiKey: null,
      model: "claude-opus-5-5",
      effort: "medium",
      confirmUsd: 5,
      discogsToken: null,
    });
    expect(c.dataDir.endsWith("/scraper/.data")).toBe(true);
  });

  it("reads values and treats empty strings as unset", () => {
    const c = loadConfig({
      NASHI_API_BASE: "http://localhost:8080/api/v2/",
      NASHI_ADMIN_API_TOKEN: "tok",
      ANTHROPIC_API_KEY: "",
      SCRAPER_CLAUDE_MODEL: "claude-x",
      SCRAPER_CLAUDE_EFFORT: "high",
      SCRAPER_DATA_DIR: "/tmp/data",
      SCRAPER_CONFIRM_USD: "12.5",
      DISCOGS_TOKEN: "d",
    });
    expect(c).toEqual({
      apiBase: "http://localhost:8080/api/v2",
      adminToken: "tok",
      anthropicApiKey: null,
      model: "claude-x",
      effort: "high",
      dataDir: "/tmp/data",
      confirmUsd: 12.5,
      discogsToken: "d",
      youtubeApiKey: null,
    });
  });

  it("explains an invalid SCRAPER_CLAUDE_EFFORT", () => {
    expect(() => loadConfig({ SCRAPER_CLAUDE_EFFORT: "turbo" })).toThrow(/SCRAPER_CLAUDE_EFFORT.*low, medium, high, xhigh, max/);
  });

  it("ignores Claude Code's own CLAUDE_EFFORT and CLAUDE_MODEL", () => {
    const c = loadConfig({ CLAUDE_EFFORT: "xhigh", CLAUDE_MODEL: "claude-x" });
    expect(c.effort).toBe("medium");
    expect(c.model).toBe("claude-opus-5-5");
  });

  it("explains an invalid SCRAPER_CONFIRM_USD", () => {
    expect(() => loadConfig({ SCRAPER_CONFIRM_USD: "abc" })).toThrow(/SCRAPER_CONFIRM_USD/);
  });
});

describe("getConfig", () => {
  it("computes once and reuses the result until reset", () => {
    resetConfig();
    const a = getConfig();
    expect(getConfig()).toBe(a);
    resetConfig();
    expect(getConfig()).not.toBe(a);
  });
});
