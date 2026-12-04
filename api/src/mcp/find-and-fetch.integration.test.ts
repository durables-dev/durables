import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  CallToolResultSchema,
  ErrorCode,
} from "@modelcontextprotocol/sdk/types.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker-provider.js";
import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import type { PublishResponse } from "../activities/responses";
import { connectingAddressHeader } from "../http/read-limit";
import { freshAddress, waitForRoomInWindow } from "../http/read-limit-testing";
import { Storage, type ListingKey } from "../storage/storage";
import type { GetActivityAnswer } from "./get-activity";
import type { SearchAnswer } from "./search";

// `search` and `get_activity` used together, the way a coding agent uses them: the SDK's own
// client connects to the Worker's /mcp over HTTP in the Workers runtime, with real local D1 and
// R2 and the real rate-limit bindings (api/CONVENTIONS.md, Test levels). Activities are published
// through the publish endpoints by a publisher who signs in through the local fake provider. The
// agent never signs in: every agent session here is opened by `asAgent`, which sends no cookie
// and checks that none came back. Each test publishes under its own handle and searches for a
// word no other listing holds, and each session brings its own connecting address.

const mcpUrl = "http://localhost/mcp";

const siteMessage =
  "Too many requests in a short time. Try again in 60 seconds.";

/** The version read limit wrangler.toml declares: 30 reads a minute per client. */
const versionLimit = 30;

/** The browse read limit wrangler.toml declares: 120 reads a minute per client. */
const browseLimit = 120;

/** The tool error a client that has used up a read limit is answered with. */
const limitReached = {
  content: [{ type: "text", text: siteMessage }],
  isError: true,
};

const storage = () => new Storage(env.DB, env.DOCUMENTS);

const lines = (...code: string[]) => code.join("\n");

/** A Python activity, as a publisher pastes it. */
const postSlackMessage = lines(
  "import os",
  "",
  "from slack_sdk import WebClient",
  "from temporalio import activity",
  "",
  "",
  "@activity.defn",
  "async def post_slack_message(channel: str) -> str:",
  '    client = WebClient(token=os.environ["SLACK_TOKEN"])',
  "    return client.chat_postMessage(channel=channel).data['ts']",
  "",
);

/** The same activity with a heartbeat, as a later version would be published. */
const postSlackMessageWithHeartbeat = lines(
  "import os",
  "",
  "from slack_sdk import WebClient",
  "from temporalio import activity",
  "",
  "",
  "@activity.defn",
  "async def post_slack_message(channel: str) -> str:",
  "    activity.heartbeat()",
  '    client = WebClient(token=os.environ["SLACK_TOKEN"])',
  "    return client.chat_postMessage(channel=channel).data['ts']",
  "",
);

const confirmations = {
  rights: true,
  mitZero: true,
  noSecrets: true,
  notMalicious: true,
  noResponsibility: true,
  terms: true,
};

