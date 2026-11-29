import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";
import { connectingAddressHeader, readLimitedType } from "../http/read-limit";
import { createProductionApp } from "../index";
import { seedAccount } from "../storage/seed";
import {
  Storage,
  type Address,
  type VersionDocument,
} from "../storage/storage";
import type { VersionResponse } from "./responses";

// The version read limit (ADR 0006): 30 reads a minute per client, checked before the cache, so
// a cached version still counts. Requests go to the production app with an execution context
// that is waited on, so a version's cache write has finished before the next read. Most tests
// use the real local rate-limit binding. The real binding's period cannot be moved forward, so
// the tests for a period passing and for the order of the checks use a stand-in limiter.

const longCache = "public, max-age=31536000, immutable";
const versionLimit = 30;

const storage = () => new Storage(env.DB, env.DOCUMENTS);

const document: VersionDocument = {
  code: "import stripe\n",
  facts: {
    sdk: "Python",
    activity: { name: "charge_card", line: 7 },
    input: "ChargeRequest",
    output: "ChargeResult",
    runsAs: "async",
    nonRetryableErrors: [],
    configurationRead: [],
    dependencies: [{ name: "stripe", line: 2 }],
    heartbeats: [],
  },
  integrations: ["Stripe"],
  snippets: [],
  title: "Charge card",
  description: "Charges a card through Stripe.",
};

/** Publishes a version at a new address, the document first and then the rows (ADR 0005). */
const publish = async (): Promise<Address> => {
  const address: Address = {
    handle: (await seedAccount(env.DB)).handle,
    name: `charge-card-${crypto.randomUUID().slice(0, 8)}`,
    version: "1.0.0",
  };
  await storage().writeVersionDocument(address, document);
  await storage().createListing({
    ...address,
    title: document.title,
    description: document.description,
    sdk: document.facts.sdk,
  });
  return address;
};

const versionPath = ({ handle, name, version }: Address) =>
  `/api/activities/${encodeURIComponent(handle)}/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}`;

