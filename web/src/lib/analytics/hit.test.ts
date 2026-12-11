import { expect, test } from "vitest";
import { hitContextFields, hitParams } from "./hit";

test("an event's parameters are sent as given", () => {
  expect(hitParams({ tile_category: "Payments", count: 2 })).toEqual({
    tile_category: "Payments",
    count: 2,
  });
});

test("a hit with no parameters sends none", () => {
  expect(hitParams(undefined)).toEqual({});
});

test("a user ID, user properties and user data are never sent", () => {
  expect(
    hitParams({
      user_id: "octocat",
      user_properties: "{}",
      user_data: "octocat@example.com",
      tile_category: "Payments",
    }),
  ).toEqual({ tile_category: "Payments" });
});

test("a context sets the page's address, title and referrer", () => {
  expect(
    hitContextFields({
      page_location: "https://durables.dev/agents",
      page_title: "Agents",
      page_referrer: "https://durables.dev/",
    }),
  ).toEqual({
    page_location: "https://durables.dev/agents",
    page_title: "Agents",
    page_referrer: "https://durables.dev/",
  });
});

test("a context sets nothing but the page's address, title and referrer", () => {
  const context = {
    page_title: "Your profile",
    user_id: "octocat",
    user_properties: { handle: "octocat" },
  };

  expect(hitContextFields(context)).toEqual({ page_title: "Your profile" });
});
