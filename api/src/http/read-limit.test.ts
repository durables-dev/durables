import { Hono } from "hono";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { AppEnv } from "../app-env";
import type { SessionIdentity } from "../auth/auth";
import { auth } from "../auth/auth-middleware";
import type { Storage } from "../storage/storage";
import { onError } from "./error-handlers";
import { problemContentType, ProblemError } from "./problem";
import { publisherLimitKey } from "./rate-limits";
import {
  addressLimitKey,
  clientLimitKey,
  connectingAddressHeader,
  fallbackClientKey,
  limitRead,
  readLimited,
  readLimitedType,
} from "./read-limit";

const signingKey = "unit-test-signing-key";

const identity: SessionIdentity = {
  provider: "github",
  providerAccountId: "1234",
  name: "Ada Lovelace",
};

/** A rate limit that records every key it is asked about and answers `success`. */
const fakeLimit = (success = true) => {
  const keys: string[] = [];
  const limit: RateLimit = {
    limit: ({ key }) => {
      keys.push(key);
      return Promise.resolve({ success });
    },
  };
  return { limit, keys };
};

/** A storage that fails the test on any use, so a read of the database cannot go unnoticed. */
const storageThatMustNotBeRead = new Proxy({} as Storage, {
  get: (_target, property) => {
    throw new Error(`The database was read: storage.${String(property)}`);
  },
});

// A bare app around the auth middleware. /start signs in; /read stands in for a read route that
// calls the helper with the given binding.
const readApp = (limit: RateLimit) =>
  new Hono<AppEnv>()
    .use(auth())
    .use(async (c, next) => {
      c.set("storage", storageThatMustNotBeRead);
      await next();
    })
    .post("/start", async (c) => {
      await c.var.auth.start(identity);
      return c.body(null, 204);
    })
    .get("/read", async (c) => {
      await limitRead(limit, c);
      return c.json({ ok: true });
    })
    .onError(onError);

const env = {
  SESSION_SIGNING_KEY: signingKey as CloudflareBindings["SESSION_SIGNING_KEY"],
};

const read = (
  limit: RateLimit,
  headers: Record<string, string> = {},
  bindings: Partial<CloudflareBindings> = env,
) => Promise.resolve(readApp(limit).request("/read", { headers }, bindings));

