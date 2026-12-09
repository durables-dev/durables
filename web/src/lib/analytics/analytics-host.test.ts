import { expect, test } from "vitest";
import { isAnalyticsHost } from "./analytics-host";

test("passes durables.dev", () => {
  expect(isAnalyticsHost("durables.dev")).toBe(true);
});

test.each([
  ["localhost", "localhost"],
  ["a workers.dev address", "durables-web.durables.workers.dev"],
  ["a preview address", "3f2a9c1d-durables-web.durables.workers.dev"],
  ["a Pages preview address", "dur-162.durables.pages.dev"],
  ["the loopback address", "127.0.0.1"],
])("fails %s", (_, hostname) => {
  expect(isAnalyticsHost(hostname)).toBe(false);
});

test.each([
  ["a subdomain of durables.dev", "www.durables.dev"],
  ["a preview subdomain of durables.dev", "preview.durables.dev"],
  ["a look-alike that starts with durables.dev", "durables.dev.example.com"],
  ["a look-alike that ends with durables.dev", "notdurables.dev"],
  ["an empty hostname", ""],
])("fails %s", (_, hostname) => {
  expect(isAnalyticsHost(hostname)).toBe(false);
});
