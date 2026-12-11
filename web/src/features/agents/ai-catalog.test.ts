import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { headersFor } from "../../../test/page-headers";
import { SERVER_ADDRESS } from "./agent-setups";

// The AI Catalog at /.well-known/ai-catalog.json (ADR 0016). It is a static file in public/,
// and it points clients to the MCP server's Server Card, which the api's MCP app answers at the
// server's address with /server-card appended.

const publicFolder = new URL("../../../public/", import.meta.url);

const catalogPath = "/.well-known/ai-catalog.json";

const readPublic = (path: string) =>
  readFileSync(new URL(path.replace(/^\//, ""), publicFolder), "utf8");

interface CatalogEntry {
  identifier: string;
  type: string;
  url?: string;
  data?: unknown;
}

interface Catalog {
  specVersion: string;
  entries: CatalogEntry[];
}

const catalog = () => JSON.parse(readPublic(catalogPath)) as Catalog;

test("the catalog parses as JSON, with a specVersion and one entry", () => {
  const parsed = catalog();

  expect(parsed.specVersion).toBe("0.9");
  expect(parsed.entries).toHaveLength(1);
});

test("its one entry points to the Server Card at the server's address", () => {
  const [entry] = catalog().entries;

  expect(entry).toEqual({
    identifier: "urn:air:durables.dev:durables:mcp",
    type: "application/mcp-server-card+json",
    url: "https://durables.dev/mcp/server-card",
  });
  expect(entry?.url).toBe(`${SERVER_ADDRESS}/server-card`);
});

test("its entry carries a url and no inline card, so the card has one source", () => {
  const [entry] = catalog().entries;

  expect(entry).not.toHaveProperty("data");
});

test("the catalog is served as application/ai-catalog+json", () => {
  expect(headersFor(catalogPath)).toEqual({
    "Content-Type": "application/ai-catalog+json",
  });
});

test("every page keeps the site's security headers", () => {
  expect(Object.keys(headersFor("/*"))).toEqual([
    "Content-Security-Policy",
    "X-Content-Type-Options",
    "Referrer-Policy",
    "Permissions-Policy",
  ]);
});
