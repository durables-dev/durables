import "@/styles/global.css";
import { routes } from "@/app/router";
import { retryQuery } from "@/lib/query-retry";
import { readLimitedType } from "@/lib/read-limit";
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { useState, type ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { TestProviders } from "../../../test/test-providers";
import { worker } from "../../../test/worker";
import { problem, serveChargeCard } from "./test-listing-server";

// The activity page when a read reaches its limit (API map D4, D7, D8, D11).

const versionPath = "/api/activities/:handle/:name/versions/:version";
const listingPath = "/api/activities/:handle/:name";
const versionUrl = "/api/activities/ddieruf/charge-card/versions/1.0.0";
const listingUrl = "/api/activities/ddieruf/charge-card";

const heading = "Too many activities opened in a short time";
const line = "You can open more in a minute.";

/** The read-limit answer, as the API sends it. */
function readLimited() {
  return HttpResponse.json(
    {
      type: readLimitedType,
      title: "Read limit reached",
      status: 429,
      detail: "Too many requests in a short time. Try again in 60 seconds.",
      retryAfter: 60,
    },
    {
      status: 429,
      headers: {
        "Content-Type": "application/problem+json",
        "Retry-After": "60",
      },
    },
  );
}

function refuseVersion(options: { once?: boolean } = {}) {
  worker.use(http.get(versionPath, () => readLimited(), options));
}

function refuseListing(options: { once?: boolean } = {}) {
  worker.use(http.get(listingPath, () => readLimited(), options));
}

const stops: (() => void)[] = [];

// Only the countdown's interval is faked, so the locators' own polling keeps real time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

/** Every read of the version or the listing, by path, in the order they were sent. */
function recordReads() {
  const reads: string[] = [];
  const record = ({ request }: { request: Request }) => {
    const path = new URL(request.url).pathname;
    if (path === versionUrl || path === listingUrl) reads.push(path);
  };
  worker.events.on("request:start", record);
  stops.push(() => {
    worker.events.removeListener("request:start", record);
  });
  return reads;
}

/** Resolves once the fake API has answered the given path. */
function answered(path: string) {
  return new Promise<void>((resolve) => {
    const seen = ({ request }: { request: Request }) => {
      if (new URL(request.url).pathname === path) {
        worker.events.removeListener("response:mocked", seen);
        resolve();
      }
    };
    worker.events.on("response:mocked", seen);
    stops.push(() => {
      worker.events.removeListener("response:mocked", seen);
    });
  });
}

function tick(seconds: number) {
  vi.advanceTimersByTime(seconds * 1000);
}

// The providers App gives every page, with the site's own retry rule.
function AppRetryProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({ defaultOptions: { queries: { retry: retryQuery } } }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

// The real route tree, opened at ddieruf/charge-card@1.0.0 as if typed into the browser.
async function openChargeCard(
  wrapper: (props: { children: ReactNode }) => ReactNode = TestProviders,
) {
  const router = createMemoryRouter(routes, {
    initialEntries: ["/ddieruf/charge-card@1.0.0"],
  });
  return render(<RouterProvider router={router} />, { wrapper });
}

type Screen = Awaited<ReturnType<typeof openChargeCard>>;

function limitHeading(screen: Screen) {
  return screen.getByRole("heading", { level: 1, name: heading, exact: true });
}

function contentTitle(screen: Screen) {
  return screen.getByRole("heading", { level: 1, name: "Charge card" });
}

async function expectMessage(screen: Screen) {
  const status = screen.getByRole("main").getByRole("status");
  await expect
    .element(status.getByRole("heading", { level: 1, name: heading }))
    .toBeVisible();
  await expect.element(status.getByText(line, { exact: true })).toBeVisible();
  const button = screen.getByRole("button", {
    name: "Try again in 60 seconds",
    exact: true,
  });
  await expect.element(button).toBeDisabled();
}

test("a refused version read shows the limit message in place of the page content", async () => {
  serveChargeCard();
  refuseVersion();

  const screen = await openChargeCard();

  await expectMessage(screen);
  await expect.element(contentTitle(screen)).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("heading", { name: "Something went wrong" }))
    .not.toBeInTheDocument();
  await expect.poll(() => document.title).toBe(`${heading} · Durables`);
});

test("a refused version read keeps the site header", async () => {
  serveChargeCard();
  refuseVersion();

  const screen = await openChargeCard();

  await expect.element(limitHeading(screen)).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Durables home" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Contribute", exact: true }))
    .toBeVisible();
});

test("a refused listing read shows the same message in the same place", async () => {
  serveChargeCard();
  refuseVersion();
  const versionRefused = await openChargeCard();
  await expectMessage(versionRefused);
  const versionPlace = limitHeading(versionRefused)
    .element()
    .getBoundingClientRect();
  await versionRefused.unmount();

  serveChargeCard();
  refuseListing();
  const listingRefused = await openChargeCard();

  await expectMessage(listingRefused);
  await expect.element(contentTitle(listingRefused)).not.toBeInTheDocument();
  const listingPlace = limitHeading(listingRefused)
    .element()
    .getBoundingClientRect();
  expect(listingPlace.toJSON()).toEqual(versionPlace.toJSON());
});

