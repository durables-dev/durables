import "@/styles/global.css";
import { routes } from "@/app/router";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { TestProviders } from "../../../test/test-providers";
import { BasicsLinks } from "./basics-links";

// The row holds a link, so it renders inside a router.
function renderLinks() {
  const router = createMemoryRouter([{ path: "/", element: <BasicsLinks /> }]);
  return render(<RouterProvider router={router} />);
}

// The real route tree, opened at the home page, so the link lands on the real agents page.
async function openHome() {
  const router = createMemoryRouter(routes, { initialEntries: ["/"] });
  const screen = await render(<RouterProvider router={router} />, {
    wrapper: TestProviders,
  });
  return { router, screen };
}

const AGENTS_LINK = "Using with coding agents";

afterEach(async () => {
  await page.viewport(414, 896);
});

describe.each([
  {
    label: "What is Temporal?",
    text: /open-source platform for durable execution/,
    docs: "Read the Temporal docs",
    href: "https://docs.temporal.io/",
  },
  {
    label: "What is an activity?",
    text: /activities do the work/,
    docs: "Activities in the Temporal docs",
    href: "https://docs.temporal.io/activities",
  },
])("$label", ({ label, text, docs, href }) => {
  test("opens a dialog with the explanation and a link to the Temporal docs", async () => {
    const screen = await renderLinks();

    await screen.getByRole("button", { name: label }).click();

    const dialog = screen.getByRole("dialog", { name: label });
    await expect.element(dialog).toBeVisible();
    await expect
      .element(dialog.getByRole("heading", { level: 2, name: label }))
      .toBeVisible();
    await expect.element(dialog.getByText(text)).toBeVisible();
    const link = dialog.getByRole("link", { name: docs });
    await expect.element(link).toHaveAttribute("href", href);
    await expect.element(link).toHaveAttribute("target", "_blank");
  });

  test("the close button closes it and gives focus back to the button that opened it", async () => {
    const screen = await renderLinks();
    const opener = screen.getByRole("button", { name: label });

    await opener.click();
    await screen
      .getByRole("dialog", { name: label })
      .getByRole("button", { name: "Close" })
      .click();

    await expect
      .element(screen.getByRole("dialog", { name: label }))
      .not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
  });

  test("Escape closes it and gives focus back to the button that opened it", async () => {
    const screen = await renderLinks();
    const opener = screen.getByRole("button", { name: label });

    await opener.click();
    await expect
      .element(screen.getByRole("dialog", { name: label }))
      .toBeVisible();
    await userEvent.keyboard("{Escape}");

    await expect
      .element(screen.getByRole("dialog", { name: label }))
      .not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
  });
});

test("says Durables is not made or endorsed by Temporal, and claims no behaviour checks", async () => {
  const screen = await renderLinks();

  await screen.getByRole("button", { name: "What is Temporal?" }).click();
  await expect
    .element(
      screen.getByText(
        "Durables is a community project for Temporal developers. It isn’t made or endorsed by Temporal Technologies.",
      ),
    )
    .toBeVisible();
  await userEvent.keyboard("{Escape}");

  await screen.getByRole("button", { name: "What is an activity?" }).click();
  const dialog = screen.getByRole("dialog", { name: "What is an activity?" });
  await expect.element(dialog).toBeVisible();
  expect(dialog.element().textContent).not.toMatch(/reports on/i);
});

describe("Using with coding agents", () => {
  test("is a link to /agents, the third in the row, beside the two dialog buttons", async () => {
    const screen = await renderLinks();

    const link = screen.getByRole("link", { name: AGENTS_LINK, exact: true });
    await expect.element(link).toBeVisible();
    await expect.element(link).toHaveAttribute("href", "/agents");
    // A link in the same tab: nothing sends it to a new one.
    await expect.element(link).not.toHaveAttribute("target");
    expect(
      screen.getByRole("button", { name: AGENTS_LINK }).elements(),
    ).toHaveLength(0);

    const row = link.element().parentElement;
    expect(
      [...(row?.children ?? [])]
        .filter((child) => child.matches("button, a"))
        .map((child) => [child.tagName, child.textContent]),
    ).toEqual([
      ["BUTTON", "What is Temporal?"],
      ["BUTTON", "What is an activity?"],
      ["A", AGENTS_LINK],
    ]);
  });

  test("looks like the two dialog buttons and sits on their line", async () => {
    // Wide enough for all three on one line. On a narrow screen the row wraps.
    await page.viewport(1280, 800);
    const screen = await renderLinks();

    const link = screen.getByRole("link", { name: AGENTS_LINK, exact: true });
    await expect.element(link).toBeVisible();
    const linkStyle = getComputedStyle(link.element());
    const linkBox = link.element().getBoundingClientRect();
    const textBox = (element: Element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect();
    };
    for (const label of ["What is Temporal?", "What is an activity?"]) {
      const button = screen.getByRole("button", { name: label }).element();
      const style = getComputedStyle(button);
      expect(linkStyle.color).toBe(style.color);
      expect(linkStyle.fontFamily).toBe(style.fontFamily);
      expect(linkStyle.fontSize).toBe(style.fontSize);
      expect(linkStyle.fontWeight).toBe(style.fontWeight);
      expect(linkStyle.textDecorationLine).toBe(style.textDecorationLine);
      expect(linkStyle.textUnderlineOffset).toBe(style.textUnderlineOffset);
      const box = button.getBoundingClientRect();
      expect(linkBox.top).toBe(box.top);
      expect(linkBox.height).toBe(box.height);
      // The words themselves share a line, not only the boxes around them.
      expect(
        Math.abs(textBox(link.element()).top - textBox(button).top),
      ).toBeLessThanOrEqual(1);
    }
    expect(linkStyle.textDecorationLine).toBe("underline");
  });

  test("wraps on a narrow screen, with every word still in view", async () => {
    await page.viewport(320, 640);
    const screen = await renderLinks();

    const link = screen.getByRole("link", { name: AGENTS_LINK, exact: true });
    await expect.element(link).toBeVisible();
    for (const element of [
      screen.getByRole("button", { name: "What is Temporal?" }).element(),
      screen.getByRole("button", { name: "What is an activity?" }).element(),
      link.element(),
    ]) {
      const box = element.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(320);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });

  test("takes keyboard focus after the two buttons", async () => {
    const screen = await renderLinks();

    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();

    await expect
      .element(screen.getByRole("link", { name: AGENTS_LINK, exact: true }))
      .toHaveFocus();
  });

  test("on the home page, opens the agents page and no dialog", async () => {
    const { router, screen } = await openHome();
    await expect
      .element(
        screen.getByRole("heading", {
          level: 1,
          name: "Temporal activities, ready to use.",
        }),
      )
      .toBeVisible();

    await screen
      .getByRole("main")
      .getByRole("link", { name: AGENTS_LINK, exact: true })
      .click();

    await expect
      .element(
        screen.getByRole("main").getByRole("heading", {
          level: 1,
          name: "Durables for coding agents",
        }),
      )
      .toBeVisible();
    expect(router.state.location.pathname).toBe("/agents");
    expect(screen.getByRole("dialog").elements()).toHaveLength(0);
  });
});
