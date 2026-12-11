import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import { connectingAddressHeader, readLimitedType } from "../http/read-limit";
import { freshAddress, waitForRoomInWindow } from "../http/read-limit-testing";
import { createProductionApp } from "../index";
import { seedAccount, seedListing, seedVersion } from "../storage/seed";
import type { BrowseResponse, ListingResponse } from "./responses";

// The browse read limit (ADR 0006): 120 requests a minute per client, shared by browse, search
// and the listing read, and checked before the database is read. Requests go to the production
// app. Most tests use the real local rate-limit binding. The test that proves no database read
// happens on a refusal uses a stand-in limiter and a watched database binding.

const browseLimit = 120;
const noStore = "no-store";
const listingCache = "public, max-age=0, s-maxage=60";

interface Listing {
  handle: string;
  name: string;
}

/** A word no other listing holds, so a search for it finds only this test's listing. */
const newWord = () => `zq${crypto.randomUUID().slice(0, 8)}`;

/** Writes a listing with one version, described with the given word. */
const seedActivity = async (word: string = newWord()): Promise<Listing> => {
  const handle = (await seedAccount(env.DB)).handle;
  const name = `charge-card-${crypto.randomUUID().slice(0, 8)}`;
  await seedListing(env.DB, { handle, name });
  await seedVersion(env.DB, {
    handle,
    name,
    version: "1.0.0",
    title: "Charge card",
    sdk: "Python",
    description: `Charges a card through Stripe. ${word}`,
  });
  return { handle, name };
};

const browsePath = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString();
  return params === "" ? "/api/activities" : `/api/activities?${params}`;
};

const searchPath = (word: string) => browsePath({ q: word });

const listingPath = ({ handle, name }: Listing) =>
  `/api/activities/${encodeURIComponent(handle)}/${encodeURIComponent(name)}`;

const from = (address: string) => ({ [connectingAddressHeader]: address });

const read = (
  path: string,
  headers: Record<string, string>,
  bindings: CloudflareBindings = env,
): Promise<Response> =>
  Promise.resolve(createProductionApp().request(path, { headers }, bindings));

/** Makes each read in turn, each answered 200. */
const readEach = async (
  paths: readonly string[],
  headers: () => Record<string, string>,
  bindings: CloudflareBindings = env,
) => {
  for (const path of paths) {
    const response = await read(path, headers(), bindings);
    expect(response.status).toBe(200);
  }
};

const times = (count: number, path: string): string[] =>
  Array.from({ length: count }, () => path);

/** The read-limit answer: 429, Retry-After 60, 60 seconds in the body, and no cache header. */
const expectReadLimited = async (response: Response) => {
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("60");
  expect(response.headers.get("Content-Type")).toBe("application/problem+json");
  expect(response.headers.get("Cache-Control")).toBeNull();
  expect(await response.json()).toMatchObject({
    type: readLimitedType,
    status: 429,
    retryAfter: 60,
  });
};

/** Signs in through the local fake provider as a new publisher, and returns the cookie. */
const signIn = async (): Promise<string> => {
  const response = await exports.default.fetch(
    "http://localhost/api/session/providers/fake",
    {
      method: "POST",
      headers: {
        "Sec-Fetch-Site": "same-origin",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Ada Lovelace",
        providerAccountId: `publisher-${crypto.randomUUID()}`,
      }),
    },
  );
  expect(response.status).toBe(204);
  return (response.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";
};

/** A stand-in for the browse limit binding that refuses every request. */
const refusingLimiter: RateLimit = {
  limit: () => Promise.resolve({ success: false }),
};

/** A stand-in for the browse limit binding that allows every request. */
const allowingLimiter: RateLimit = {
  limit: () => Promise.resolve({ success: true }),
};

/** The D1 methods that read or write the database. */
const queryMethods = new Set(["prepare", "batch", "exec", "withSession"]);

