import { ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { env, exports } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import localWorker from "./dev";
import productionWorker from "./index";
import { connectingAddressHeader } from "./http/read-limit";
import { freshAddress } from "./http/read-limit-testing";

// The Worker's routing: /mcp goes to the MCP app, and every other request goes to the API app
// as it did before the MCP app existed. Both entry points route the same way.

const toolList = () => ({
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    [connectingAddressHeader]: freshAddress(),
  },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
});

describe.each([
  ["production", productionWorker],
  ["local", localWorker],
])("the %s entry point", (_name, worker) => {
  test("sends /mcp to the MCP app, with no origin check", async () => {
    const response = await worker.request("/mcp", toolList(), env);

    expect(response.status).toBe(200);
    const answer = await response.json<{
      jsonrpc: string;
      id: number;
      result: unknown;
    }>();
    expect(answer).toMatchObject({ jsonrpc: "2.0", id: 1 });
    // Each tool's story adds its own registration.
    const { tools } = ListToolsResultSchema.parse(answer.result);
    expect(tools.map((tool) => tool.name)).toEqual(["search", "get_activity"]);
  });

  test("sends /api/health to the API app, which still answers { ok: true }", async () => {
    const response = await worker.request("/api/health", {}, env);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  test("still refuses a POST to /api with no Sec-Fetch-Site header", async () => {
    const response = await worker.request("/api/health", toolList(), env);

    expect(response.status).toBe(403);
    expect(response.headers.get("Content-Type")).toBe(
      "application/problem+json",
    );
  });

  test("sends a path under /mcp to the API app, which has no such route", async () => {
    const response = await worker.request("/mcp/anything", {}, env);

    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toBe(
      "application/problem+json",
    );
  });

  test("answers a HEAD to the API as before, with no body", async () => {
    const response = await worker.request(
      "/api/health",
      { method: "HEAD" },
      env,
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });
});

describe("the deployed Worker", () => {
  test("answers /mcp and /api/health over HTTP", async () => {
    const mcp = await exports.default.fetch("http://localhost/mcp", toolList());
    const health = await exports.default.fetch("http://localhost/api/health");

    expect(mcp.status).toBe(200);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
  });

  test("still answers the sitemap from the API app", async () => {
    const response = await exports.default.fetch(
      "http://localhost/sitemap.xml",
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("xml");
  });
});
