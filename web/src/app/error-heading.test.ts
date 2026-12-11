import { expect, test } from "vitest";
import { errorHeading } from "./error-heading";

/** The error React Router raises for an address no route matches. */
const notFound = {
  status: 404,
  statusText: "Not Found",
  internal: true,
  data: 'Error: No route matches URL "/no-such-page"',
};

test("an unknown address is Page not found", () => {
  expect(errorHeading(notFound)).toBe("Page not found");
});

test("a page that fails is Something went wrong", () => {
  expect(errorHeading(new Error("render failed"))).toBe("Something went wrong");
  expect(errorHeading({ ...notFound, status: 500 })).toBe(
    "Something went wrong",
  );
});
