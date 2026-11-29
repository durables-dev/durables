import { env, exports } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import { createApp } from "../index";
import {
  connectingAddressHeader,
  limitRead,
  readLimitedType,
} from "./read-limit";

// The read limits against the real local rate-limit bindings wrangler.toml declares. No route
// applies them yet, so a bare app around the API foundation stands in for the read routes.
const readApp = () =>
  createApp()
    .get("/browse", async (c) => {
      await limitRead(c.var.browseLimit, c);
      return c.json({ ok: true });
    })
    .get("/version", async (c) => {
      await limitRead(c.var.versionLimit, c);
      return c.json({ ok: true });
    });

const read = (
  path: "/browse" | "/version",
  headers: Record<string, string> = {},
) => Promise.resolve(readApp().request(path, { headers }, env));

/** An IPv4 address no other test uses, so each test starts with a full budget. */
const freshAddress = () => {
  const [a = 0, b = 0, c = 0] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${a}.${b}.${c}`;
};

/** The first four groups of a /64 no other test uses. */
const freshPrefix = () => {
  const [a = 0, b = 0] = crypto.getRandomValues(new Uint16Array(2));
  return `2001:db8:${a.toString(16)}:${b.toString(16)}`;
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

const readMany = async (
  path: "/browse" | "/version",
  count: number,
  headers: () => Record<string, string>,
) => {
  for (let i = 0; i < count; i++) {
    const response = await read(path, headers());
    expect(response.status).toBe(200);
  }
};

describe("the browse read limit", () => {
  test("allows 120 reads a minute from one address and refuses the 121st", async () => {
    const address = freshAddress();
    await readMany("/browse", 120, () => ({
      [connectingAddressHeader]: address,
    }));

    const refused = await read("/browse", {
      [connectingAddressHeader]: address,
    });

    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("60");
    expect(refused.headers.get("Content-Type")).toBe(
      "application/problem+json",
    );
    expect(await refused.json()).toMatchObject({
      type: readLimitedType,
      status: 429,
      retryAfter: 60,
    });
    // Another address has its own budget.
    const other = await read("/browse", {
      [connectingAddressHeader]: freshAddress(),
    });
    expect(other.status).toBe(200);
  });
});

describe("the version read limit", () => {
  test("allows 30 reads a minute from one address and refuses the 31st", async () => {
    const address = freshAddress();
    await readMany("/version", 30, () => ({
      [connectingAddressHeader]: address,
    }));

    const refused = await read("/version", {
      [connectingAddressHeader]: address,
    });

    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("60");
    expect(await refused.json()).toMatchObject({
      type: readLimitedType,
      retryAfter: 60,
    });
  });

  test("is a separate budget from the browse limit", async () => {
    const address = freshAddress();
    await readMany("/version", 30, () => ({
      [connectingAddressHeader]: address,
    }));

    const browse = await read("/browse", {
      [connectingAddressHeader]: address,
    });

    expect(browse.status).toBe(200);
  });

  test("counts IPv6 addresses in one /64 against one budget, and not another /64's", async () => {
    const prefix = freshPrefix();
    let host = 0;
    await readMany("/version", 30, () => ({
      [connectingAddressHeader]: `${prefix}::${(++host).toString(16)}`,
    }));

    const refused = await read("/version", {
      [connectingAddressHeader]: `${prefix}:ffff:ffff:ffff:ffff`,
    });
    const otherPrefix = await read("/version", {
      [connectingAddressHeader]: `${freshPrefix()}::1`,
    });

    expect(refused.status).toBe(429);
    expect(otherPrefix.status).toBe(200);
  });

  test("keys a signed-in reader by publisher identity, whatever their address", async () => {
    const cookie = await signIn();
    const firstAddress = freshAddress();
    await readMany("/version", 30, () => ({
      Cookie: cookie,
      [connectingAddressHeader]: freshAddress(),
    }));

    const refused = await read("/version", {
      Cookie: cookie,
      [connectingAddressHeader]: firstAddress,
    });
    const anonymous = await read("/version", {
      [connectingAddressHeader]: firstAddress,
    });

    expect(refused.status).toBe(429);
    expect(anonymous.status).toBe(200);
  });

  test("keys an invalid session cookie by the connecting address", async () => {
    const cookie = await signIn();
    const address = freshAddress();
    await readMany("/version", 30, () => ({
      Cookie: `${cookie}x`,
      [connectingAddressHeader]: address,
    }));

    const anonymous = await read("/version", {
      [connectingAddressHeader]: address,
    });
    const signedIn = await read("/version", {
      Cookie: cookie,
      [connectingAddressHeader]: address,
    });

    expect(anonymous.status).toBe(429);
    expect(signedIn.status).toBe(200);
  });

  test("still limits requests with no CF-Connecting-IP, under one shared key", async () => {
    // Only this test reads without an address, so the shared key starts with a full budget.
    await readMany("/version", 30, () => ({}));

    const refused = await read("/version");

    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ type: readLimitedType });
  });
});
