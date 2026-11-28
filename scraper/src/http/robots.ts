import { politeFetch, type PoliteOptions } from "./polite.ts";

const AGENT = "nashiscraper";

interface Rule {
  allow: boolean;
  path: string;
}

function parse(text: string): { specific: Rule[]; wildcard: Rule[]; hasSpecific: boolean } {
  const specific: Rule[] = [];
  const wildcard: Rule[] = [];
  let agents: string[] = [];
  let inRules = false;
  let hasSpecific = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (inRules) {
        agents = [];
        inRules = false;
      }
      agents.push(value.toLowerCase());
      if (value.toLowerCase() === AGENT) hasSpecific = true;
    } else if (key === "allow" || key === "disallow") {
      inRules = true;
      if (value === "") continue; // empty Disallow allows everything; empty Allow is a no-op
      const rule = { allow: key === "allow", path: value };
      if (agents.includes(AGENT)) specific.push(rule);
      else if (agents.includes("*")) wildcard.push(rule);
    }
  }
  return { specific, wildcard, hasSpecific };
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp("^" + body.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""));
  return re.test(path);
}

/** Whether robots.txt of the site allows `path` for NashiScraper (own group first, else `*`). Longest matching rule wins. */
export async function robotsAllows(siteUrl: string, path = "/", opts: PoliteOptions = {}): Promise<boolean> {
  const origin = new URL(siteUrl).origin;
  let res;
  try {
    res = await politeFetch(`${origin}/robots.txt`, { ...opts, accept: "text/plain" });
  } catch {
    return false;
  }
  if (res.status >= 500) return false;
  if (res.status >= 400) return true;
  const { specific, wildcard, hasSpecific } = parse(res.body);
  const rules = hasSpecific ? specific : wildcard;
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!matches(rule.path, path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}
