import { afterEach, expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { analyticsChoiceStorageKey, writeAnalyticsChoice } from "./choice";
import { useAnalyticsChoice } from "./use-analytics-choice";

function ChoiceLine() {
  return <p>Choice: {useAnalyticsChoice()}</p>;
}

afterEach(() => {
  localStorage.removeItem(analyticsChoiceStorageKey);
});

test("shows a choice written anywhere on the page at once, and keeps it in the browser", async () => {
  const screen = await render(<ChoiceLine />);

  writeAnalyticsChoice("accepted");

  await expect.element(screen.getByText("Choice: accepted")).toBeVisible();
  expect(localStorage.getItem(analyticsChoiceStorageKey)).toBe("accepted");

  writeAnalyticsChoice("declined");

  await expect.element(screen.getByText("Choice: declined")).toBeVisible();
  expect(localStorage.getItem(analyticsChoiceStorageKey)).toBe("declined");
});

test("shows a choice made in another tab", async () => {
  writeAnalyticsChoice("accepted");
  const screen = await render(<ChoiceLine />);

  window.dispatchEvent(
    new StorageEvent("storage", {
      key: analyticsChoiceStorageKey,
      newValue: "declined",
    }),
  );

  await expect.element(screen.getByText("Choice: declined")).toBeVisible();
});
