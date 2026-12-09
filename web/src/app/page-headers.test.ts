import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The headers every page is served with, from public/_headers (ADR 0017). The CSP allows our
// origin and the hosts Google's CSP guide lists for Google Analytics without Ads features.

const headersFile = new URL("../../public/_headers", import.meta.url);

/** The headers `_headers` sets for every page, as Cloudflare reads the file. */
function pageHeaders(): Record<string, string> {
  const lines = readFileSync(headersFile, "utf8").split("\n");
  const headers: Record<string, string> = {};
  let inBlock = false;
  for (const line of lines) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      inBlock = line.trim() === "/*";
      continue;
    }
    if (!inBlock) continue;
    const colon = line.indexOf(":");
    headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return headers;
}

/** The page CSP's directives, each name mapped to its list of sources. */
function policy(): Record<string, string[]> {
  const value = pageHeaders()["Content-Security-Policy"] ?? "";
  const directives: Record<string, string[]> = {};
  for (const directive of value.split(";")) {
    const [name, ...sources] = directive.trim().split(/\s+/);
    if (name !== undefined && name !== "") directives[name] = sources;
  }
  return directives;
}

const googleAnalyticsHosts = new Set([
  "https://www.googletagmanager.com",
  "https://*.google-analytics.com",
  "https://*.google.com",
]);

/** Our own origin, a keyword such as 'none', or a scheme such as data:. */
const isFirstParty = (source: string) =>
  source.startsWith("'") || source === "data:";

test("script-src allows our origin and Google's tag host only", () => {
  expect(policy()["script-src"]).toEqual([
    "'self'",
    "https://www.googletagmanager.com",
  ]);
});

test("connect-src allows our origin and Google Analytics' collection hosts only", () => {
  expect(policy()["connect-src"]).toEqual([
    "'self'",
    "https://www.googletagmanager.com",
    "https://*.google-analytics.com",
    "https://*.google.com",
  ]);
});

test("img-src keeps our origin and data: images, and adds Google Analytics' image hosts", () => {
  expect(policy()["img-src"]).toEqual([
    "'self'",
    "data:",
    "https://www.googletagmanager.com",
    "https://*.google-analytics.com",
  ]);
});

test("no directive allows a third party other than Google Analytics' hosts", () => {
  const thirdParties = Object.values(policy())
    .flat()
    .filter((source) => !isFirstParty(source));

  expect(
    thirdParties.filter((source) => !googleAnalyticsHosts.has(source)),
  ).toEqual([]);
});

test("no directive names a Cloudflare Web Analytics host", () => {
  expect(
    Object.values(policy())
      .flat()
      .filter((source) => source.includes("cloudflareinsights.com")),
  ).toEqual([]);
});

test("script-src allows no inline or eval'd script", () => {
  expect(policy()["script-src"]).not.toContain("'unsafe-inline'");
  expect(policy()["script-src"]).not.toContain("'unsafe-eval'");
});

test("the other directives are unchanged", () => {
  const changed = new Set(["script-src", "connect-src", "img-src"]);
  const others = Object.entries(policy()).filter(
    ([name]) => !changed.has(name),
  );

  expect(Object.fromEntries(others)).toEqual({
    "default-src": ["'self'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "font-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  });
});

test("Referrer-Policy is still no-referrer", () => {
  expect(pageHeaders()["Referrer-Policy"]).toBe("no-referrer");
});

test("the other page headers are unchanged", () => {
  expect(pageHeaders()).toMatchObject({
    "X-Content-Type-Options": "nosniff",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  });
});
