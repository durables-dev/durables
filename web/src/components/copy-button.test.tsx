import "@/styles/global.css";
import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { COPY_FAILED_MESSAGE, CopyButton } from "./copy-button";

const REQUEST =
  "Set up a new Temporal project in Python.\n\tLook on Durables for activities.  ";

afterEach(() => {
  vi.restoreAllMocks();
});

function acceptCopies() {
  return vi
    .spyOn(navigator.clipboard, "writeText")
    .mockResolvedValue(undefined);
}

function refuseCopies() {
  return vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
}

test("the button's accessible name is the one it was given", async () => {
  const screen = await render(
    <CopyButton text={REQUEST} accessibleName="Copy the example request" />,
  );

  await expect
    .element(screen.getByRole("button", { name: "Copy the example request" }))
    .toBeVisible();
  expect(screen.getByRole("button").elements()).toHaveLength(1);
});

test("the status region is in the markup before anything is copied", async () => {
  const screen = await render(
    <CopyButton text={REQUEST} accessibleName="Copy the example request" />,
  );

  const status = screen.getByRole("status");
  await expect.element(status).toBeInTheDocument();
  await expect.element(status).toHaveTextContent("");
});

test("a press copies exactly the text it was given", async () => {
  const writeText = acceptCopies();
  const screen = await render(
    <CopyButton text={REQUEST} accessibleName="Copy the example request" />,
  );

  await screen
    .getByRole("button", { name: "Copy the example request" })
    .click();

  await expect.element(screen.getByRole("status")).toHaveTextContent("Copied");
  expect(writeText).toHaveBeenCalledExactlyOnceWith(REQUEST);
});

test('a copy the clipboard accepts announces "Copied" in the status region', async () => {
  acceptCopies();
  const screen = await render(
    <CopyButton text={REQUEST} accessibleName="Copy the example request" />,
  );
  const status = screen.getByRole("status");

  await screen
    .getByRole("button", { name: "Copy the example request" })
    .click();

  await expect.element(status).toHaveTextContent(/^Copied$/);
  await expect.element(screen.getByText("Copied")).toBeVisible();
});

test("a copy the clipboard refuses shows the failure message in the status region", async () => {
  refuseCopies();
  const screen = await render(
    <CopyButton text={REQUEST} accessibleName="Copy the example request" />,
  );

  await screen
    .getByRole("button", { name: "Copy the example request" })
    .click();

  await expect.element(screen.getByText(COPY_FAILED_MESSAGE)).toBeVisible();
  const status = screen.getByRole("status");
  await expect.element(status).toHaveTextContent(COPY_FAILED_MESSAGE);
  await expect.element(status).not.toHaveTextContent("Copied");
});

test('a second press in a row announces "Copied" again', async () => {
  const writeText = acceptCopies();
  const screen = await render(
    <CopyButton text={REQUEST} accessibleName="Copy the example request" />,
  );
  const copy = screen.getByRole("button", { name: "Copy the example request" });
  const status = screen.getByRole("status");
  await copy.click();
  await expect.element(status).toHaveTextContent("Copied");

  // A live region is announced when content is added to it. Text that stays as it was is not.
  const added: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        added.push(node.textContent ?? "");
      }
    }
  });
  observer.observe(status.element(), { childList: true, subtree: true });
  await copy.click();

  await expect.poll(() => added).toEqual(["Copied"]);
  observer.disconnect();
  await expect.element(status).toHaveTextContent(/^Copied$/);
  expect(writeText).toHaveBeenCalledTimes(2);
});

test("a copy that works after one that was refused replaces the failure message", async () => {
  const writeText = refuseCopies();
  const screen = await render(
    <CopyButton text={REQUEST} accessibleName="Copy the example request" />,
  );
  const copy = screen.getByRole("button", { name: "Copy the example request" });
  const status = screen.getByRole("status");
  await copy.click();
  await expect.element(status).toHaveTextContent(COPY_FAILED_MESSAGE);

  writeText.mockResolvedValue(undefined);
  await copy.click();

  await expect.element(status).toHaveTextContent(/^Copied$/);
});

test("new text to copy starts with an empty status", async () => {
  const writeText = acceptCopies();
  const screen = await render(
    <CopyButton text="first" accessibleName="Copy the value" />,
  );
  await screen.getByRole("button", { name: "Copy the value" }).click();
  await expect.element(screen.getByRole("status")).toHaveTextContent("Copied");

  await screen.rerender(
    <CopyButton text="second" accessibleName="Copy the value" />,
  );

  await expect.element(screen.getByRole("status")).toHaveTextContent("");
  await screen.getByRole("button", { name: "Copy the value" }).click();
  await expect.element(screen.getByRole("status")).toHaveTextContent("Copied");
  expect(writeText).toHaveBeenLastCalledWith("second");
});

test("the status takes the text colour of whatever holds it", async () => {
  acceptCopies();
  const screen = await render(
    <div style={{ color: "var(--positive)" }}>
      <CopyButton text={REQUEST} accessibleName="Copy the example request" />
    </div>,
  );

  await screen
    .getByRole("button", { name: "Copy the example request" })
    .click();

  const status = screen.getByRole("status");
  await expect.element(status).toHaveTextContent("Copied");
  const holder = status.element().parentElement;
  expect(holder).not.toBeNull();
  expect(getComputedStyle(status.element()).color).toBe(
    getComputedStyle(holder ?? status.element()).color,
  );
});
