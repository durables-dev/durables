import { DetailedError } from "hono/client";
import { expect, test } from "vitest";
import { retryQuery } from "./query-retry";

function apiError(status: number, type = "about:blank") {
  return new DetailedError(`${String(status)} Error`, {
    statusCode: status,
    detail: {
      data: { type, title: "Error", status },
      statusText: "Error",
    },
  });
}

test("a read limit's 429 is never tried again", () => {
  expect(
    retryQuery(0, apiError(429, "https://durables.dev/problems/read-limited")),
  ).toBe(false);
});

test("a 429 of any other type is never tried again", () => {
  expect(retryQuery(0, apiError(429))).toBe(false);
  expect(
    retryQuery(
      0,
      apiError(429, "https://durables.dev/problems/publish-limited"),
    ),
  ).toBe(false);
});

test("a 404 is never tried again", () => {
  expect(retryQuery(0, apiError(404))).toBe(false);
});

test("a 401 is never tried again", () => {
  expect(retryQuery(0, apiError(401))).toBe(false);
});

test("a server error is tried again up to three times", () => {
  expect(retryQuery(0, apiError(500))).toBe(true);
  expect(retryQuery(2, apiError(500))).toBe(true);
  expect(retryQuery(3, apiError(500))).toBe(false);
});

test("a network failure is tried again up to three times", () => {
  expect(retryQuery(0, new TypeError("Failed to fetch"))).toBe(true);
  expect(retryQuery(3, new TypeError("Failed to fetch"))).toBe(false);
});
