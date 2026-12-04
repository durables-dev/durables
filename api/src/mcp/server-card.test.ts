import { expect, test } from "vitest";
import { serverInfo } from "./server";
import {
  mcpServerUrl,
  serverCard,
  serverCardHeaders,
  serverCardMediaType,
  serverCardSchemaUrl,
} from "./server-card";

// The Server Card's content, checked against the reference repository's `schema.ts`
// (modelcontextprotocol/experimental-ext-server-card at 28db12c).

/** `ServerCard.$schema`'s pattern in the reference schema. */
const schemaPattern =
  /^https:\/\/static\.modelcontextprotocol\.io\/schemas\/v1\/server-card\.schema\.json$/;

/** `ServerCard.name`'s pattern in the reference schema: reverse-DNS with exactly one slash. */
const namePattern = /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/;

/** `Remote.url`'s pattern in the reference schema. */
const remoteUrlPattern =
  /^(https?:\/\/[^\s]+|\{[a-zA-Z_][a-zA-Z0-9_]*\}[^\s]*)$/;

/** The card as a client reads it: serialised and parsed again. */
const parsedCard = () =>
  JSON.parse(JSON.stringify(serverCard)) as Record<string, unknown>;

test("the card survives a round trip through JSON unchanged", () => {
  expect(parsedCard()).toEqual(serverCard);
});

test("its name is dev.durables/durables and its version is the server's", () => {
  expect(serverCard.name).toBe("dev.durables/durables");
  expect(serverCard.version).toBe(serverInfo.version);
});

test("its one remote is the server's streamable HTTP address", () => {
  expect(serverCard.remotes).toHaveLength(1);
  const [remote] = serverCard.remotes;
  expect(remote?.url).toBe("https://durables.dev/mcp");
  expect(remote?.url).toBe(mcpServerUrl);
  expect(remote?.type).toBe("streamable-http");
});

test("its remote declares no headers and no variables, so it needs no sign-in", () => {
  const remotes = parsedCard()["remotes"] as Record<string, unknown>[];

  for (const remote of remotes) {
    expect(Object.keys(remote).sort()).toEqual(["type", "url"]);
    expect(remote).not.toHaveProperty("headers");
    expect(remote).not.toHaveProperty("variables");
  }
});

test("every field the reference schema requires has a valid value", () => {
  const card = parsedCard();

  expect(card["$schema"]).toBe(serverCardSchemaUrl);
  expect(serverCard.$schema).toMatch(schemaPattern);
  expect(serverCard.name).toMatch(namePattern);
  expect(serverCard.name.length).toBeGreaterThanOrEqual(3);
  expect(serverCard.name.length).toBeLessThanOrEqual(200);
  expect(serverCard.version).not.toBe("");
  expect(serverCard.version.length).toBeLessThanOrEqual(255);
  expect(serverCard.description.length).toBeGreaterThanOrEqual(1);
  expect(serverCard.description.length).toBeLessThanOrEqual(100);
  for (const remote of serverCard.remotes) {
    expect(remote.url).toMatch(remoteUrlPattern);
  }
});

test("its description is the agreed sentence", () => {
  expect(serverCard.description).toBe(
    "Find and fetch Temporal activities on Durables. No account needed.",
  );
});

test("it lists no tools, prompts or resources", () => {
  const card = parsedCard();

  expect(card).not.toHaveProperty("tools");
  expect(card).not.toHaveProperty("prompts");
  expect(card).not.toHaveProperty("resources");
  expect(Object.keys(card).sort()).toEqual([
    "$schema",
    "description",
    "name",
    "remotes",
    "version",
  ]);
});

test("its answer carries the media type, the four CORS headers and a one-hour cache", () => {
  expect(serverCardHeaders).toEqual({
    "Content-Type": serverCardMediaType,
    "Cache-Control": "public, max-age=3600",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET",
    "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
    "Access-Control-Expose-Headers": "ETag",
  });
  expect(serverCardMediaType).toBe("application/mcp-server-card+json");
});
