import { expect, test } from "vitest";
import { signInPagePath } from "../account-paths";
import { cleanedAddress } from "./page-address";

/** The parts of an address, as the router gives them. */
function at(address: string) {
  const { pathname, search, hash } = new URL(address, "https://durables.dev");
  return { pathname, search, hash };
}

test.each([
  ["/", "https://durables.dev/"],
  ["/contribute", "https://durables.dev/contribute"],
  ["/contribute/code", "https://durables.dev/contribute/code"],
  ["/sign-in/restore", "https://durables.dev/sign-in/restore"],
  ["/profile", "https://durables.dev/profile"],
  ["/agents", "https://durables.dev/agents"],
  ["/terms", "https://durables.dev/terms"],
  ["/privacy", "https://durables.dev/privacy"],
  ["/security", "https://durables.dev/security"],
  [
    "/ddieruf/charge-card@1.0.0",
    "https://durables.dev/ddieruf/charge-card@1.0.0",
  ],
  ["/no-such-page", "https://durables.dev/no-such-page"],
])("%s gives its durables.dev path", (path, address) => {
  expect(cleanedAddress(at(path))).toBe(address);
});

test("parameters are dropped from a page other than results", () => {
  expect(cleanedAddress(at("/contribute/details?from=ddieruf"))).toBe(
    "https://durables.dev/contribute/details",
  );
});

test("the hash is dropped", () => {
  expect(cleanedAddress(at("/privacy#your-choices"))).toBe(
    "https://durables.dev/privacy",
  );
  expect(cleanedAddress(at("/terms?x=1#top"))).toBe(
    "https://durables.dev/terms",
  );
});

test("the Sign in page with a return page gives its bare address", () => {
  const signIn = signInPagePath("/search?q=charge+card&sdk=Python#results");

  expect(signIn).toContain("charge");
  expect(cleanedAddress(at(signIn))).toBe("https://durables.dev/sign-in");
});

test("the results page gives its bare path, with no parameters", () => {
  expect(
    cleanedAddress(
      at("/search?q=charge+card&sdk=Python&chip=Stripe&category=Payments"),
    ),
  ).toBe("https://durables.dev/search");
});

test("the address is built for durables.dev wherever the site runs", () => {
  expect(cleanedAddress({ pathname: "/agents", search: "", hash: "" })).toBe(
    "https://durables.dev/agents",
  );
});
