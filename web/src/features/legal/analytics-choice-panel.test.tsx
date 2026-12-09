import { routes } from "@/app/router";
import {
  subscribeToAnalyticsChoice,
  writeAnalyticsChoice,
} from "@/lib/analytics";
import { analyticsChoiceStorageKey } from "@/lib/analytics/choice";
import "@/styles/global.css";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp } from "vitest/browser";
import { render } from "vitest-browser-react";
import { TestProviders } from "../../../test/test-providers";

const lines = {
  accepted: "Analytics: you've accepted Google Analytics.",
  declined: "Analytics: you've declined Google Analytics.",
  unset: "Analytics: you haven't chosen yet.",
};

// Puts a value in the browser's storage as an earlier visit, the cookie bar or another tab
// would have left it. The storage event reaches the analytics module once something on the
// page has subscribed to the choice; before then, the module reads the storage when asked.
function storeChoice(value: string | null) {
  if (value === null) localStorage.removeItem(analyticsChoiceStorageKey);
  else localStorage.setItem(analyticsChoiceStorageKey, value);
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: analyticsChoiceStorageKey,
      newValue: value,
    }),
  );
}

// The real route tree, opened at the Privacy page as if typed into the browser.
async function openPrivacyPage() {
  const router = createMemoryRouter(routes, { initialEntries: ["/privacy"] });
  const screen = await render(<RouterProvider router={router} />, {
    wrapper: TestProviders,
  });
  const panel = screen.getByRole("group", { name: /^Analytics:/ });
  await expect.element(panel).toBeVisible();
  return {
    screen,
    panel,
    line: panel.getByRole("status"),
    decline: panel.getByRole("button", { name: "Decline" }),
    accept: panel.getByRole("button", { name: "Accept" }),
  };
}

beforeEach(() => {
  storeChoice(null);
});

describe("when the Privacy page opens", () => {
  test("with no choice, the line says none is made yet and neither button is pressed", async () => {
    const { line, decline, accept } = await openPrivacyPage();

    await expect.element(line).toHaveTextContent(lines.unset);
    await expect.element(decline).toHaveAttribute("aria-pressed", "false");
    await expect.element(accept).toHaveAttribute("aria-pressed", "false");
    expect(decline.element().querySelector("svg")).toBeNull();
    expect(accept.element().querySelector("svg")).toBeNull();
  });

  test('with "accepted" stored, the line says so and Accept is pressed, with a check mark', async () => {
    storeChoice("accepted");

    const { line, decline, accept } = await openPrivacyPage();

    await expect.element(line).toHaveTextContent(lines.accepted);
    await expect.element(accept).toHaveAttribute("aria-pressed", "true");
    await expect.element(decline).toHaveAttribute("aria-pressed", "false");
    expect(accept.element().querySelector("svg")).not.toBeNull();
    expect(decline.element().querySelector("svg")).toBeNull();
  });

  test('with "declined" stored, the line says so and Decline is pressed, with a check mark', async () => {
    storeChoice("declined");

    const { line, decline, accept } = await openPrivacyPage();

    await expect.element(line).toHaveTextContent(lines.declined);
    await expect.element(decline).toHaveAttribute("aria-pressed", "true");
    await expect.element(accept).toHaveAttribute("aria-pressed", "false");
    expect(decline.element().querySelector("svg")).not.toBeNull();
    expect(accept.element().querySelector("svg")).toBeNull();
  });
});

