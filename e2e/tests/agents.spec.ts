import { expect, test } from "../fixtures";

const agentsHeading = "Durables for coding agents";
const homeLink = "Using with coding agents";

// The agents page is for anyone, so it is reached as an anonymous visitor.
test.use({ storageState: { cookies: [], origins: [] } });

test("the home page's Using with coding agents link opens the agents page and no dialog", async ({
  page,
  expectAccessible,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Temporal activities, ready to use.",
    }),
  ).toBeVisible();
  const main = page.getByRole("main");
  // It sits with the two explanations, which are buttons. This one is a link.
  await expect(
    main.getByRole("button", { name: "What is Temporal?" }),
  ).toBeVisible();
  await expect(
    main.getByRole("button", { name: "What is an activity?" }),
  ).toBeVisible();
  await expect(main.getByRole("button", { name: homeLink })).toHaveCount(0);
  // A link with an address of its own, so the browser can open it in a new tab.
  const link = main.getByRole("link", { name: homeLink, exact: true });
  await expect(link).toHaveAttribute("href", "/agents");

  await link.click();

  await expect(page).toHaveURL("/agents");
  await expect(
    main.getByRole("heading", { level: 1, name: agentsHeading }),
  ).toBeVisible();
  await expect(page).toHaveTitle("For Agents · Durables");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectAccessible();
});

for (const scheme of ["dark", "light"] as const) {
  test(`the agents page, opened at its address under a ${scheme} colour scheme, passes the accessibility scan`, async ({
    page,
    expectAccessible,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/agents");

    await expect(
      page
        .getByRole("main")
        .getByRole("heading", { level: 1, name: agentsHeading }),
    ).toBeVisible();
    await expectAccessible();
  });
}
