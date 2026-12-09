import type { AnalyticsHit } from "./hit";

/** The event sent when a visitor chooses a home page category tile. */
export const tileChoiceEvent = "select_category_tile";

/**
 * The event for choosing a home page tile: its one parameter is the category's name, as the
 * shared category list names it. It sets no context, so it uses the home page's cleaned
 * address and fixed title, already set by the home page's view.
 */
export function tileChoiceHit(category: string): AnalyticsHit {
  return { event: tileChoiceEvent, params: { tile_category: category } };
}