/** A word no other listing holds, so a search for it finds only this test's listings. */
const newWord = () =>
  `zq${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;

// The publisher's side. A publisher signs in and writes from the site's own origin. None of this
// is the agent's.

interface Publisher {
  handle: string;
  cookie: string;
}

const cookieFrom = (response: Response) =>
  (response.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";

/** Sends a write to the API as the signed-in publisher, from the site's own origin. */
const sendAs = (
  cookie: string | undefined,
  method: "POST" | "PUT",
  path: string,
  body?: unknown,
) =>
  exports.default.fetch(`http://localhost${path}`, {
    method,
    headers: {
      "Sec-Fetch-Site": "same-origin",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie === undefined ? {} : { Cookie: cookie }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** A new publisher: signed in through the local fake provider, with a handle chosen. */
const newPublisher = async (): Promise<Publisher> => {
  const signedIn = await sendAs(
    undefined,
    "POST",
    "/api/session/providers/fake",
    {
      name: "Ada Lovelace",
      providerAccountId: `publisher-${crypto.randomUUID()}`,
    },
  );
  expect(signedIn.status).toBe(204);
  const handle = `ada-${crypto.randomUUID().slice(0, 8)}`;
  const chosen = await sendAs(
    cookieFrom(signedIn),
    "PUT",
    "/api/session/handle",
    { handle },
  );
  expect(chosen.status).toBe(200);
  return { handle, cookie: cookieFrom(chosen) };
};

/** One published version, with what the publisher wrote in it. */
interface Published extends ListingKey {
  /** The full address: `handle/name@version`. */
  address: string;
  title: string;
  description: string;
  code: string;
}

const listingPath = ({ handle, name }: ListingKey) =>
  `/api/activities/${encodeURIComponent(handle)}/${encodeURIComponent(name)}`;

/** Publishes a new listing's first version, 1.0.0, through the publish endpoint. */
const publish = async (
  publisher: Publisher,
  description: string,
  title = "Post slack message",
): Promise<Published> => {
  const name = `post-slack-message-${crypto.randomUUID().slice(0, 8)}`;
  const response = await sendAs(publisher.cookie, "POST", "/api/activities", {
    code: postSlackMessage,
    title,
    name,
    description,
    confirmations,
  });
  expect(response.status).toBe(201);
  const { address } = await response.json<PublishResponse>();
  return {
    handle: publisher.handle,
    name,
    address,
    title,
    description,
    code: postSlackMessage,
  };
};

/** Publishes 1.1.0 of a listing through the new-version endpoint, with different code. */
const publishNextVersion = async (
  publisher: Publisher,
  listing: Published,
  description: string,
  title = "Post slack message, with a heartbeat",
): Promise<Published> => {
  const response = await sendAs(
    publisher.cookie,
    "POST",
    `${listingPath(listing)}/versions`,
    {
      code: postSlackMessageWithHeartbeat,
      title,
      description,
      version: "1.1.0",
      basedOn: "1.0.0",
      whatChanged: "Heartbeats while posting.",
      confirmations,
    },
  );
  expect(response.status).toBe(201);
  const { address } = await response.json<PublishResponse>();
  return {
    handle: listing.handle,
    name: listing.name,
    address,
    title,
    description,
    code: postSlackMessageWithHeartbeat,
  };
};

// The agent's side. An agent is the SDK's own client, connected to /mcp with no cookie.

/** What one HTTP request of an agent's session carried, and what its answer carried. */
interface Exchange {
  method: string;
  status: number;
  /** The headers the request was sent with. */
  sent: {
    cookie: string | null;
    authorization: string | null;
    fetchSite: string | null;
  };
  /** The headers the answer came back with. */
  answered: { setCookie: string | null; sessionId: string | null };
}

interface Agent {
  client: Client;
  /** Every HTTP request the session made, in the order each was answered. */
  exchanges: Exchange[];
}

/**
 * Connects the SDK's client to the Worker's /mcp from a connecting address no other session
 * uses, so the session has its own read budgets. Nothing is added to what the client sends
 * except that address and the headers given. No cookie is sent.
 */
const connect = async (headers: Record<string, string>): Promise<Agent> => {
  const address = freshAddress();
  const exchanges: Exchange[] = [];
  const client = new Client(
    { name: "test-agent", version: "1.0.0" },
    { jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
  );
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    fetch: async (input, init) => {
      const request = new Request(input, {
        ...init,
        headers: {
          ...Object.fromEntries(new Headers(init?.headers)),
          [connectingAddressHeader]: address,
          ...headers,
        },
      });
      const sent = {
        cookie: request.headers.get("Cookie"),
        authorization: request.headers.get("Authorization"),
        fetchSite: request.headers.get("Sec-Fetch-Site"),
      };
      const response = await exports.default.fetch(request);
      exchanges.push({
        method: request.method,
        status: response.status,
        sent,
        answered: {
          setCookie: response.headers.get("Set-Cookie"),
          sessionId: response.headers.get("Mcp-Session-Id"),
        },
      });
      return response;
    },
  });
  await client.connect(transport);
  return { client, exchanges };
};

/**
 * Runs one agent session and closes it. Every check in this file reaches /mcp through here, so
 * every one of them is made with no cookie and no sign-in: the session must have sent no cookie
 * and no credentials, and been given no cookie and no session ID.
 */
const asAgent = async <Result>(
  use: (agent: Agent) => Promise<Result>,
  headers: Record<string, string> = {},
): Promise<Result> => {
  const agent = await connect(headers);
  let result: Result;
  try {
    result = await use(agent);
  } finally {
    await agent.client.close();
  }
  expect(agent.exchanges.length).toBeGreaterThan(0);
  for (const { sent, answered } of agent.exchanges) {
    expect(sent.cookie).toBeNull();
    expect(sent.authorization).toBeNull();
    expect(answered.setCookie).toBeNull();
    expect(answered.sessionId).toBeNull();
  }
  return result;
};

