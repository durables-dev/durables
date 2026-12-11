import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { clientLimitKey, readLimited } from "../http/read-limit";

// The read limit for tools (ADR 0016). The tools share the site's read limits (ADR 0006), keyed
// by connecting address because the MCP app has no session. A refused call is answered with a
// tool error and not an HTTP 429, so the wait reaches the agent.

/**
 * The tool error for a client that has used up a read limit. It carries the site's message and
 * wait, and names no address and no publisher.
 */
export const toolReadLimited = (): CallToolResult => ({
  content: [{ type: "text", text: readLimited().message }],
  isError: true,
});

/**
 * The read limit, for a tool to call with a rate-limit binding and the request's connecting
 * address. It returns nothing when the call is allowed, and the tool error to answer with when
 * it is refused. A request with no connecting address is limited under the shared fallback key.
 */
export const limitToolRead = async (
  limit: RateLimit,
  address: string | undefined,
): Promise<CallToolResult | undefined> => {
  const key = clientLimitKey({ address, session: undefined });
  const { success } = await limit.limit({ key });
  return success ? undefined : toolReadLimited();
};
