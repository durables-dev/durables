import { writeAnalyticsChoice } from "@/lib/analytics";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { TestProviders } from "../../test/test-providers";
import { CookieBar } from "./cookie-bar";
import {
  forgetAnalyticsChoice,
  storedAnalyticsChoice,
} from "../../test/analytics-choice";

function renderBar() {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: (
          <>
            <h1>Home</h1>
            <CookieBar />
          </>
        ),
      },
      { path: "/privacy", element: <h1>Privacy</h1> },
    ],
    { initialEntries: ["/"] },
  );
  return render(<RouterProvider router={router} />, {
    wrapper: TestProviders,
  });
}

afterEach(() => {
  forgetAnalyticsChoice();
});

test("with no choice stored, the bar shows its wording, Decline and Accept, and does not take focus", async () => {
  const screen = await renderBar();

  const bar = screen.getByRole("region", { name: "Analytics cookies" });
  await expect.element(bar).toBeVisible();
  await expect
    .element(bar)
    .toHaveTextContent(
      "We use Google Analytics cookies if you accept. You can change this on the Privacy page.",
    );
  await expect
    .element(bar.getByRole("link", { name: "Privacy page" }))
    .toHaveAttribute("href", "/privacy");
  await expect
    .element(bar.getByRole("button", { name: "Decline" }))
    .toBeVisible();
  await expect
    .element(bar.getByRole("button", { name: "Accept" }))
    .toBeVisible();
  expect(document.activeElement).toBe(document.body);
});

test("Decline comes before Accept", async () => {
  const screen = await renderBar();

  const buttons = screen
    .getByRole("region", { name: "Analytics cookies" })
    .getByRole("button");
  await expect.element(buttons.nth(0)).toHaveAccessibleName("Decline");
  await expect.element(buttons.nth(1)).toHaveAccessibleName("Accept");
});

test("is hidden when accepted is stored", async () => {
  writeAnalyticsChoice("accepted");
  const screen = await renderBar();

  await expect
    .element(screen.getByRole("heading", { name: "Home" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("region", { name: "Analytics cookies" }))
    .not.toBeInTheDocument();
});

test("is hidden when declined is stored", async () => {
  writeAnalyticsChoice("declined");
  const screen = await renderBar();

  await expect
    .element(screen.getByRole("heading", { name: "Home" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("region", { name: "Analytics cookies" }))
    .not.toBeInTheDocument();
});

test("Accept stores accepted and closes the bar, with no message", async () => {
  const screen = await renderBar();

  await screen.getByRole("button", { name: "Accept" }).click();

  await expect
    .element(screen.getByRole("region", { name: "Analytics cookies" }))
    .not.toBeInTheDocument();
  expect(storedAnalyticsChoice()).toBe("accepted");
  expect(screen.getByRole("status").elements()).toEqual([]);
  expect(screen.getByRole("alert").elements()).toEqual([]);
});

test("Decline stores declined and closes the bar, with no message", async () => {
  const screen = await renderBar();

  await screen.getByRole("button", { name: "Decline" }).click();

  await expect
    .element(screen.getByRole("region", { name: "Analytics cookies" }))
    .not.toBeInTheDocument();
  expect(storedAnalyticsChoice()).toBe("declined");
  expect(screen.getByRole("status").elements()).toEqual([]);
  expect(screen.getByRole("alert").elements()).toEqual([]);
});

test("a choice changed through the analytics module closes the bar without a reload", async () => {
  const screen = await renderBar();
  const bar = screen.getByRole("region", { name: "Analytics cookies" });
  await expect.element(bar).toBeVisible();

  writeAnalyticsChoice("accepted");

  await expect.element(bar).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("heading", { name: "Home" }))
    .toBeVisible();
});

test("the Privacy page link opens the Privacy page at its top", async () => {
  document.body.style.minHeight = "4000px";
  try {
    const screen = await renderBar();
    window.scrollTo(0, 1500);
    await expect.poll(() => window.scrollY).toBeGreaterThan(0);

    await screen.getByRole("link", { name: "Privacy page" }).click();

    await expect
      .element(screen.getByRole("heading", { name: "Privacy" }))
      .toBeVisible();
    expect(window.scrollY).toBe(0);
  } finally {
    document.body.style.minHeight = "";
  }
});
