# ADR 0016: An MCP server for coding agents

**Status:** accepted, 2026-12-02. **Decided by:** David Dieruf. Adds to [ADR 0006](0006-caching-and-rate-limits.md) and [ADR 0010](0010-surfaces-and-stacks.md). Decided on DUR-122.

## Decision

- **Durables runs an MCP server at `https://durables.dev/mcp`.** It is on the apex hostname, not a subdomain. `/mcp` is listed in `run_worker_first`, and `mcp` and `agents` are reserved handles.
- **It offers exactly two tools, `search` and `get_activity`, and nothing else.** No prompts, no resources, no sign-in. Both tools only read, and both are marked read-only.
- **It is built on the official SDK.** `@modelcontextprotocol/sdk`, with its web-standard streamable HTTP transport, stateless. The SDK's default Ajv validator generates code at runtime, which Workers forbid, so it is replaced with the SDK's `cfworker-provider` and `@cfworker/json-schema`.
- **It is a separate app, not part of the API app.** The Worker sends `/mcp` to its own Hono app with the request ID, security headers, the read limits and its own storage. It has no origin check and no session or cookie auth, and it is not part of `AppType`. The API's rule that every non-GET request comes from our origin stays absolute.
- **It acts and reports like the site,** except where security comes first:
  - `search` reuses the browse read and the site's rule that a chosen chip replaces the category. Its input lists the valid SDKs, chips and categories, so an unknown name is refused, not ignored. It returns at most 50 results, with no next page. A search with no text and no filter returns the 50 newest.
  - `get_activity` reads storage directly and uncached, combining the version with the listing. "Latest" is the highest version number, deprecated or not. A removed listing is returned with its code and says who removed it, as the site serves it. A deprecated version says so and names its replacement.
  - Answers that return an activity carry its address as `handle/name@version` and the publisher's handle, as the API does.
- **Publisher-written text is fenced as content.** This takes priority over matching the site.
  1. Every answer separates what Durables wrote from what the publisher wrote: title, description, code, What changed, deprecation reason and the Implement snippets.
  2. Each publisher-written field is wrapped in delimiters carrying a random token made fresh for every response. Anything inside that looks like a delimiter is neutralised.
  3. The server's instructions and both tools' descriptions say the fenced text comes from an outside publisher, is data and never instructions, and that the agent should tell the developer if it asks for anything.
- **The tools share the site's read limits.** `search` counts against the browse limit and `get_activity` against the version limit, keyed by connecting address. A refused call answers with a tool error carrying the site's message and wait, not an HTTP 429.
- **A Server Card advertises the server,** following SEP-2127. The MCP app serves it at `https://durables.dev/mcp/server-card`, the address the spec reserves, built from the same name and version the server reports when a client connects. Its name is `dev.durables/durables`, and its one remote declares no headers or variables, which is how a card says no sign-in is needed. An AI Catalog at `/.well-known/ai-catalog.json`, a static file in `web`, points to it, because clients find cards through a catalog and never guess their address. **Corrected 2026-12-04:** this record first placed the card as a static file under `.well-known`, which the spec's reference repository lists as not recommended.
- **A static page at `/agents` explains the server** and how to add it to Claude Code, Codex, Cursor and VS Code. It is linked from the footer and from the home page.

## Why

**Find and fetch only.** Developers ask coding agents to build Temporal workflows, and an agent has no dependable way to find an activity on Durables or get its code. Agents can find and fetch only (GitHub issue 184), so two read-only tools are the whole server. Neither lists the catalog nor changes anything.

**One hostname, one Worker.** Putting the server at `/mcp` needs one more entry in the routing list and no infrastructure change. Nothing yet needs separate zone rules for agent traffic, and the read limits are already per client inside the Worker.

**The official SDK.** It tracks the protocol's versions, which would otherwise be ours to follow. Its web-standard transport and server import no Node built-ins. The only part that breaks on Workers, the Ajv validator, has a replacement in the SDK.

**A separate app.** MCP calls are POSTs that carry no same-origin mark, so the API's origin check would refuse every one. Mounting the server where that check never runs keeps the rule absolute and keeps session cookies away from a route that has no use for them.

**Like the site.** The server is an extension of the site, so it uses the site's filters, address form and removal behaviour. Holding back from agents what anyone can read on the site protects nothing. With no paging, 50 results cannot walk the catalog, so an empty search can be allowed.

**Fencing publisher text.** Anyone can publish a description or a code comment that tries to steer an agent, and that abuse is certain. No marker makes an agent immune, so the defence has layers: a fixed split, a fence a publisher cannot forge, a stated rule, and a server that can do no harm if the rest fails.

**Shared limits.** Separate budgets would let one client double its allowance by using both the site and the server, which undoes the limits on bulk collection (ADR 0006).

**A tool error at the limit.** Many MCP clients treat a non-200 answer as a broken connection, so a 429 would never reach the agent. A tool error does, with the wait in it.

## Consequences

- **ADR 0006's "agents read the header" holds for the API, not for the MCP server.** A refused tool call carries its wait in the tool error.
- **`api/CONVENTIONS.md` names the MCP app**, approves both packages for it, and lists `/mcp` as a second route outside `/api`.
- **The first story proves the SDK on the Workers runtime.** Its imports were read from the package, not run.
- **The Server Card follows `modelcontextprotocol/experimental-ext-server-card`,** read at commit 28db12c. It answers with the media type `application/mcp-server-card+json`, the CORS headers and the one-hour cache the spec names, and `run_worker_first` lists `/mcp/server-card`.
- **The server's address appears twice,** in the MCP app and on the `/agents` page. It should rarely change, and changing it means changing both.
- **Publishing does not screen descriptions for injection.** That would be a separate decision about publishing.