/** An IPv4 address no other test uses, so each client starts with a full budget. */
const freshAddress = () => {
  const [a = 0, b = 0, c = 0] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${a}.${b}.${c}`;
};

const from = (address: string) => ({ [connectingAddressHeader]: address });

/** Reads a version, and waits for any cache write the read started. */
const read = async (
  address: Address,
  headers: Record<string, string>,
  bindings: CloudflareBindings = env,
): Promise<Response> => {
  const ctx = createExecutionContext();
  const response = await createProductionApp().request(
    versionPath(address),
    { headers },
    bindings,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
};

/** Reads a version as many times as asked, each answered 200. */
const readMany = async (
  address: Address,
  count: number,
  headers: () => Record<string, string>,
  bindings: CloudflareBindings = env,
) => {
  for (let i = 0; i < count; i++) {
    const response = await read(address, headers(), bindings);
    expect(response.status).toBe(200);
  }
};

/**
 * Publishes a version, reads it once so the cache holds it, then deletes its document. From
 * then on only the cache can answer it with a 200.
 */
const cachedOnly = async (): Promise<{ address: Address; first: Response }> => {
  const address = await publish();
  const first = await read(address, from(freshAddress()));
  expect(first.status).toBe(200);
  await storage().deleteVersionDocument(address);
  return { address, first };
};

/** The read-limit answer: 429, Retry-After 60, and 60 seconds in the body. */
const expectReadLimited = async (response: Response) => {
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("60");
  expect(response.headers.get("Content-Type")).toBe("application/problem+json");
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

/**
 * A stand-in for the version limit binding: 30 reads per key in a period, and a period that
 * the test ends. It records every key it is asked about.
 */
const standInLimiter = () => {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  const limiter: RateLimit = {
    limit: ({ key }) => {
      keys.push(key);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return Promise.resolve({ success: count <= versionLimit });
    },
  };
  return {
    keys,
    endPeriod: () => {
      counts.clear();
    },
    bindings: { ...env, VERSION_LIMIT: limiter } as CloudflareBindings,
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the version read limit", () => {
  test("a read under the limit answers the version with the long-cache header", async () => {
    const address = await publish();

    const response = await read(address, from(freshAddress()));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(longCache);
    expect(await response.json<VersionResponse>()).toMatchObject({
      handle: address.handle,
      name: address.name,
      version: "1.0.0",
      code: document.code,
    });
  });

  test("the 31st read in a minute is refused with the read-limit answer, and another client is not", async () => {
    const address = await publish();
    const client = freshAddress();
    await readMany(address, versionLimit, () => from(client));

    await expectReadLimited(await read(address, from(client)));

    const other = await read(address, from(freshAddress()));
    expect(other.status).toBe(200);
  });

  test("a signed-in reader is counted by publisher identity, whatever their address", async () => {
    const address = await publish();
    const cookie = await signIn();
    await readMany(address, versionLimit, () => ({
      Cookie: cookie,
      ...from(freshAddress()),
    }));
    const lastAddress = freshAddress();

    await expectReadLimited(
      await read(address, { Cookie: cookie, ...from(lastAddress) }),
    );

    const anonymous = await read(address, from(lastAddress));
    expect(anonymous.status).toBe(200);
  });
});

describe("the version read limit and the cache", () => {
  test("a client under the limit gets a cached version with its existing headers", async () => {
    const { address, first } = await cachedOnly();
    const firstBody = await first.text();

    const cached = await read(address, from(freshAddress()));

    expect(cached.status).toBe(200);
    expect(cached.headers.get("Cache-Control")).toBe(longCache);
    expect(cached.headers.get("Content-Type")).toBe(
      first.headers.get("Content-Type"),
    );
    expect(await cached.text()).toBe(firstBody);
  });

  test("reads answered from the cache count against the limit", async () => {
    const { address } = await cachedOnly();
    const client = freshAddress();
    await readMany(address, versionLimit, () => from(client));

    await expectReadLimited(await read(address, from(client)));
  });

  test("a cached version is refused for a client over its limit", async () => {
    const { address: cached } = await cachedOnly();
    const other = await publish();
    const client = freshAddress();
    await readMany(other, versionLimit, () => from(client));

    await expectReadLimited(await read(cached, from(client)));
  });

  test("a refused read carries no long-cache header", async () => {
    const address = await publish();
    const client = freshAddress();
    await readMany(address, versionLimit, () => from(client));

    const refused = await read(address, from(client));

    expect(refused.status).toBe(429);
    const cacheControl = refused.headers.get("Cache-Control") ?? "";
    expect(cacheControl).not.toContain("immutable");
    expect(cacheControl).not.toContain("max-age=31536000");
  });

  test("a refused read is not stored, so the next client gets the version", async () => {
    const warmUp = await publish();
    const client = freshAddress();
    await readMany(warmUp, versionLimit, () => from(client));
    // Never read before, so the cache holds nothing for it.
    const address = await publish();

    await expectReadLimited(await read(address, from(client)));

    const next = await read(address, from(freshAddress()));
    expect(next.status).toBe(200);
    expect(next.headers.get("Cache-Control")).toBe(longCache);
    expect((await next.json<VersionResponse>()).code).toBe(document.code);
  });
});

describe("the version read limit, with a stand-in limiter", () => {
  test("the limit is checked on every read, including reads the cache answers", async () => {
    const { address } = await cachedOnly();
    const limiter = standInLimiter();
    const client = freshAddress();

    await readMany(address, 3, () => from(client), limiter.bindings);

    expect(limiter.keys).toEqual([client, client, client]);
  });

  test("a refused client is answered normally once its period has passed", async () => {
    const address = await publish();
    const limiter = standInLimiter();
    const client = freshAddress();
    await readMany(address, versionLimit, () => from(client), limiter.bindings);
    await expectReadLimited(
      await read(address, from(client), limiter.bindings),
    );

    limiter.endPeriod();

    const again = await read(address, from(client), limiter.bindings);
    expect(again.status).toBe(200);
    expect(again.headers.get("Cache-Control")).toBe(longCache);
    expect((await again.json<VersionResponse>()).code).toBe(document.code);
  });
});
