import { type Context, type ExecutionContext, Hono } from "hono";
import { scheduled } from "./accounts/final-deletion";
import { mcp, mcpPath } from "./mcp/app";
import { serverCardPath } from "./mcp/server-card";

// The Worker both entry points export. It sends /mcp and /mcp/server-card to the MCP app and
// every other request to the API app, and runs the daily final-deletion job. The two apps share
// nothing: a request to either path never passes through the API's middleware, and no other
// request reaches the MCP app.

export interface WorkerEnv {
  Bindings: CloudflareBindings;
}

/**
 * What both entry points export: an app with no typed routes of its own, so neither the MCP app
 * nor this routing reaches AppType, and the scheduled handler.
 */
export type Worker = Hono<WorkerEnv> & { scheduled: typeof scheduled };

/** An app the Worker hands a request to. */
interface RequestHandler {
  fetch(
    request: Request,
    env: CloudflareBindings,
    executionContext?: ExecutionContext,
  ): Response | Promise<Response>;
}

/** The request's execution context. A test that calls an app directly has none. */
const executionContextOf = (
  c: Context<WorkerEnv>,
): ExecutionContext | undefined => {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
};

/** The Worker around the given API app: the production app, or the local entry point's copy. */
export const createWorker = (api: RequestHandler): Worker => {
  const worker = new Hono<WorkerEnv>();
  worker
    .all(mcpPath, (c) => mcp.fetch(c.req.raw, c.env, executionContextOf(c)))
    .all(serverCardPath, (c) =>
      mcp.fetch(c.req.raw, c.env, executionContextOf(c)),
    )
    .all("*", (c) => api.fetch(c.req.raw, c.env, executionContextOf(c)));
  return Object.assign(worker, { scheduled });
};
