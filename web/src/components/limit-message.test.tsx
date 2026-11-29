import "@/styles/global.css";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { LimitMessage } from "./limit-message";

const heading = "Too many searches in a short time";
const line = "You can search again in a minute.";

// Only the countdown's interval is faked, so the locators' own polling keeps real time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  vi.useRealTimers();
});

function renderMessage(seconds: number, onRetry = vi.fn()) {
  return render(
    <LimitMessage
      heading={heading}
      line={line}
      retryAfterSeconds={seconds}
      onRetry={onRetry}
    />,
  );
}

function tick(seconds = 1) {
  vi.advanceTimersByTime(seconds * 1000);
}

test("starts with a disabled button counting down from the seconds given", async () => {
  const screen = await renderMessage(60);

  const button = screen.getByRole("button", {
    name: "Try again in 60 seconds",
    exact: true,
  });
  await expect.element(button).toBeDisabled();
  expect(screen.getByRole("button").elements()).toHaveLength(1);
});

test("drops the number by one each second", async () => {
  const screen = await renderMessage(60);
  await expect
    .element(screen.getByRole("button", { name: "Try again in 60 seconds" }))
    .toBeVisible();

  tick();
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 59 seconds$/);
  tick();
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 58 seconds$/);
  await expect.element(screen.getByRole("button")).toBeDisabled();
});

test("says 1 second, singular, when one second remains", async () => {
  const screen = await renderMessage(2);
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 2 seconds$/);

  tick();
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 1 second$/);
  await expect.element(screen.getByRole("button")).toBeDisabled();
});

test("reads Try again and is enabled once the count reaches zero", async () => {
  const screen = await renderMessage(3);
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 3 seconds$/);

  tick(3);
  const button = screen.getByRole("button", { name: "Try again", exact: true });
  await expect.element(button).toBeEnabled();
  await expect.element(button).toHaveTextContent(/^Try again$/);
  // The count stops at zero.
  tick(5);
  await expect.element(button).toHaveTextContent(/^Try again$/);
  expect(vi.getTimerCount()).toBe(0);
});

test("pressing the enabled button calls the retry action once", async () => {
  const onRetry = vi.fn();
  const screen = await renderMessage(1, onRetry);
  tick();

  await screen.getByRole("button", { name: "Try again", exact: true }).click();
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test("pressing the button while it counts down does nothing", async () => {
  const onRetry = vi.fn();
  const screen = await renderMessage(60, onRetry);

  const button = screen.getByRole("button", {
    name: "Try again in 60 seconds",
  });
  await expect.element(button).toBeDisabled();
  const node = button.element();
  expect(node).toBeInstanceOf(HTMLButtonElement);
  (node as HTMLButtonElement).click();
  expect(onRetry).not.toHaveBeenCalled();
});

test("new seconds restart the count from them", async () => {
  const onRetry = vi.fn();
  const screen = await renderMessage(60, onRetry);
  tick(3);
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 57 seconds$/);

  await screen.rerender(
    <LimitMessage
      heading={heading}
      line={line}
      retryAfterSeconds={30}
      onRetry={onRetry}
    />,
  );
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 30 seconds$/);
  tick();
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent(/^Try again in 29 seconds$/);
});

test("new seconds after the count finished disable the button and count again", async () => {
  const onRetry = vi.fn();
  const screen = await renderMessage(1, onRetry);
  tick();
  await expect
    .element(screen.getByRole("button", { name: "Try again", exact: true }))
    .toBeEnabled();

  await screen.rerender(
    <LimitMessage
      heading={heading}
      line={line}
      retryAfterSeconds={60}
      onRetry={onRetry}
    />,
  );
  const button = screen.getByRole("button");
  await expect.element(button).toHaveTextContent(/^Try again in 60 seconds$/);
  await expect.element(button).toBeDisabled();
  tick();
  await expect.element(button).toHaveTextContent(/^Try again in 59 seconds$/);
});

test.each([0, -5])(
  "starts enabled, reading Try again, when given %i seconds",
  async (seconds) => {
    const screen = await renderMessage(seconds);

    const button = screen.getByRole("button", {
      name: "Try again",
      exact: true,
    });
    await expect.element(button).toBeEnabled();
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("stops its timer when it is removed mid-count", async () => {
  const screen = await renderMessage(60);
  await expect
    .element(screen.getByRole("button", { name: "Try again in 60 seconds" }))
    .toBeVisible();
  expect(vi.getTimerCount()).toBe(1);

  await screen.unmount();
  expect(vi.getTimerCount()).toBe(0);
  tick(5);
  expect(vi.getTimerCount()).toBe(0);
});

test("puts the heading and the line in a status region, and the button outside it", async () => {
  const screen = await renderMessage(60);

  const status = screen.getByRole("status");
  await expect
    .element(status.getByRole("heading", { level: 2, name: heading }))
    .toBeVisible();
  await expect.element(status.getByText(line, { exact: true })).toBeVisible();
  await expect.element(status.getByRole("button")).not.toBeInTheDocument();
  await expect.element(screen.getByRole("button")).toBeVisible();
  expect(screen.getByRole("status").elements()).toHaveLength(1);
});

test("the heading is the page's own heading when asked for level 1", async () => {
  const screen = await render(
    <LimitMessage
      heading="Too many activities opened in a short time"
      line="You can open more in a minute."
      retryAfterSeconds={60}
      onRetry={vi.fn()}
      headingLevel={1}
    />,
  );

  await expect
    .element(
      screen.getByRole("status").getByRole("heading", {
        level: 1,
        name: "Too many activities opened in a short time",
      }),
    )
    .toBeVisible();
});

// Resolves a custom property to the computed form the browser reports.
function tokenColor(name: string) {
  const probe = document.createElement("span");
  probe.style.color = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

test("draws the line and the waiting button in the muted token, with no fill", async () => {
  const screen = await renderMessage(60);

  const lineStyle = getComputedStyle(
    screen.getByText(line, { exact: true }).element(),
  );
  expect(lineStyle.color).toBe(tokenColor("--fg-muted"));
  const button = getComputedStyle(screen.getByRole("button").element());
  expect(button.color).toBe(tokenColor("--fg-muted"));
  expect(button.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(button.borderColor).toBe(tokenColor("--border"));
});
