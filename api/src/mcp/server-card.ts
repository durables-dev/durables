import { serverInfo } from "./server";

// The MCP Server Card (SEP-2127, ADR 0016): a static description of the server that a client
// reads before it connects. It follows modelcontextprotocol/experimental-ext-server-card at
// commit 28db12c: `schema.ts` for the fields and `docs/discovery.md` for the address and headers.
// The card names the server and how to reach it. It never lists tools, prompts or resources;
// a client lists those once connected.

/** Where the MCP app answers the card: the server's address with `/server-card` appended. */
export const serverCardPath = "/mcp/server-card";

/** The server's public address, which the card's one remote points to. */
export const mcpServerUrl = "https://durables.dev/mcp";

/** The media type a Server Card is served with. */
export const serverCardMediaType = "application/mcp-server-card+json";

/** The only `$schema` value the reference repository's schema accepts. */
export const serverCardSchemaUrl =
  "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json";

/** One way to connect to the server. The reference repository's `Remote`, as far as we use it. */
export interface ServerCardRemote {
  type: "streamable-http" | "sse";
  url: string;
}

/** The reference repository's `ServerCard`, as far as we use it. */
export interface ServerCard {
  $schema: string;
  name: string;
  version: string;
  description: string;
  remotes: ServerCardRemote[];
}

/**
 * The card. Its version is the one the server reports when a client connects. Its one remote
 * declares no headers and no variables, which is how a card says no sign-in is needed.
 */
export const serverCard: ServerCard = {
  $schema: serverCardSchemaUrl,
  name: "dev.durables/durables",
  version: serverInfo.version,
  description:
    "Find and fetch Temporal activities on Durables. No account needed.",
  remotes: [{ type: "streamable-http", url: mcpServerUrl }],
};

/** The CORS headers `docs/discovery.md` requires on a hosted card, so a browser client can read it. */
export const serverCardCorsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET",
  "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
  "Access-Control-Expose-Headers": "ETag",
} as const;

/** Every header the card's answer carries: the media type, CORS and a one-hour cache. */
export const serverCardHeaders = {
  "Content-Type": serverCardMediaType,
  "Cache-Control": "public, max-age=3600",
  ...serverCardCorsHeaders,
} as const;
