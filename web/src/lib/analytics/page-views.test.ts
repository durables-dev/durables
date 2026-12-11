import { describe, expect, test } from "vitest";
import type { AnalyticsHit } from "./hit";
import { createPageViewTracker } from "./page-views";

const home = { address: "https://durables.dev/", title: "Home" };
const agents = { address: "https://durables.dev/agents", title: "Agents" };
const terms = { address: "https://durables.dev/terms", title: "Terms" };

/** A tracker whose views are kept in `sent`, arriving from `referrer`. */
function tracker(referrer = "https://example.com/blog") {
  const sent: AnalyticsHit[] = [];
  return {
    sent,
    views: createPageViewTracker(
      (hit) => sent.push(hit),
      () => referrer,
    ),
  };
}

describe("once the visitor has accepted", () => {
  test("going from home to Agents sends one view with Agents' address and title", () => {
    const { sent, views } = tracker();
    views.show(home, "accepted");
    sent.length = 0;

    views.show(agents, "accepted");

    expect(sent).toEqual([
      {
        event: "page_view",
        context: {
          page_location: "https://durables.dev/agents",
          page_title: "Agents",
          page_referrer: "https://durables.dev/",
        },
      },
    ]);
  });

  test("the same cleaned address as the last one sent sends nothing", () => {
    const { sent, views } = tracker();
    views.show(agents, "accepted");

    views.show(agents, "accepted");
    views.show({ ...agents, title: "Something went wrong" }, "accepted");

    expect(sent).toHaveLength(1);
  });

  test("a different cleaned address sends a view, including a return to an earlier page", () => {
    const { sent, views } = tracker();

    views.show(home, "accepted");
    views.show(agents, "accepted");
    views.show(home, "accepted");

    expect(sent.map((hit) => hit.context?.page_location)).toEqual([
      home.address,
      agents.address,
      home.address,
    ]);
  });

  test("a redirect sends a view of each address", () => {
    const { sent, views } = tracker();
    const profile = {
      address: "https://durables.dev/profile",
      title: "Your profile",
    };
    const restore = {
      address: "https://durables.dev/sign-in/restore",
      title: "Restore account",
    };

    views.show(profile, "accepted");
    views.show(restore, "accepted");

    expect(sent.map((hit) => hit.context)).toEqual([
      expect.objectContaining({
        page_location: profile.address,
        page_title: "Your profile",
      }),
      expect.objectContaining({
        page_location: restore.address,
        page_title: "Restore account",
        page_referrer: profile.address,
      }),
    ]);
  });
});

describe.each(["unset", "declined"] as const)(
  "with the choice %s",
  (choice) => {
    test("moving between pages sends nothing", () => {
      const { sent, views } = tracker();

      views.show(home, choice);
      views.show(agents, choice);

      expect(sent).toEqual([]);
    });
  },
);

test("declining after accepting sends nothing more", () => {
  const { sent, views } = tracker();
  views.show(home, "accepted");

  views.choose("declined");
  views.show(agents, "declined");

  expect(sent).toHaveLength(1);
});

describe("accepting", () => {
  test("sends the current page's view at once", () => {
    const { sent, views } = tracker();
    views.show(home, "unset");
    views.show(agents, "unset");

    views.choose("accepted");

    expect(sent).toEqual([
      {
        event: "page_view",
        context: {
          page_location: agents.address,
          page_title: "Agents",
          page_referrer: "https://example.com/blog",
        },
      },
    ]);
  });

  test("then sends the next page's view when the address changes", () => {
    const { sent, views } = tracker();
    views.show(home, "unset");
    views.choose("accepted");

    views.show(agents, "accepted");

    expect(sent.map((hit) => hit.context?.page_location)).toEqual([
      home.address,
      agents.address,
    ]);
  });

  test("after declining sends the current page's view as a new view", () => {
    const { sent, views } = tracker();
    views.show(home, "declined");

    views.choose("accepted");

    expect(sent).toHaveLength(1);
  });

  test("when the choice is already accepted sends no second view", () => {
    const { sent, views } = tracker();
    views.show(home, "accepted");

    views.choose("accepted");

    expect(sent).toHaveLength(1);
  });

  test("before any page shows sends nothing", () => {
    const { sent, views } = tracker();

    views.choose("accepted");

    expect(sent).toEqual([]);
  });
});

describe("the referrer", () => {
  test("of the first view is the site the visitor came from, and of a later view the previous cleaned address", () => {
    const { sent, views } = tracker("https://news.example.com/");

    views.show(home, "accepted");
    views.show(agents, "accepted");
    views.show(terms, "accepted");

    expect(sent.map((hit) => hit.context?.page_referrer)).toEqual([
      "https://news.example.com/",
      home.address,
      agents.address,
    ]);
  });

  test("of the first view is left out when the visitor came from no site", () => {
    const { sent, views } = tracker("");

    views.show(home, "accepted");

    expect(sent[0]?.context).toEqual({
      page_location: home.address,
      page_title: "Home",
    });
  });
});
