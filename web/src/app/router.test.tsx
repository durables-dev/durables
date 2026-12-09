import { matchRoutes } from "react-router";
import { expect, test } from "vitest";
import { pageViewTitle } from "./route-handle";
import { routes } from "./router";

// The fixed title each page's analytics view sends, read from the real route tree. Written out
// here, so a change to a route's title shows up as a failing test.
test.each([
  ["/", "Home"],
  ["/search", "Search"],
  ["/search?q=charge+card&sdk=Python", "Search"],
  ["/contribute", "Contribute"],
  ["/contribute/details", "Contribute"],
  ["/sign-in", "Sign in"],
  ["/sign-in?returnTo=%2Fsearch%3Fq%3Dcharge", "Sign in"],
  ["/sign-in/restore", "Restore account"],
  ["/profile", "Your profile"],
  ["/agents", "Agents"],
  ["/terms", "Terms"],
  ["/privacy", "Privacy"],
  ["/security", "Security"],
  ["/ddieruf/charge-card@1.0.0", "Activity"],
])("%s sends the title %s", (path, title) => {
  const matches = matchRoutes(routes, path);

  expect(matches).not.toBeNull();
  expect(
    pageViewTitle(
      (matches ?? []).map(({ route }) => ({ handle: route.handle as unknown })),
    ),
  ).toBe(title);
});

test("every page route names its fixed title", () => {
  const [frame] = routes;

  for (const route of frame?.children ?? []) {
    expect(
      pageViewTitle([{ handle: route.handle as unknown }]),
      `${route.path ?? "(index)"} has no fixed title`,
    ).not.toBe("Page not found");
  }
});