/** The local database, recording each query method the app reaches for. */
const watchedDatabase = () => {
  const queries: string[] = [];
  const database = new Proxy(env.DB, {
    get(target, property) {
      if (typeof property === "string" && queryMethods.has(property)) {
        queries.push(property);
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
  return { database, queries };
};

describe("under the browse read limit", () => {
  beforeEach(waitForRoomInWindow);

  test("browse answers the normal result with no-store", async () => {
    const listing = await seedActivity();

    const response = await read(
      browsePath({ publisher: listing.handle }),
      from(freshAddress()),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(noStore);
    const body = await response.json<BrowseResponse>();
    expect(body.count).toBe(1);
    expect(body.activities).toMatchObject([listing]);
    expect(body.nextCursor).toBeNull();
  });

  test("search answers the normal result with no-store", async () => {
    const word = newWord();
    const listing = await seedActivity(word);

    const response = await read(searchPath(word), from(freshAddress()));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(noStore);
    const body = await response.json<BrowseResponse>();
    expect(body.count).toBe(1);
    expect(body.activities).toMatchObject([listing]);
  });

  test("the listing read answers the normal result with its cache header", async () => {
    const listing = await seedActivity();

    const response = await read(listingPath(listing), from(freshAddress()));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(listingCache);
    expect(await response.json<ListingResponse>()).toMatchObject({
      ...listing,
      versions: [{ version: "1.0.0" }],
    });
  });

  test("a listing that does not exist still answers 404", async () => {
    const response = await read(
      listingPath({ handle: "nobody", name: "nothing-here" }),
      from(freshAddress()),
    );

    expect(response.status).toBe(404);
  });

  test("the 120th browse request in a minute is answered", async () => {
    const client = freshAddress();
    await readEach(times(browseLimit - 1, browsePath()), () => from(client));

    const last = await read(browsePath(), from(client));

    expect(last.status).toBe(200);
    expect(last.headers.get("Cache-Control")).toBe(noStore);
  });
});

describe("over the browse read limit", () => {
  beforeEach(waitForRoomInWindow);

  test("the 121st browse request in a minute is refused with the read-limit answer", async () => {
    const client = freshAddress();
    await readEach(times(browseLimit, browsePath()), () => from(client));

    await expectReadLimited(await read(browsePath(), from(client)));
  });

  test("browse and search requests count against one budget", async () => {
    const word = newWord();
    await seedActivity(word);
    const client = freshAddress();
    await readEach(
      [
        ...times(browseLimit / 2, browsePath()),
        ...times(browseLimit / 2, searchPath(word)),
      ],
      () => from(client),
    );

    await expectReadLimited(await read(searchPath(word), from(client)));
    await expectReadLimited(await read(browsePath(), from(client)));
  });

  test("a client that used its budget on browse and search is refused on the listing read", async () => {
    const word = newWord();
    const listing = await seedActivity(word);
    const client = freshAddress();
    await readEach(
      [
        ...times(browseLimit / 2, browsePath()),
        ...times(browseLimit / 2, searchPath(word)),
      ],
      () => from(client),
    );

    await expectReadLimited(await read(listingPath(listing), from(client)));
  });

  test("a client that used its budget on the listing read is refused on browse", async () => {
    const listing = await seedActivity();
    const client = freshAddress();
    await readEach(times(browseLimit, listingPath(listing)), () =>
      from(client),
    );

    await expectReadLimited(await read(browsePath(), from(client)));
  });

  test("another client is unaffected when one reaches the limit", async () => {
    const listing = await seedActivity();
    const client = freshAddress();
    await readEach(times(browseLimit, browsePath()), () => from(client));
    await expectReadLimited(await read(browsePath(), from(client)));

    const other = freshAddress();
    const browse = await read(browsePath(), from(other));
    const listingRead = await read(listingPath(listing), from(other));

    expect(browse.status).toBe(200);
    expect(browse.headers.get("Cache-Control")).toBe(noStore);
    expect(listingRead.status).toBe(200);
    expect(listingRead.headers.get("Cache-Control")).toBe(listingCache);
  });

  test("a signed-in reader is counted by publisher identity, whatever their address", async () => {
    const cookie = await signIn();
    await readEach(times(browseLimit, browsePath()), () => ({
      Cookie: cookie,
      ...from(freshAddress()),
    }));
    const lastAddress = freshAddress();

    await expectReadLimited(
      await read(browsePath(), { Cookie: cookie, ...from(lastAddress) }),
    );

    const anonymous = await read(browsePath(), from(lastAddress));
    expect(anonymous.status).toBe(200);
  });

  test("a refused listing read carries none of the listing's cache header", async () => {
    const listing = await seedActivity();
    const client = freshAddress();
    await readEach(times(browseLimit, browsePath()), () => from(client));

    const refused = await read(listingPath(listing), from(client));

    expect(refused.status).toBe(429);
    expect(refused.headers.get("Cache-Control")).toBeNull();
  });

  test("a refused browse request carries no cache header", async () => {
    const client = freshAddress();
    await readEach(times(browseLimit, browsePath()), () => from(client));

    const refused = await read(browsePath(), from(client));

    expect(refused.status).toBe(429);
    expect(refused.headers.get("Cache-Control")).toBeNull();
  });
});

describe("the browse read limit and the database", () => {
  test("the watched database records the reads an allowed request makes", async () => {
    const listing = await seedActivity();
    const { database, queries } = watchedDatabase();
    const bindings = {
      ...env,
      DB: database,
      BROWSE_LIMIT: allowingLimiter,
    } as CloudflareBindings;

    const response = await read(
      listingPath(listing),
      from(freshAddress()),
      bindings,
    );

    expect(response.status).toBe(200);
    expect(queries).not.toEqual([]);
  });

  test.each([
    ["browse request", browsePath()],
    ["search request", searchPath("stripe")],
    ["listing read", "/api/activities/someone/something"],
  ])("a refused %s reads nothing from the database", async (_, path) => {
    const { database, queries } = watchedDatabase();
    const bindings = {
      ...env,
      DB: database,
      BROWSE_LIMIT: refusingLimiter,
    } as CloudflareBindings;

    await expectReadLimited(await read(path, from(freshAddress()), bindings));

    expect(queries).toEqual([]);
  });

  test("a refused browse request with an invalid query is refused before it is validated", async () => {
    const bindings = {
      ...env,
      BROWSE_LIMIT: refusingLimiter,
    } as CloudflareBindings;

    await expectReadLimited(
      await read(
        browsePath({ cursor: "not-a-cursor" }),
        from(freshAddress()),
        bindings,
      ),
    );
  });
});
