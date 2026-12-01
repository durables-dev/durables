import { DetailedError } from "hono/client";
import { describe, expect, test } from "vitest";
import { readLimitFrom, refetchUnlessReadLimited } from "./read-limit";

const readLimited = "https://durables.dev/problems/read-limited";

function apiError(status: number, data: unknown) {
  return new DetailedError(`${String(status)} Error`, {
    statusCode: status,
    detail: { data, statusText: "Error" },
  });
}

function readLimitError(extensions: Record<string, unknown>) {
  return apiError(429, {
    type: readLimited,
    title: "Read limit reached",
    status: 429,
    detail: "Too many requests in a short time. Try again in 60 seconds.",
    ...extensions,
  });
}

describe("readLimitFrom", () => {
  test("recognizes the read-limit answer and gives its seconds", () => {
    expect(readLimitFrom(readLimitError({ retryAfter: 42 }))).toEqual({
      seconds: 42,
    });
  });

  test("does not recognize a 429 of another type", () => {
    const publishLimited = apiError(429, {
      type: "https://durables.dev/problems/publish-limited",
      title: "Too many publishes",
      status: 429,
      retryAfter: 42,
    });

    expect(readLimitFrom(publishLimited)).toBeUndefined();
  });

  test("does not recognize a 429 with no Problem Details body", () => {
    expect(readLimitFrom(apiError(429, "Too Many Requests"))).toBeUndefined();
  });

  test("falls back to 60 seconds when the seconds are missing", () => {
    expect(readLimitFrom(readLimitError({}))).toEqual({ seconds: 60 });
  });

  test("falls back to 60 seconds when the seconds are not a number", () => {
    expect(readLimitFrom(readLimitError({ retryAfter: "42" }))).toEqual({
      seconds: 60,
    });
    expect(readLimitFrom(readLimitError({ retryAfter: null }))).toEqual({
      seconds: 60,
    });
  });

  test("falls back to 60 seconds when the seconds are not a usable wait", () => {
    expect(readLimitFrom(readLimitError({ retryAfter: 0 }))).toEqual({
      seconds: 60,
    });
    expect(readLimitFrom(readLimitError({ retryAfter: -5 }))).toEqual({
      seconds: 60,
    });
    expect(readLimitFrom(readLimitError({ retryAfter: 1.5 }))).toEqual({
      seconds: 60,
    });
  });

  test("does not recognize a value that is not an API error", () => {
    expect(readLimitFrom(undefined)).toBeUndefined();
    expect(readLimitFrom(null)).toBeUndefined();
    expect(
      readLimitFrom({ type: readLimited, retryAfter: 42 }),
    ).toBeUndefined();
    expect(readLimitFrom(new TypeError("Failed to fetch"))).toBeUndefined();
  });
});

describe("refetchUnlessReadLimited", () => {
  test("does not refetch while the last answer is a read-limit refusal", () => {
    const error = readLimitError({ retryAfter: 42 });

    expect(refetchUnlessReadLimited({ state: { error } })).toBe(false);
  });

  test("refetches when the last answer was not an error", () => {
    expect(refetchUnlessReadLimited({ state: { error: null } })).toBe(true);
  });

  test("refetches after a 429 of another type", () => {
    const error = apiError(429, {
      type: "https://durables.dev/problems/publish-limited",
      title: "Too many publishes",
      status: 429,
      retryAfter: 42,
    });

    expect(refetchUnlessReadLimited({ state: { error } })).toBe(true);
  });
});
