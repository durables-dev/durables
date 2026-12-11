import { expect, test } from "vitest";
import { testCatalog } from "../../test/sdk-catalog";
import { pageViewAddress } from "./page-view-address";

/** The parts of an address, as the router gives them. */
function at(address: string) {
  const { pathname, search, hash } = new URL(address, "https://durables.dev");
  return { pathname, search, hash };
}

const answered = { isPending: false, data: testCatalog };
const waiting = { isPending: true, data: undefined };
const failed = { isPending: false, data: undefined };

test("the results page sends its filters once the SDK list is read", () => {
  expect(
    pageViewAddress(
      at("/search?q=charge&category=Payments&sdk=Python"),
      answered,
    ),
  ).toBe("https://durables.dev/search?sdk=Python&category=Payments");
});

test("the results page's view waits for the SDK list", () => {
  expect(
    pageViewAddress(at("/search?category=Payments&sdk=Python"), waiting),
  ).toBeUndefined();
});

test("with the SDK list unreadable, the view is sent without SDKs and keeps the rest", () => {
  expect(
    pageViewAddress(
      at(
        "/search?q=charge&sdk=Python&chip=Stripe&category=Payments&publisher=ddieruf",
      ),
      failed,
    ),
  ).toBe(
    "https://durables.dev/search?chip=Stripe&category=Payments&publisher=ddieruf",
  );
});

test("other pages never wait for the SDK list", () => {
  expect(pageViewAddress(at("/agents"), waiting)).toBe(
    "https://durables.dev/agents",
  );
  expect(
    pageViewAddress(at("/sign-in?returnTo=%2Fsearch%3Fsdk%3DPython"), waiting),
  ).toBe("https://durables.dev/sign-in");
});
