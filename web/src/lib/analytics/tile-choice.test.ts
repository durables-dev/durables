import { categories } from "@durables/schemas";
import { expect, test } from "vitest";
import { hitParams } from "./hit";
import { tileChoiceHit } from "./tile-choice";

test("the event is named select_category_tile", () => {
  expect(tileChoiceHit("Payments").event).toBe("select_category_tile");
});

test.each(categories.map(({ name }) => name))(
  "the %s tile's event carries tile_category with the category's name, and nothing else",
  (name) => {
    const hit = tileChoiceHit(name);

    expect(hit.params).toEqual({ tile_category: name });
    expect(hitParams(hit.params)).toEqual({ tile_category: name });
  },
);

test("the event sets no address or title of its own, so it keeps the home page's", () => {
  expect(tileChoiceHit("Payments")).not.toHaveProperty("context");
});