test("Try again after a refused listing read requests only the listing", async () => {
  serveChargeCard();
  refuseListing({ once: true });
  const screen = await openChargeCard();
  await expectMessage(screen);
  tick(60);
  const reads = recordReads();

  await screen.getByRole("button", { name: "Try again", exact: true }).click();

  await expect.element(contentTitle(screen)).toBeVisible();
  expect(reads).toEqual([listingUrl]);
});

test("Try again after a refused version read requests only the version", async () => {
  serveChargeCard();
  refuseVersion({ once: true });
  const screen = await openChargeCard();
  await expectMessage(screen);
  tick(60);
  const reads = recordReads();

  await screen.getByRole("button", { name: "Try again", exact: true }).click();

  await expect.element(contentTitle(screen)).toBeVisible();
  expect(reads).toEqual([versionUrl]);
});

test("Try again while the limit still holds shows the message again with a fresh countdown", async () => {
  serveChargeCard();
  refuseListing();
  const screen = await openChargeCard();
  await expectMessage(screen);
  tick(60);
  const retry = screen.getByRole("button", { name: "Try again", exact: true });
  await expect.element(retry).toBeEnabled();
  const reads = recordReads();

  await retry.click();

  await expect
    .element(
      screen.getByRole("button", {
        name: "Try again in 60 seconds",
        exact: true,
      }),
    )
    .toBeDisabled();
  await expect.element(limitHeading(screen)).toBeVisible();
  expect(reads).toEqual([listingUrl]);
  tick(1);
  await expect
    .element(screen.getByRole("main").getByRole("button"))
    .toHaveTextContent(/^Try again in 59 seconds$/);
});

test("a refused background refresh keeps the content and shows no message", async () => {
  serveChargeCard();
  const screen = await openChargeCard();
  await expect.element(contentTitle(screen)).toBeVisible();
  refuseListing();
  refuseVersion();
  const reads = recordReads();
  const listingRefused = answered(listingUrl);
  const versionRefused = answered(versionUrl);

  // Returning to the tab refetches the page's reads.
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await listingRefused;
  await versionRefused;
  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(reads).toEqual(expect.arrayContaining([listingUrl, versionUrl]));
  await expect.element(contentTitle(screen)).toBeVisible();
  await expect.element(limitHeading(screen)).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("heading", { name: "Something went wrong" }))
    .not.toBeInTheDocument();
});

test("returning to the tab after a refused listing read asks for nothing until Try again", async () => {
  serveChargeCard();
  refuseListing();
  const screen = await openChargeCard();
  await expectMessage(screen);
  const reads = recordReads();

  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await new Promise((resolve) => setTimeout(resolve, 200));

  // The version already has data, so it may refresh on focus. Only the listing is checked.
  expect(reads).not.toContain(listingUrl);
  await expect
    .element(
      screen.getByRole("button", {
        name: "Try again in 60 seconds",
        exact: true,
      }),
    )
    .toBeDisabled();
  await expect.element(limitHeading(screen)).toBeVisible();
});

test("a server error still shows the existing failed-load state", async () => {
  serveChargeCard();
  worker.use(http.get(listingPath, () => problem(500)));

  const screen = await openChargeCard();

  await expect
    .element(
      screen.getByRole("heading", { level: 1, name: "Something went wrong" }),
    )
    .toBeVisible();
  await expect
    .element(screen.getByText("This listing could not be loaded."))
    .toBeVisible();
  await expect.element(limitHeading(screen)).not.toBeInTheDocument();
});

test("a 429 that is not the read limit shows the existing failed-load state", async () => {
  serveChargeCard();
  worker.use(
    http.get(versionPath, () =>
      problem(429, { type: "https://durables.dev/problems/publish-limited" }),
    ),
  );

  const screen = await openChargeCard();

  await expect
    .element(
      screen.getByRole("heading", { level: 1, name: "Something went wrong" }),
    )
    .toBeVisible();
  await expect.element(limitHeading(screen)).not.toBeInTheDocument();
});

test("both reads refused shows one message, and Try again requests both", async () => {
  serveChargeCard();
  refuseVersion({ once: true });
  refuseListing({ once: true });

  const screen = await openChargeCard();

  await expectMessage(screen);
  expect(screen.getByRole("heading", { level: 1 }).elements()).toHaveLength(1);
  expect(screen.getByRole("main").getByRole("status").elements()).toHaveLength(
    1,
  );
  expect(
    screen.getByRole("button", { name: /^Try again/ }).elements(),
  ).toHaveLength(1);

  tick(60);
  const reads = recordReads();
  await screen.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.element(contentTitle(screen)).toBeVisible();
  expect([...reads].sort()).toEqual([listingUrl, versionUrl].sort());
});

test("the message appears with no retry before it, under the site's retry rule", async () => {
  serveChargeCard();
  refuseVersion();
  refuseListing();
  const reads = recordReads();

  const screen = await openChargeCard(AppRetryProviders);

  await expectMessage(screen);
  expect([...reads].sort()).toEqual([listingUrl, versionUrl].sort());
  // A retry would follow after about a second. None comes.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect([...reads].sort()).toEqual([listingUrl, versionUrl].sort());
  await expect.element(limitHeading(screen)).toBeVisible();
});
