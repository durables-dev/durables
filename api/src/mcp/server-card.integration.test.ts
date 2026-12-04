import { env, exports } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import localWorker from "../dev";
import productionWorker from "../index";
import { serverInfo } from "./server";
import { serverCard } from "./server-card";

// The Server Card at /mcp/server-card (ADR 0016), answered by the MCP app over HTTP in the
// Workers runtime, through the Worker wrangler.toml names and through both entry points.

const cardUrl = "http://localhost/mcp/server-card";

/** The headers docs/discovery.md asks of a hosted card, with the values we send. */
const expectedHeaders = {
  "content-type": "application/mcp-server-card+json",
  "cache-control": "public, max-age=3600",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET",
  "access-control-allow-headers": "Content-Type, If-None-Match",
  "access-control-expose-headers": "ETag",
};

const headersOf = (response: Response, names: readonly string[]) =>
  Object.fromEntries(names.map((name) => [name, response.headers.get(name)]));

describe("GET /mcp/server-card", () => {
  test("answers the card with its media type, a client asking for it as the spec says", async () => {
    const response = await exports.default.fetch(cardUrl, {
      headers: { Accept: "application/mcp-server-card+json" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/mcp-server-card+json",
    );
    expect(await response.json()).toEqual(serverCard);
  });

  test("answers the same card to a client that sends no Accept", async () => {
    const response = await exports.default.fetch(cardUrl);

    expect(response.status).toBe(200);
    const card = await response.json<typeof serverCard>();
    expect(card.name).toBe("dev.durables/durables");
    expect(card.version).toBe(serverInfo.version);
  });

  test("its remote is the server's streamable HTTP address, with no headers and no variables", async () => {
    const response = await exports.default.fetch(cardUrl);
    const card = await response.json<{ remotes: Record<string, unknown>[] }>();

    expect(card.remotes).toEqual([
      { type: "streamable-http", url: "https://durables.dev/mcp" },
    ]);
  });

  test("carries the CORS headers and the one-hour cache, and sets no cookie", async () => {
    const response = await exports.default.fetch(cardUrl);

    expect(headersOf(response, Object.keys(expectedHeaders))).toEqual(
      expectedHeaders,
    );
    expect(response.headers.get("Set-Cookie")).toBeNull();
  });

  test("carries the MCP app's security headers", async () => {
    const response = await exports.default.fetch(cardUrl);

    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  test("answers a HEAD with the same headers and no body", async () => {
    const response = await exports.default.fetch(cardUrl, { method: "HEAD" });

    expect(response.status).toBe(200);
    expect(headersOf(response, Object.keys(expectedHeaders))).toEqual(
      expectedHeaders,
    );
    expect(await response.text()).toBe("");
  });

  test("answers a browser's preflight with the CORS headers", async () => {
    const response = await exports.default.fetch(cardUrl, {
      method: "OPTIONS",
      headers: {
        Origin: "https://agent.example",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "if-none-match",
      },
    });

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("GET");
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe(
      "Content-Type, If-None-Match",
    );
  });

  test("refuses a POST with 405, and never runs the MCP server", async () => {
    const response = await exports.default.fetch(cardUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });

    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD, OPTIONS");
    expect(await response.text()).toBe("");
  });
});

describe.each([
  ["production", productionWorker],
  ["local", localWorker],
])("the %s entry point", (_name, worker) => {
  test("sends /mcp/server-card to the MCP app, not the API app or the site", async () => {
    const response = await worker.request("/mcp/server-card", {}, env);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/mcp-server-card+json",
    );
    expect(await response.json()).toEqual(serverCard);
  });
});
