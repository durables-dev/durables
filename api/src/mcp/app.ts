import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Hono } from "hono";
import { requestId, type RequestIdVariables } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { connectingAddressHeader } from "../http/read-limit";
import type { Storage } from "../storage/storage";
import { createStorage } from "../storage/storage-middleware";
import { createServer, tools, type ToolRegistration } from "./server";

// The MCP app (ADR 0016): its own Hono app, apart from the API app. It has a request ID, security
// headers, storage and the read limits. It has no origin check and no session or cookie sign-in,
// and it is not part of AppType. The Worker sends /mcp here (src/worker.ts).

/** The one path the MCP app answers. run_worker_first in wrangler.toml lists it. */
export const mcpPath = "/mcp";

/** The bindings and per-request values the MCP app's handler and middleware see. */
export interface McpEnv {
  Bindings: CloudflareBindings;
  Variables: RequestIdVariables & {
    storage: Storage;
    /** The read limit `search` counts against (ADR 0006). */
    browseLimit: RateLimit;
    /** The read limit `get_activity` counts against (ADR 0006). */
    versionLimit: RateLimit;
  };
}

/** JSON-RPC's code for a failure inside the server. */
const internalErrorCode = -32603;

/**
 * The MCP app, offering the given tools. Each request gets a new server and a new stateless
 * transport, with no session ID. An answer is one JSON body, because no tool streams.
 */
export const createMcpApp = (
  registrations: readonly ToolRegistration[] = tools,
) =>
  new Hono<McpEnv>()
    .use(
      requestId({
        headerName: "",
        generator: (c) => c.req.header("cf-ray") ?? crypto.randomUUID(),
      }),
    )
    .use(secureHeaders())
    .use(async (c, next) => {
      c.set("storage", createStorage(c.env));
      c.set("browseLimit", c.env.BROWSE_LIMIT);
      c.set("versionLimit", c.env.VERSION_LIMIT);
      await next();
    })
    .all(mcpPath, async (c) => {
      const server = createServer(
        {
          storage: c.var.storage,
          browseLimit: c.var.browseLimit,
          versionLimit: c.var.versionLimit,
          address: c.req.header(connectingAddressHeader),
        },
        registrations,
      );
      const transport = new WebStandardStreamableHTTPServerTransport({
        enableJsonResponse: true,
      });
      await server.connect(transport);
      return transport.handleRequest(c.req.raw);
    })
    .onError((error, c) => {
      console.error({
        message: "Unexpected error",
        requestId: c.var.requestId,
        error: { name: error.name, message: error.message, stack: error.stack },
      });
      return c.json(
        {
          jsonrpc: "2.0",
          error: { code: internalErrorCode, message: "Internal error" },
          id: null,
        },
        500,
      );
    });

/** The MCP app the Worker serves. */
export const mcp = createMcpApp();