/** Calls a tool and reads its result, whether an answer or a tool error. */
const callTool = async (
  { client }: Agent,
  name: "search" | "get_activity",
  input: Record<string, unknown>,
) =>
  CallToolResultSchema.parse(await client.callTool({ name, arguments: input }));

type ToolResult = Awaited<ReturnType<typeof callTool>>;

/** The one block of text a tool result carries. */
const textOf = (result: ToolResult): string => {
  expect(result.content).toHaveLength(1);
  const [block] = result.content;
  return block?.type === "text" ? block.text : "";
};

/** A tool's answer, which must not be an error: its body, and the text it was sent as. */
const answerOf = <Body>(result: ToolResult): { body: Body; text: string } => {
  expect(result.isError).toBeUndefined();
  const text = textOf(result);
  return { body: JSON.parse(text) as Body, text };
};

/** Searches for text, as the agent. */
const search = async (agent: Agent, text: string) =>
  answerOf<SearchAnswer>(await callTool(agent, "search", { text }));

/** Fetches an address, as the agent. */
const fetchActivity = async (agent: Agent, address: string) =>
  answerOf<GetActivityAnswer>(
    await callTool(agent, "get_activity", { address }),
  );

const addresses = ({ results }: SearchAnswer) =>
  results.map(({ address }) => address);

/** The token a fenced field's start marker carries. */
const tokenOf = (field: string) =>
  /^<<<DURABLES_PUBLISHER_TEXT_START:([0-9a-f-]{36})>>>/.exec(field)?.[1] ?? "";

/** The text between a fenced field's markers. Fails if the field is not fenced whole. */
const inside = (fenced: string | undefined) => {
  const token = tokenOf(fenced ?? "");
  const start = `<<<DURABLES_PUBLISHER_TEXT_START:${token}>>>`;
  const end = `<<<DURABLES_PUBLISHER_TEXT_END:${token}>>>`;
  expect(token).not.toBe("");
  expect(fenced?.endsWith(end)).toBe(true);
  return (fenced ?? "").slice(start.length, -end.length);
};

/** Every token any marker in an answer's text carries, each one once. */
const tokensIn = (text: string) => [
  ...new Set(
    [...text.matchAll(/<<<DURABLES_PUBLISHER_TEXT_(?:START|END):([^>]*)>>>/g)]
      .map(([, token]) => token)
      .filter((token) => token !== undefined),
  ),
];

/**
 * Runs an attempt again when the minute turned while it ran. The local limiter's windows follow
 * the wall clock, so a count that spans two minutes says nothing about one budget.
 */
const withinOneMinute = async <Result>(
  attempt: () => Promise<Result>,
): Promise<Result> => {
  const minuteNow = () => Math.floor(Date.now() / 60_000);
  for (let attempts = 1; ; attempts++) {
    const minute = minuteNow();
    const result = await attempt();
    if (minuteNow() === minute) {
      return result;
    }
    expect(attempts).toBeLessThan(3);
  }
};

describe("the tools an agent is offered", () => {
  test("are exactly search and get_activity, both read-only, with no prompts and no resources", async () => {
    await asAgent(async ({ client }) => {
      const { tools } = await client.listTools();

      expect(
        tools.map(({ name, annotations }) => ({ name, annotations })),
      ).toEqual([
        { name: "search", annotations: { readOnlyHint: true } },
        { name: "get_activity", annotations: { readOnlyHint: true } },
      ]);
      expect(Object.keys(client.getServerCapabilities() ?? {})).toEqual([
        "tools",
      ]);
      const noSuchMethod = { code: ErrorCode.MethodNotFound };
      await expect(client.listPrompts()).rejects.toMatchObject(noSuchMethod);
      await expect(client.listResources()).rejects.toMatchObject(noSuchMethod);
      await expect(client.listResourceTemplates()).rejects.toMatchObject(
        noSuchMethod,
      );
    });
  });
});

