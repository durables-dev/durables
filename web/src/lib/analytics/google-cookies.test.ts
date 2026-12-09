import { expect, test } from "vitest";
import { cookieDeletions, googleAnalyticsCookieNames } from "./google-cookies";

test("finds Google Analytics' cookies among others", () => {
  expect(
    googleAnalyticsCookieNames(
      "theme=ink; _ga=GA1.1.123.456; _ga_9EGKQGQGS0=GS2.1.s1; session=abc; _gid=GA1.1.7; _gat_UA-1=1",
    ),
  ).toEqual(["_ga", "_ga_9EGKQGQGS0", "_gid", "_gat_UA-1"]);
});

test("finds nothing when Google Analytics set no cookie", () => {
  expect(googleAnalyticsCookieNames("")).toEqual([]);
  expect(googleAnalyticsCookieNames("session=abc; _gallery=1; ga=2")).toEqual(
    [],
  );
});

test("deletes a cookie for the host alone and for its domain", () => {
  expect(cookieDeletions("_ga", "durables.dev")).toEqual([
    "_ga=; Max-Age=0; Path=/",
    "_ga=; Max-Age=0; Path=/; Domain=durables.dev",
  ]);
});

test("deletes a cookie for every parent domain of a deeper host", () => {
  expect(cookieDeletions("_ga", "www.durables.dev")).toEqual([
    "_ga=; Max-Age=0; Path=/",
    "_ga=; Max-Age=0; Path=/; Domain=www.durables.dev",
    "_ga=; Max-Age=0; Path=/; Domain=durables.dev",
  ]);
});
