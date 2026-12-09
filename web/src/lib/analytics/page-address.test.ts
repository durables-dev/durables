import { expect, test } from "vitest";
import { signInPagePath } from "../account-paths";
import type { SdkName } from "../sdk-catalog";
import { addressNeedsSdks, cleanedAddress } from "./page-address";

/** The SDK names the catalog lists, in catalog order. */
const catalogSdks: SdkName[] = ["Python", "TypeScript", ".NET"];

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
  expect(cleanedAddress(at(path), catalogSdks)).toBe(address);
});

test("parameters are dropped from a page other than results", () => {
  expect(
    cleanedAddress(at("/contribute/details?from=ddieruf"), catalogSdks),
  ).toBe("https://durables.dev/contribute/details");
});

test("the hash is dropped", () => {
  expect(cleanedAddress(at("/privacy#your-choices"), catalogSdks)).toBe(
    "https://durables.dev/privacy",
  );
  expect(cleanedAddress(at("/terms?x=1#top"), catalogSdks)).toBe(
    "https://durables.dev/terms",
  );
});

test("the Sign in page with a return page gives its bare address", () => {
  const signIn = signInPagePath("/search?q=charge+card&sdk=Python#results");

  expect(signIn).toContain("charge");
  expect(cleanedAddress(at(signIn), catalogSdks)).toBe(
    "https://durables.dev/sign-in",
  );
});

test("the address is built for durables.dev wherever the site runs", () => {
  expect(
    cleanedAddress({ pathname: "/agents", search: "", hash: "" }, catalogSdks),
  ).toBe("https://durables.dev/agents");
});

// The results page (DUR-166): the search the app read, with the words left out.

/** The cleaned address of a results page address, with the SDK catalog to hand. */
function results(address: string, sdks: readonly SdkName[] = catalogSdks) {
  return cleanedAddress(at(address), sdks);
}

test("the words are left out", () => {
  expect(results("/search?q=charge&category=Payments&sdk=Python")).toBe(
    "https://durables.dev/search?sdk=Python&category=Payments",
  );
  expect(results("/search?q=charge+card")).toBe("https://durables.dev/search");
});

test("known SDKs, chips and a known category are kept", () => {
  expect(
    results(
      "/search?sdk=Python&sdk=.NET&chip=Stripe&chip=Saga&category=Payments",
    ),
  ).toBe(
    "https://durables.dev/search?sdk=Python&sdk=.NET&chip=Stripe&chip=Saga&category=Payments",
  );
});

test("names are sent as the site names them, whatever their case in the address", () => {
  expect(results("/search?sdk=python&chip=STRIPE&category=payments")).toBe(
    "https://durables.dev/search?sdk=Python&chip=Stripe&category=Payments",
  );
});

test("unknown SDKs, chips and a category are dropped", () => {
  expect(
    results(
      "/search?sdk=Cobol&sdk=Python&chip=Fax&chip=Stripe&category=Gardening",
    ),
  ).toBe("https://durables.dev/search?sdk=Python&chip=Stripe");
  expect(results("/search?chip=charge+card+for+alice")).toBe(
    "https://durables.dev/search",
  );
});

test("a valid publisher handle is kept", () => {
  expect(results("/search?q=charge&publisher=ddieruf")).toBe(
    "https://durables.dev/search?publisher=ddieruf",
  );
});

test("a publisher that can't be a handle is dropped", () => {
  expect(results("/search?publisher=alice%40example.com&sdk=Python")).toBe(
    "https://durables.dev/search?sdk=Python",
  );
  expect(results("/search?publisher=")).toBe("https://durables.dev/search");
});

test("an unknown chip and an invalid publisher both stay out", () => {
  expect(
    results("/search?chip=Fax&publisher=not+a+handle&category=Messaging"),
  ).toBe("https://durables.dev/search?category=Messaging");
});

test("repeated values appear once", () => {
  expect(
    results(
      "/search?sdk=Python&sdk=python&chip=Stripe&chip=stripe&category=Payments&category=Payments",
    ),
  ).toBe(
    "https://durables.dev/search?sdk=Python&chip=Stripe&category=Payments",
  );
});

test("the same choices in a different order give the same address", () => {
  const first = results(
    "/search?sdk=TypeScript&sdk=Python&chip=Saga&chip=Stripe&category=Payments&publisher=ddieruf",
  );
  const second = results(
    "/search?publisher=ddieruf&category=Payments&chip=Stripe&chip=Saga&sdk=Python&sdk=TypeScript",
  );

  expect(first).toBe(second);
  expect(first).toBe(
    "https://durables.dev/search?sdk=Python&sdk=TypeScript&chip=Stripe&chip=Saga&category=Payments&publisher=ddieruf",
  );
});

test("with the SDK list unavailable, SDKs are left out and everything else is kept", () => {
  expect(
    results(
      "/search?q=charge&sdk=Python&chip=Stripe&category=Payments&publisher=ddieruf",
      [],
    ),
  ).toBe(
    "https://durables.dev/search?chip=Stripe&category=Payments&publisher=ddieruf",
  );
});

test("no filters gives the bare results address", () => {
  expect(results("/search")).toBe("https://durables.dev/search");
});

test("two different categories give two different addresses", () => {
  const payments = results("/search?category=Payments");
  const messaging = results("/search?category=Messaging");

  expect(payments).toBe("https://durables.dev/search?category=Payments");
  expect(messaging).toBe("https://durables.dev/search?category=Messaging");
  expect(payments).not.toBe(messaging);
});

test("a change to the words alone gives the same cleaned address", () => {
  expect(results("/search?q=charge&sdk=Python&category=Payments")).toBe(
    results("/search?q=refund+a+card&sdk=Python&category=Payments"),
  );
});

test("the hash is dropped from the results page", () => {
  expect(results("/search?sdk=Python#results")).toBe(
    "https://durables.dev/search?sdk=Python",
  );
});

test("only the results page waits for the SDK list", () => {
  expect(addressNeedsSdks(at("/search?q=charge"))).toBe(true);
  expect(addressNeedsSdks(at("/agents"))).toBe(false);
  expect(addressNeedsSdks(at("/sign-in?returnTo=%2Fsearch"))).toBe(false);
});