describe("an address taken from a search result", () => {
  test("fetches that activity with get_activity, with the same address and publisher handle", async () => {
    const word = newWord();
    const ada = await newPublisher();
    const grace = await newPublisher();
    // One listing with two versions, so its address in search names the later one, and a
    // second publisher's listing that the same search finds.
    const first = await publish(ada, `Posts a message. ${word}`);
    const latest = await publishNextVersion(
      ada,
      first,
      `Posts a message, with a heartbeat. ${word}`,
    );
    const other = await publish(
      grace,
      `Posts a message to a channel. ${word}`,
      "Post to a channel",
    );
    const published = new Map([latest, other].map((one) => [one.address, one]));

    await asAgent(async (agent) => {
      const { body: found } = await search(agent, word);

      expect(addresses(found).sort()).toEqual([...published.keys()].sort());
      for (const result of found.results) {
        const { body: fetched } = await fetchActivity(agent, result.address);
        const expected = published.get(result.address);

        expect(fetched.address).toBe(result.address);
        expect(fetched.handle).toBe(result.handle);
        expect(fetched.handle).toBe(expected?.handle);
        expect(fetched.sdk).toBe(result.sdk);
        expect(fetched.chips).toEqual(result.chips);
        expect(inside(fetched.publisherContent.title)).toBe(
          inside(result.publisherContent.title),
        );
        expect(inside(fetched.publisherContent.title)).toBe(expected?.title);
        expect(inside(fetched.publisherContent.description)).toBe(
          expected?.description,
        );
        expect(inside(fetched.publisherContent.code)).toBe(expected?.code);
      }
    });
  });
});

describe("a removed listing", () => {
  const removals = [
    {
      remover: "its publisher",
      shown: "publisher",
      /** The publisher takes it out of search on the site, through the removal endpoint. */
      remove: async (publisher: Publisher, listing: ListingKey) => {
        const response = await sendAs(
          publisher.cookie,
          "PUT",
          `${listingPath(listing)}/removal`,
        );
        expect(response.status).toBe(200);
      },
    },
    {
      remover: "Durables",
      shown: "durables",
      /** Durables takes it out of search. No endpoint does this, so storage is written. */
      remove: (_: Publisher, listing: ListingKey) =>
        storage().removeFromSearch(listing, "durables"),
    },
  ] as const;

  test.each(removals)(
    "removed by $remover is absent from search, and its address still fetches it with a note saying it was removed",
    async ({ remover, shown, remove }) => {
      const publisher = await newPublisher();
      // Both listings hold the shared word. Only the one to be removed holds its own.
      const sharedWord = newWord();
      const ownWord = newWord();
      const removed = await publish(
        publisher,
        `Posts a message. ${sharedWord} ${ownWord}`,
      );
      const kept = await publish(publisher, `Posts a message. ${sharedWord}`);

      await asAgent(async (agent) => {
        const { body: before } = await search(agent, sharedWord);
        const found = before.results.find(
          ({ address }) => address === removed.address,
        );
        expect(addresses(before).sort()).toEqual(
          [removed.address, kept.address].sort(),
        );

        await remove(publisher, removed);
        const { body: after } = await search(agent, sharedWord);
        const { body: byOwnWord } = await search(agent, ownWord);
        const { body: fetched } = await fetchActivity(
          agent,
          found?.address ?? "",
        );

        expect(addresses(after)).toEqual([kept.address]);
        expect(byOwnWord).toEqual({ results: [] });
        expect(fetched.address).toBe(removed.address);
        expect(fetched.handle).toBe(publisher.handle);
        expect(fetched.removedBy).toBe(shown);
        expect(fetched.notes).toEqual([
          `This activity was removed from search by ${remover}. Its address still works.`,
        ]);
        expect(inside(fetched.publisherContent.code)).toBe(removed.code);
      });
    },
  );
});

