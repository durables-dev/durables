import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { forgetAnalyticsChoice } from "../../test/analytics-choice";
import { TestProviders } from "../../test/test-providers";
import { PageFrame } from "./page-frame";

// The header holds a Link, so the frame renders inside a router.
function renderFrame(frame: ReactNode) {
  const router = createMemoryRouter([{ path: "/", element: frame }]);
  return render(<RouterProvider router={router} />, {
    wrapper: TestProviders,
  });
}

afterEach(() => {
  forgetAnalyticsChoice();
});

function follows(first: Element, second: Element) {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

test("renders the header, the page's content, then the footer", async () => {
  const screen = await renderFrame(
    <PageFrame>
      <h1>Page content</h1>
    </PageFrame>,
  );

  const header = screen.getByRole("banner");
  const main = screen.getByRole("main");
  const footer = screen.getByRole("contentinfo");
  await expect.element(header).toBeVisible();
  await expect
    .element(main.getByRole("heading", { name: "Page content" }))
    .toBeVisible();
  await expect.element(footer).toBeVisible();
  await expect
    .element(footer.getByRole("navigation", { name: "Footer" }))
    .toBeVisible();
  expect(follows(header.element(), main.element())).toBe(true);
  expect(follows(main.element(), footer.element())).toBe(true);
});

test("leaves out the footer and keeps the header when the page opts out", async () => {
  const screen = await renderFrame(
    <PageFrame footer={false}>
      <h1>Search results</h1>
    </PageFrame>,
  );

  await expect.element(screen.getByRole("banner")).toBeVisible();
  await expect
    .element(screen.getByRole("heading", { name: "Search results" }))
    .toBeVisible();
  await expect.element(screen.getByRole("contentinfo")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Terms" }).elements()).toEqual([]);
});

test("with no choice stored, draws the cookie bar last, after the footer", async () => {
  const screen = await renderFrame(
    <PageFrame>
      <h1>Page content</h1>
    </PageFrame>,
  );

  const bar = screen.getByRole("region", { name: "Analytics cookies" });
  await expect.element(bar).toBeVisible();
  expect(
    follows(screen.getByRole("contentinfo").element(), bar.element()),
  ).toBe(true);
  expect(bar.element().parentElement?.lastElementChild).toBe(bar.element());
});

test("leaves out the cookie bar when the page opts out", async () => {
  const screen = await renderFrame(
    <PageFrame cookieBar={false}>
      <h1>Privacy</h1>
    </PageFrame>,
  );

  await expect
    .element(screen.getByRole("heading", { name: "Privacy" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("region", { name: "Analytics cookies" }))
    .not.toBeInTheDocument();
});
