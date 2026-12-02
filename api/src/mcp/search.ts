import { categories, chipNames } from "@durables/schemas";
import { z } from "zod";
import {
  BROWSE_BATCH_SIZE,
  chipGroups,
  MAX_WORDS_LENGTH,
  searchWords,
  wordsMessage,
} from "../activities/browse-request";
import { formatAddress } from "../activities/responses";
import { sdks } from "../sdks/sdk-list";
import type { BrowseFilter, BrowseListing } from "../storage/storage";
import {
  buildAnswer,
  readOnlyAnnotations,
  toolDescription,
  toolResult,
  type ActivityAnswer,
  type ActivityFields,
  type Answer,
} from "./answer";
import { limitToolRead } from "./read-limit";
import type { ToolRegistration } from "./server";

// The `search` tool (ADR 0016). It reuses the site's browse read and chip grouping as they are,
// so it narrows as the site does and leaves out removed listings. Unlike the site, it refuses a
// name its lists do not know, answers one batch with no next page, and answers through the
// answer builder, so the publisher's title and description are fenced.

/** The tool's name, as an agent calls it. */
export const searchToolName = "search";

/** The most results one search answers. There is no next page (ADR 0016). */
export const SEARCH_RESULT_LIMIT = BROWSE_BATCH_SIZE;

/** The category names on the shared list, in its order. */
export const categoryNames = categories.map(({ name }) => name);

/**
 * The refusal for a name a list does not know. It names the value sent and the names the list
 * holds, and nothing else: no address and no publisher. A value that is not text is not echoed.
 */
const unknownName =
  (kind: string, names: readonly string[]) =>
  ({ input }: { input?: unknown }): string =>
    `${typeof input === "string" ? `Unknown ${kind} ${JSON.stringify(input)}.` : `The ${kind} must be text.`} The valid names are: ${names.join(", ")}`;

/**
 * The tool's input. Every field is optional. The SDK, chip and category names are closed lists,
 * so the input schema an agent reads names every valid value, and a name off its list is refused
 * and never ignored. A field the tool does not have is refused too. The text is held to the
 * length the site's search box allows.
 */
export const searchInput = z.strictObject({
  text: z
    .string({ error: wordsMessage })
    .max(MAX_WORDS_LENGTH, { error: wordsMessage })
    .optional()
    .describe(
      "Words to search for, separated by spaces. Every word must appear in the activity's title, description, address, SDK or chips.",
    ),
  sdk: z
    .enum(sdks, { error: unknownName("SDK", sdks) })
    .optional()
    .describe("The Temporal SDK the activity is written for."),
  chip: z
    .array(z.enum(chipNames, { error: unknownName("chip", chipNames) }))
    .optional()
    .describe(
      "Chips to narrow by. A chip is an integration or a workflow pattern. Chips in the same category match an activity with any one of them, and chips in different categories must each match. Any chip replaces the category.",
    ),
  category: z
    .enum(categoryNames, { error: unknownName("category", categoryNames) })
    .optional()
    .describe(
      "A category: a heading over a group of chips. It matches an activity with any chip under it. It has no effect when a chip is sent.",
    ),
});

export type SearchInput = z.output<typeof searchInput>;

/** What the tool does, for its description. The publisher-text warning follows it. */
export const searchPurpose = [
  "Searches the activities published on Durables by text, Temporal SDK, chip and category.",
  `It answers at most ${SEARCH_RESULT_LIMIT} results, most relevant first, or newest first when no text is sent. Narrow the search to see others.`,
  "Every filter is optional, and a search with none answers the newest activities.",
  "A chip is an integration or a workflow pattern, and a category is a heading over a group of chips. A chip replaces a category: when both are sent, the category has no effect.",
  "Each result carries the activity's address as handle/name@version, its publisher's handle, its SDK and its chips, with the publisher's title and description in publisherContent. No result carries code.",
].join(" ");

/**
 * What the browse read narrows by for one search: the words in the text, the one SDK, and the
 * chip groups as the site builds them, so a chosen chip replaces the category. One batch, from
 * the start.
 */
export const searchFilter = ({
  text,
  sdk,
  chip,
  category,
}: SearchInput): BrowseFilter => ({
  words: searchWords(text ?? ""),
  sdks: sdk === undefined ? [] : [sdk],
  chipGroups: chipGroups(chip, category),
  limit: SEARCH_RESULT_LIMIT,
});

/**
 * One browse result as the answer builder takes it. Durables' fields are the address, the
 * publisher's handle, the SDK and the listing's chips. The publisher's are the title and the
 * description. Nothing else of the listing is answered.
 */
export const searchResultFields = (listing: BrowseListing): ActivityFields => ({
  durables: {
    address: formatAddress(listing),
    handle: listing.handle,
    sdk: listing.sdk,
    chips: listing.integrations,
  },
  publisher: { title: listing.title, description: listing.description },
});

/** What `search` answers: its results in order. It names no count, cursor or next page. */
export interface SearchAnswer {
  results: ActivityAnswer[];
}

/** The answer for the listings a search found, at most `SEARCH_RESULT_LIMIT` of them. */
export const searchAnswer = (
  listings: readonly BrowseListing[],
): Answer<SearchAnswer> =>
  buildAnswer((activity) => ({
    results: listings
      .slice(0, SEARCH_RESULT_LIMIT)
      .map((listing) => activity(searchResultFields(listing))),
  }));

/**
 * Registers `search`. Each call that reaches the tool counts against the browse read limit the
 * site's browse and search share, keyed by connecting address, before the database is read.
 */
export const search: ToolRegistration = (
  server,
  { storage, browseLimit, address },
) => {
  server.registerTool(
    searchToolName,
    {
      description: toolDescription(searchPurpose),
      inputSchema: searchInput,
      annotations: readOnlyAnnotations,
    },
    async (input) => {
      const refused = await limitToolRead(browseLimit, address);
      if (refused !== undefined) {
        return refused;
      }
      const { listings } = await storage.browseListings(searchFilter(input));
      return toolResult(searchAnswer(listings));
    },
  );
};