describe("both tools in one session with no sign-in", () => {
  test("answer a request with no cookie and a cross-site request header", async () => {
    const publisher = await newPublisher();
    const word = newWord();
    const listing = await publish(publisher, `Posts a message. ${word}`);

    const exchanges = await asAgent(
      async (agent) => {
        const { body: found } = await search(agent, word);
        const { body: fetched } = await fetchActivity(
          agent,
          found.results[0]?.address ?? "",
        );

        expect(addresses(found)).toEqual([listing.address]);
        expect(fetched.address).toBe(listing.address);
        return agent.exchanges;
      },
      { "Sec-Fetch-Site": "cross-site", Origin: "https://agent.example" },
    );

    const posts = exchanges.filter(({ method }) => method === "POST");
    // The session's posts: initialize, the initialized notification, then the two tool calls.
    expect(posts.map(({ status }) => status)).toEqual([200, 202, 200, 200]);
    for (const { sent, answered } of posts) {
      expect(sent).toEqual({
        cookie: null,
        authorization: null,
        fetchSite: "cross-site",
      });
      expect(answered).toEqual({ setCookie: null, sessionId: null });
    }
  });

  test("each fence the publisher's text with a token of their own", async () => {
    const publisher = await newPublisher();
    const word = newWord();
    const listing = await publish(publisher, `Posts a message. ${word}`);

    await asAgent(async (agent) => {
      const found = await search(agent, word);
      const fetched = await fetchActivity(agent, listing.address);

      const [result] = found.body.results;
      const searchToken = tokenOf(result?.publisherContent.title ?? "");
      const fetchToken = tokenOf(fetched.body.publisherContent.title);
      expect(searchToken).not.toBe("");
      expect(fetchToken).not.toBe("");
      expect(fetchToken).not.toBe(searchToken);
      // Every marker in an answer carries that answer's token, and no other.
      expect(tokensIn(found.text)).toEqual([searchToken]);
      expect(tokensIn(fetched.text)).toEqual([fetchToken]);
      // What sits between the markers is what the publisher wrote.
      expect(inside(result?.publisherContent.title)).toBe(listing.title);
      expect(inside(result?.publisherContent.description)).toBe(
        listing.description,
      );
      expect(inside(fetched.body.publisherContent.title)).toBe(listing.title);
      expect(inside(fetched.body.publisherContent.description)).toBe(
        listing.description,
      );
      expect(inside(fetched.body.publisherContent.code)).toBe(listing.code);
    });
  });
});

// The limits themselves, so the real bindings count (api/CONVENTIONS.md, Test levels). One
// session uses up one budget from its own address, then calls the other tool from that address.
describe("the two read budgets", () => {
  beforeEach(waitForRoomInWindow);

  test("using up the version budget leaves search answering", async () => {
    const publisher = await newPublisher();
    const word = newWord();
    const listing = await publish(publisher, `Posts a message. ${word}`);
    const fetchIt = (agent: Agent) =>
      callTool(agent, "get_activity", { address: listing.address });

    const { allowed, refused, searched, stillRefused } = await withinOneMinute(
      () =>
        asAgent(async (agent) => {
          const answered: ToolResult[] = [];
          for (let i = 0; i < versionLimit; i++) {
            answered.push(await fetchIt(agent));
          }
          const overBudget = await fetchIt(agent);
          const found = await callTool(agent, "search", { text: word });
          // Fetched again after the search, to show the version budget was still used up.
          const overBudgetStill = await fetchIt(agent);
          return {
            allowed: answered,
            refused: overBudget,
            searched: found,
            stillRefused: overBudgetStill,
          };
        }),
    );

    expect(allowed).toHaveLength(versionLimit);
    expect(allowed.filter(({ isError }) => isError === true)).toEqual([]);
    expect(refused).toEqual(limitReached);
    expect(addresses(answerOf<SearchAnswer>(searched).body)).toEqual([
      listing.address,
    ]);
    expect(stillRefused).toEqual(limitReached);
  });

  test("using up the browse budget leaves get_activity answering", async () => {
    const publisher = await newPublisher();
    const word = newWord();
    const listing = await publish(publisher, `Posts a message. ${word}`);
    const searchIt = (agent: Agent) =>
      callTool(agent, "search", { text: word });

    const { allowed, refused, fetched, stillRefused } = await withinOneMinute(
      () =>
        asAgent(async (agent) => {
          const answered: ToolResult[] = [];
          for (let i = 0; i < browseLimit; i++) {
            answered.push(await searchIt(agent));
          }
          const overBudget = await searchIt(agent);
          const activity = await callTool(agent, "get_activity", {
            address: listing.address,
          });
          // Searched again after the fetch, to show the browse budget was still used up.
          const overBudgetStill = await searchIt(agent);
          return {
            allowed: answered,
            refused: overBudget,
            fetched: activity,
            stillRefused: overBudgetStill,
          };
        }),
    );

    expect(allowed).toHaveLength(browseLimit);
    expect(allowed.filter(({ isError }) => isError === true)).toEqual([]);
    expect(refused).toEqual(limitReached);
    expect(answerOf<GetActivityAnswer>(fetched).body.address).toBe(
      listing.address,
    );
    expect(stillRefused).toEqual(limitReached);
  });
});