const signIn = async (): Promise<string> => {
  const response = await readApp(fakeLimit().limit).request(
    "/start",
    { method: "POST" },
    env,
  );
  expect(response.status).toBe(204);
  return (response.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("addressLimitKey", () => {
  test("uses an IPv4 address as it is", () => {
    expect(addressLimitKey("203.0.113.7")).toBe("203.0.113.7");
  });

  test("keys an IPv6 address by its /64 prefix", () => {
    expect(addressLimitKey("2001:db8:85a3:8d3:1319:8a2e:370:7348")).toBe(
      "2001:db8:85a3:8d3::/64",
    );
  });

  test("gives two addresses in one /64 the same key", () => {
    expect(addressLimitKey("2001:db8:1:2::1")).toBe(
      addressLimitKey("2001:db8:1:2:ffff:ffff:ffff:fffe"),
    );
  });

  test("gives two addresses in different /64s different keys", () => {
    expect(addressLimitKey("2001:db8:1:2::1")).not.toBe(
      addressLimitKey("2001:db8:1:3::1"),
    );
  });

  test.each([
    ["a compressed form", "2001:db8::1", "2001:db8:0:0::/64"],
    ["leading zeros", "2001:0db8:0000:0001::1", "2001:db8:0:1::/64"],
    ["upper case", "2001:DB8:A::1", "2001:db8:a:0::/64"],
    ["a compressed prefix", "::1", "0:0:0:0::/64"],
    ["a zone", "fe80::1%eth0", "fe80:0:0:0::/64"],
    ["an IPv4 tail", "64:ff9b::192.0.2.33", "64:ff9b:0:0::/64"],
  ])(
    "writes every spelling of an IPv6 /64 the same way: %s",
    (_case, address, key) => {
      expect(addressLimitKey(address)).toBe(key);
    },
  );

  test("keys an IPv4-mapped IPv6 address by its IPv4 address, not the shared ::ffff prefix", () => {
    expect(addressLimitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(addressLimitKey("::ffff:cb00:7107")).toBe("203.0.113.7");
  });

  test.each(["2001:db8::1::2", "2001:db8:zz::1", "1:2:3:4:5:6:7:8:9"])(
    "uses an IPv6 value that does not parse as it is: %s",
    (address) => {
      expect(addressLimitKey(address)).toBe(address);
    },
  );
});

describe("clientLimitKey", () => {
  test("keys an anonymous reader by the connecting address", () => {
    expect(clientLimitKey({ address: "203.0.113.7", session: undefined })).toBe(
      "203.0.113.7",
    );
  });

  test("keys an anonymous IPv6 reader by the /64", () => {
    expect(
      clientLimitKey({ address: "2001:db8:1:2::9", session: undefined }),
    ).toBe("2001:db8:1:2::/64");
  });

  test("keys a signed-in reader by publisher identity, whatever their address", () => {
    expect(clientLimitKey({ address: "203.0.113.7", session: identity })).toBe(
      publisherLimitKey(identity),
    );
  });

  test.each([undefined, "", "  "])(
    "uses the shared fallback key with no connecting address: %j",
    (address) => {
      expect(clientLimitKey({ address, session: undefined })).toBe(
        fallbackClientKey,
      );
    },
  );

  test("never gives the fallback key to an address or a publisher", () => {
    expect(fallbackClientKey).not.toContain(".");
    expect(fallbackClientKey).not.toContain(":");
    expect(publisherLimitKey(identity)).toContain(":");
  });
});

describe("readLimited", () => {
  test("is a 429 with the read-limit type and 60 seconds in the body", () => {
    const error = readLimited();

    expect(error).toBeInstanceOf(ProblemError);
    expect(error.problem).toMatchObject({
      type: readLimitedType,
      status: 429,
      retryAfter: 60,
    });
  });

  test("carries Retry-After: 60", () => {
    expect(readLimited().headers).toEqual({ "Retry-After": "60" });
  });
});

describe("limitRead", () => {
  test("checks an anonymous request under its connecting address", async () => {
    const { limit, keys } = fakeLimit();

    const response = await read(limit, {
      [connectingAddressHeader]: "203.0.113.7",
    });

    expect(response.status).toBe(200);
    expect(keys).toEqual(["203.0.113.7"]);
  });

  test("counts two anonymous IPv6 requests from one /64 against one budget", async () => {
    const { limit, keys } = fakeLimit();

    await read(limit, { [connectingAddressHeader]: "2001:db8:1:2::1" });
    await read(limit, { [connectingAddressHeader]: "2001:db8:1:2:a:b:c:d" });

    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  test("keys a valid session by publisher identity, with no database read", async () => {
    const cookie = await signIn();
    const { limit, keys } = fakeLimit();

    const response = await read(limit, {
      Cookie: cookie,
      [connectingAddressHeader]: "203.0.113.7",
    });

    // storageThatMustNotBeRead fails the request with a 500 if the database is read.
    expect(response.status).toBe(200);
    expect(keys).toEqual([publisherLimitKey(identity)]);
  });

  test("keys a tampered session cookie by the connecting address", async () => {
    const cookie = await signIn();
    const { limit, keys } = fakeLimit();

    await read(limit, {
      Cookie: `${cookie}x`,
      [connectingAddressHeader]: "203.0.113.7",
    });

    expect(keys).toEqual(["203.0.113.7"]);
  });

  test("keys an expired session cookie by the connecting address", async () => {
    const cookie = await signIn();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 31 * 24 * 60 * 60 * 1000);
    const { limit, keys } = fakeLimit();

    await read(limit, {
      Cookie: cookie,
      [connectingAddressHeader]: "203.0.113.7",
    });

    expect(keys).toEqual(["203.0.113.7"]);
  });

  test("keys a session cookie by address when the signing key is missing, and still limits", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cookie = await signIn();
    const { limit, keys } = fakeLimit(false);

    const response = await read(
      limit,
      { Cookie: cookie, [connectingAddressHeader]: "203.0.113.7" },
      {},
    );

    expect(keys).toEqual(["203.0.113.7"]);
    expect(response.status).toBe(429);
  });

  test("uses the shared fallback key with no CF-Connecting-IP, and still limits", async () => {
    const { limit, keys } = fakeLimit(false);

    const response = await read(limit);

    expect(keys).toEqual([fallbackClientKey]);
    expect(response.status).toBe(429);
  });

  test("answers a refused check with the read-limit problem, Retry-After: 60 and 60 in the body", async () => {
    const { limit } = fakeLimit(false);

    const response = await read(limit, {
      [connectingAddressHeader]: "203.0.113.7",
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Content-Type")).toBe(problemContentType);
    expect(await response.json()).toMatchObject({
      type: readLimitedType,
      status: 429,
      retryAfter: 60,
    });
  });

  test("returns without raising when the check is allowed", async () => {
    const { limit } = fakeLimit(true);

    await expect(
      limitRead(limit, {
        req: { header: () => "203.0.113.7" },
        var: { auth: { session: () => Promise.resolve(undefined) } },
      }),
    ).resolves.toBeUndefined();
  });

  test("lets an unexpected failure reading the session through", async () => {
    const { limit, keys } = fakeLimit();

    await expect(
      limitRead(limit, {
        req: { header: () => "203.0.113.7" },
        var: {
          auth: { session: () => Promise.reject(new Error("unexpected")) },
        },
      }),
    ).rejects.toThrow("unexpected");
    expect(keys).toEqual([]);
  });
});
