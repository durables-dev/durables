import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requestId, type RequestIdVariables } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { connectingAddressHeader } from "../http/read-limit";
import type { Storage } from "../storage/storage";
import { createStorage } from "../storage/storage-middleware";
import { createServer, tools, type ToolRegistration } from "./server";
import {
  serverCard,
  serverCardCorsHeaders,
  serverCardHeaders,
  serverCardPath,
} from "./server-card";

// The MCP app (ADR 0016): its own Hono app, apart from the API app. It has a request ID, security
// headers, storage and the read limits. It has no origin check and no session or cookie sign-in,
// and it is not part of AppType. The Worker sends /mcp and /mcp/server-card here (src/worker.ts).

/** The server's path. run_worker_first in wrangler.toml lists it, beside the Server Card's. */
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

/**
 * The largest body a POST to /mcp may carry, in bytes: 64 KiB. The one place the limit is set.
 * A tool's input is a few short strings, and an initialize message is a few KiB.
 */
export const MAX_MCP_BODY_BYTES = 64 * 1024;

/** JSON-RPC's code for a failure inside the server. */
const internalErrorCode = -32603;

/** JSON-RPC's code for a request the server will not take as sent. */
const invalidRequestCode = -32600;

/** The code the SDK's transport gives its own HTTP-level refusals, such as its 405. */
const transportErrorCode = -32000;

/** Answers 413 with a JSON-RPC error when a POST body is over the limit, before the transport. */
const mcpBodyLimit = () =>
  bodyLimit({
    maxSize: MAX_MCP_BODY_BYTES,
    onError: (c) =>
      c.json(
        {
          jsonrpc: "2.0",
          error: {
            code: invalidRequestCode,
            message: "Request body too large.",
          },
          id: null,
        },
        413,
      ),
  });

/**
 * The MCP app, offering the given tools. Each POST gets a new server and a new stateless
 * transport, with no session ID. An answer is one JSON body, because no tool streams. Every
 * other method is answered 405 before a transport is built: a stateless server has nothing to
 * send on the stream a GET would open.
 *
 * The app also answers GET /mcp/server-card with the Server Card (ADR 0016), and a browser's
 * preflight for it.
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
    .post(mcpPath, mcpBodyLimit(), async (c) => {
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
    .get(serverCardPath, (c) =>
      c.body(JSON.stringify(serverCard), 200, serverCardHeaders),
    )
    .options(serverCardPath, (c) => c.body(null, 204, serverCardCorsHeaders))
    .all(serverCardPath, (c) =>
      c.body(null, 405, { Allow: "GET, HEAD, OPTIONS" }),
    )
    .all(mcpPath, (c) =>
      c.json(
        {
          jsonrpc: "2.0",
          error: { code: transportErrorCode, message: "Method not allowed." },
          id: null,
        },
        405,
        { Allow: "POST" },
      ),
    )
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
