import { describe, expect, test } from "vitest";
import {
  fallbackClientKey,
  readLimited,
  readLimitRetrySeconds,
} from "../http/read-limit";
import { limitToolRead, toolReadLimited } from "./read-limit";

const siteMessage =
  "Too many requests in a short time. Try again in 60 seconds.";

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

describe("the tool read limit's key", () => {
  test("is the connecting address for an IPv4 client", async () => {
    const { limit, keys } = fakeLimit();

    await limitToolRead(limit, "203.0.113.7");

    expect(keys).toEqual(["203.0.113.7"]);
  });

  test("groups IPv6 addresses by their /64, as clientLimitKey does", async () => {
    const { limit, keys } = fakeLimit();

    await limitToolRead(limit, "2001:db8:12:34::1");
    await limitToolRead(limit, "2001:db8:12:34:ffff:ffff:ffff:ffff");
    await limitToolRead(limit, "2001:db8:12:35::1");

    expect(keys).toEqual([
      "2001:db8:12:34::/64",
      "2001:db8:12:34::/64",
      "2001:db8:12:35::/64",
    ]);
  });

  test("is the shared fallback key when there is no connecting address", async () => {
    const { limit, keys } = fakeLimit();

    await limitToolRead(limit, undefined);
    await limitToolRead(limit, "  ");

    expect(keys).toEqual([fallbackClientKey, fallbackClientKey]);
  });

  test("checks the limit it is given, once for each call", async () => {
    const browse = fakeLimit();
    const version = fakeLimit();

    await limitToolRead(version.limit, "203.0.113.7");

    expect(version.keys).toHaveLength(1);
    expect(browse.keys).toHaveLength(0);
  });
});

describe("the tool read limit's answer", () => {
  test("is nothing when the limit allows the call", async () => {
    const { limit } = fakeLimit(true);

    expect(await limitToolRead(limit, "203.0.113.7")).toBeUndefined();
  });

  test("is a tool error with the site's message and wait when the limit refuses", async () => {
    const { limit } = fakeLimit(false);

    const refused = await limitToolRead(limit, "203.0.113.7");

    expect(refused).toEqual({
      content: [{ type: "text", text: siteMessage }],
      isError: true,
    });
  });

  test("carries the same message and wait as the site's read-limit answer", () => {
    const [content] = toolReadLimited().content;

    expect(content).toEqual({ type: "text", text: readLimited().message });
    expect(readLimited().message).toBe(siteMessage);
    expect(siteMessage).toContain(`${readLimitRetrySeconds} seconds`);
  });

  test("names no address and no publisher", async () => {
    const { limit } = fakeLimit(false);
    const address = "203.0.113.7";

    const refused = await limitToolRead(limit, address);

    const text = JSON.stringify(refused);
    expect(text).not.toContain(address);
    expect(text).not.toContain("publisher");
    expect(Object.keys(refused ?? {}).sort()).toEqual(["content", "isError"]);
  });
});
