import { expect, test } from "vitest";
import {
  pageViewTitle,
  showsContribute,
  showsCookieBar,
  showsFooter,
  showsSignIn,
} from "./route-handle";

test("shows the footer when no route sets a handle", () => {
  expect(showsFooter([{ handle: undefined }, { handle: undefined }])).toBe(
    true,
  );
});

test("shows the footer when a route's handle does not mention it", () => {
  expect(showsFooter([{ handle: {} }, { handle: { footer: true } }])).toBe(
    true,
  );
});

test("hides the footer when any matched route opts out", () => {
  expect(
    showsFooter([{ handle: undefined }, { handle: { footer: false } }]),
  ).toBe(false);
});

test("shows the Contribute button when no route sets a handle", () => {
  expect(showsContribute([{ handle: undefined }, { handle: {} }])).toBe(true);
});

test("hides the Contribute button when any matched route opts out", () => {
  expect(
    showsContribute([{ handle: undefined }, { handle: { contribute: false } }]),
  ).toBe(false);
});

test("the footer and the Contribute button opt out independently", () => {
  expect(showsContribute([{ handle: { footer: false } }])).toBe(true);
  expect(showsFooter([{ handle: { contribute: false } }])).toBe(true);
});

test("shows the Sign in link when no route sets a handle", () => {
  expect(showsSignIn([{ handle: undefined }, { handle: {} }])).toBe(true);
});

test("hides the Sign in link when any matched route opts out", () => {
  expect(
    showsSignIn([{ handle: undefined }, { handle: { signIn: false } }]),
  ).toBe(false);
});

test("the Sign in link opts out independently of the Contribute button and footer", () => {
  expect(showsSignIn([{ handle: { contribute: false, footer: false } }])).toBe(
    true,
  );
  expect(showsContribute([{ handle: { signIn: false } }])).toBe(true);
  expect(showsFooter([{ handle: { signIn: false } }])).toBe(true);
});

test("may draw the cookie bar when no route sets a handle", () => {
  expect(showsCookieBar([{ handle: undefined }, { handle: {} }])).toBe(true);
});

test("leaves out the cookie bar when any matched route opts out", () => {
  expect(
    showsCookieBar([{ handle: undefined }, { handle: { cookieBar: false } }]),
  ).toBe(false);
});

test("the cookie bar opts out independently of the footer, Contribute and Sign in", () => {
  expect(
    showsCookieBar([
      { handle: { footer: false, contribute: false, signIn: false } },
    ]),
  ).toBe(true);
  expect(showsFooter([{ handle: { cookieBar: false } }])).toBe(true);
});

test("a view sends the deepest matched route's fixed title", () => {
  expect(
    pageViewTitle([
      { handle: { pageViewTitle: "Outer" } },
      { handle: { footer: false } },
      { handle: { pageViewTitle: "Your profile" } },
    ]),
  ).toBe("Your profile");
});

test("a view of an address no route titles sends Page not found", () => {
  expect(pageViewTitle([{ handle: undefined }, { handle: {} }])).toBe(
    "Page not found",
  );
});
