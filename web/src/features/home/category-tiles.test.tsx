import "@/styles/global.css";
import { searchAddress } from "@/lib/search-address";
import { categories, type CategoryName } from "@durables/schemas";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { CategoryTiles } from "./category-tiles";

/** A tile choice the tiles reported, with the address showing when it was reported. */
interface Choice {
  category: CategoryName;
  at: string;
}

// The tiles are links, so they render inside a router. The results address is a stand-in
// page, so a test sees the tile open it.
async function renderTiles() {
  const choices: Choice[] = [];
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: (
          <CategoryTiles
            onChoose={(category) => {
              const { pathname, search } = router.state.location;
              choices.push({ category, at: pathname + search });
            }}
          />
        ),
      },
      { path: "/search", element: <h1>Results</h1> },
    ],
    { initialEntries: ["/"] },
  );
  const screen = await render(<RouterProvider router={router} />);
  return { router, screen, choices };
}

type Rendered = Awaited<ReturnType<typeof renderTiles>>;

function tile({ screen }: Rendered, name: string) {
  return screen
    .getByRole("region", { name: "Browse by category" })
    .getByRole("link", { name, exact: true });
}

function landedAt({ router }: Rendered) {
  const { pathname, search } = router.state.location;
  return pathname + search;
}

test("each tile still links to its category's results address", async () => {
  const rendered = await renderTiles();

  for (const { name } of categories) {
    await expect
      .element(tile(rendered, name))
      .toHaveAttribute("href", searchAddress({ category: name }));
  }
});

test("pressing the Payments tile reports one Payments choice on the home page, then opens its results", async () => {
  const rendered = await renderTiles();

  await tile(rendered, "Payments").click();

  await expect
    .element(rendered.screen.getByRole("heading", { name: "Results" }))
    .toBeVisible();
  expect(landedAt(rendered)).toBe("/search?category=Payments");
  expect(rendered.choices).toEqual([{ category: "Payments", at: "/" }]);
});

test("each tile reports its own category's name", async () => {
  for (const { name } of categories) {
    const rendered = await renderTiles();

    await tile(rendered, name).click();

    await expect
      .element(rendered.screen.getByRole("heading", { name: "Results" }))
      .toBeVisible();
    expect(rendered.choices).toEqual([{ category: name, at: "/" }]);
    await rendered.screen.unmount();
  }
});

test("activating a tile from the keyboard reports the choice, as a click does", async () => {
  const rendered = await renderTiles();

  tile(rendered, "Messaging").element().focus();
  await userEvent.keyboard("{Enter}");

  await expect
    .element(rendered.screen.getByRole("heading", { name: "Results" }))
    .toBeVisible();
  expect(landedAt(rendered)).toBe("/search?category=Messaging");
  expect(rendered.choices).toEqual([{ category: "Messaging", at: "/" }]);
});
