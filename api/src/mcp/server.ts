import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker-provider.js";
import type { Storage } from "../storage/storage";
import { getActivity } from "./get-activity";
import { publisherTextWarning } from "./publisher-text";
import { search } from "./search";

// The MCP server for coding agents (ADR 0016). It offers tools only: it declares no prompts and
// no resources. It is stateless, so one server is built for each request and nothing is kept
// between requests.

/** What a tool can reach while it answers one request. */
export interface ToolContext {
  storage: Storage;
  /** The read limit the site's browse and search share, which `search` counts against. */
  browseLimit: RateLimit;
  /** The site's version read limit, which `get_activity` counts against. */
  versionLimit: RateLimit;
  /** The connecting address Cloudflare reports, which the read limits are keyed by. */
  address: string | undefined;
}

/** Registers one tool on the server, with what the tool can reach for this request. */
export type ToolRegistration = (
  server: McpServer,
  context: ToolContext,
) => void;

/** The server's tools. Each tool adds its one registration here. */
export const tools: readonly ToolRegistration[] = [search, getActivity];

/** The name and version the server gives a client when it connects. */
export const serverInfo = { name: "durables", version: "1.0.0" };

/**
 * Builds the server for one request, with the given tools registered. The SDK's default Ajv
 * validator generates code at runtime, which Workers forbid, so the SDK's cfworker validator
 * takes its place (api/CONVENTIONS.md, Dependencies).
 */
export const createServer = (
  context: ToolContext,
  registrations: readonly ToolRegistration[] = tools,
): McpServer => {
  const server = new McpServer(serverInfo, {
    // Declared here so the tool list answers before any tool is registered.
    capabilities: { tools: {} },
    // The warning about publisher-written text, which both tools' descriptions also carry.
    instructions: publisherTextWarning,
    jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
  });
  for (const register of registrations) {
    register(server, context);
  }
  return server;
};