describe("pressing a button", () => {
  test('Accept stores "accepted" and updates the line and buttons in place', async () => {
    const { screen, line, decline, accept } = await openPrivacyPage();
    const heading = screen.getByRole("heading", { level: 1, name: "Privacy" });
    const headingBefore = heading.element();
    const statusBefore = line.element();

    await accept.click();

    await expect.element(line).toHaveTextContent(lines.accepted);
    await expect.element(accept).toHaveAttribute("aria-pressed", "true");
    await expect.element(decline).toHaveAttribute("aria-pressed", "false");
    expect(localStorage.getItem(analyticsChoiceStorageKey)).toBe("accepted");
    // The same page, not a new one: the heading and the status region are the same nodes.
    expect(heading.element()).toBe(headingBefore);
    expect(line.element()).toBe(statusBefore);
  });

  test('Decline after accepting stores "declined" and updates the line and buttons in place', async () => {
    storeChoice("accepted");
    const { screen, line, decline, accept } = await openPrivacyPage();
    const heading = screen.getByRole("heading", { level: 1, name: "Privacy" });
    const headingBefore = heading.element();
    const statusBefore = line.element();

    await decline.click();

    await expect.element(line).toHaveTextContent(lines.declined);
    await expect.element(decline).toHaveAttribute("aria-pressed", "true");
    await expect.element(accept).toHaveAttribute("aria-pressed", "false");
    expect(localStorage.getItem(analyticsChoiceStorageKey)).toBe("declined");
    expect(heading.element()).toBe(headingBefore);
    expect(line.element()).toBe(statusBefore);
  });

  test("the button already pressed changes nothing", async () => {
    storeChoice("accepted");
    const { line, decline, accept } = await openPrivacyPage();
    const listener = vi.fn();
    const unsubscribe = subscribeToAnalyticsChoice(listener);

    await accept.click();

    await expect.element(line).toHaveTextContent(lines.accepted);
    await expect.element(accept).toHaveAttribute("aria-pressed", "true");
    await expect.element(decline).toHaveAttribute("aria-pressed", "false");
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});

test("the status region is there before any change and holds the new line after one", async () => {
  const { panel, line, decline } = await openPrivacyPage();

  const statusBefore = line.element();
  expect(statusBefore.getAttribute("role")).toBe("status");
  await expect.element(line).toHaveTextContent(lines.unset);

  await decline.click();

  await expect.element(line).toHaveTextContent(lines.declined);
  expect(line.element()).toBe(statusBefore);
  expect(panel.getByRole("status").elements()).toHaveLength(1);
});

test("a choice changed through the analytics module while the page is open updates the panel", async () => {
  const { line, decline, accept } = await openPrivacyPage();

  writeAnalyticsChoice("accepted");

  await expect.element(line).toHaveTextContent(lines.accepted);
  await expect.element(accept).toHaveAttribute("aria-pressed", "true");

  storeChoice("declined");

  await expect.element(line).toHaveTextContent(lines.declined);
  await expect.element(decline).toHaveAttribute("aria-pressed", "true");
  await expect.element(accept).toHaveAttribute("aria-pressed", "false");
});

test('the panel is the first item under "Your choices", above the paragraphs about account details', async () => {
  const { screen, panel } = await openPrivacyPage();

  const heading = screen.getByRole("heading", {
    level: 2,
    name: "Your choices",
  });
  await expect.element(heading).toBeVisible();
  expect(heading.element().id).toBe("");
  expect(heading.element().nextElementSibling).toBe(panel.element());
  expect(panel.element().nextElementSibling?.textContent).toMatch(
    /^\s*You can ask to see the details Durables holds about you/,
  );
});

const themes = [
  {
    theme: "Cream",
    scheme: "light",
    text: "rgb(11, 8, 6)",
    background: "rgb(255, 251, 245)",
    border: "rgb(154, 141, 124)",
  },
  {
    theme: "Ink",
    scheme: "dark",
    text: "rgb(255, 251, 245)",
    background: "rgb(11, 8, 6)",
    border: "rgb(110, 98, 85)",
  },
] as const;

const tangerine = "rgb(255, 90, 31)";
const ink = "rgb(11, 8, 6)";

async function emulateColorScheme(value: "light" | "dark" | "") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value }],
  });
}

describe.each(themes)(
  "colours in $theme",
  ({ scheme, text, background, border }) => {
    beforeEach(async () => {
      await emulateColorScheme(scheme);
    });

    afterEach(async () => {
      await emulateColorScheme("");
    });

    test("the panel has a flat border and no shadow", async () => {
      const { panel } = await openPrivacyPage();

      const style = getComputedStyle(panel.element());
      expect(style.borderTopStyle).toBe("solid");
      expect(style.borderTopColor).toBe(border);
      expect(style.boxShadow).toBe("none");
      expect(style.backgroundImage).toBe("none");
    });

    test("an unpressed Decline is outlined in the text colour, with no fill", async () => {
      const { decline } = await openPrivacyPage();

      const style = getComputedStyle(decline.element());
      expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(style.borderTopColor).toBe(border);
      expect(style.color).toBe(text);
    });

    test("a pressed Decline is filled in the text colour", async () => {
      storeChoice("declined");
      const { decline } = await openPrivacyPage();

      const style = getComputedStyle(decline.element());
      expect(style.backgroundColor).toBe(text);
      expect(style.color).toBe(background);
    });

    test("Accept is orange, and stays orange when pressed", async () => {
      const { accept } = await openPrivacyPage();
      expect(getComputedStyle(accept.element()).backgroundColor).toBe(
        tangerine,
      );

      await accept.click();

      await expect.element(accept).toHaveAttribute("aria-pressed", "true");
      const style = getComputedStyle(accept.element());
      expect(style.backgroundColor).toBe(tangerine);
      expect(style.color).toBe(ink);
    });
  },
);
