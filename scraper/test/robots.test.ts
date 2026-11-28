import { beforeEach, describe, expect, it } from "vitest";
import { resetPoliteState } from "../src/http/polite.ts";
import { robotsAllows } from "../src/http/robots.ts";

beforeEach(() => resetPoliteState());

function opts(status: number, body: string) {
  let t = 0;
  let url = "";
  return {
    seenUrl: () => url,
    o: {
      now: () => t,
      sleep: async (ms: number) => void (t += ms),
      fetchImpl: (async (u: unknown) => {
        url = String(u);
        return new Response(body, { status });
      }) as typeof fetch,
    },
  };
}

describe("robotsAllows", () => {
  it("Disallow: / for * means false", async () => {
    const { o, seenUrl } = opts(200, "User-agent: *\nDisallow: /\n");
    expect(await robotsAllows("https://band.example/some/page", "/", o)).toBe(false);
    expect(seenUrl()).toBe("https://band.example/robots.txt");
  });

  it("Disallow only for another agent means true", async () => {
    const { o } = opts(200, "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\n");
    expect(await robotsAllows("https://band.example", "/", o)).toBe(true);
  });

  it("a NashiScraper group wins over *", async () => {
    const { o } = opts(200, "User-agent: *\nDisallow: /\n\nUser-agent: NashiScraper\nDisallow:\n");
    expect(await robotsAllows("https://band.example", "/", o)).toBe(true);
    const b = opts(200, "User-agent: *\nDisallow:\n\nUser-agent: nashiscraper\nDisallow: /\n");
    expect(await robotsAllows("https://band.example", "/", b.o)).toBe(false);
  });

  it("missing robots.txt (404) means true", async () => {
    const { o } = opts(404, "");
    expect(await robotsAllows("https://band.example", "/", o)).toBe(true);
  });

  it("a server error means false (cautious)", async () => {
    const { o } = opts(503, "");
    expect(await robotsAllows("https://band.example", "/", o)).toBe(false);
  });

  it("Allow can carve out of Disallow, comments are ignored", async () => {
    const { o } = opts(200, "# hi\nUser-agent: *  # all\nDisallow: /\nAllow: /\n");
    expect(await robotsAllows("https://band.example", "/", o)).toBe(true);
  });
});
