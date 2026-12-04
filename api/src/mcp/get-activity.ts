import {
  compareVersionNumbers,
  handleFormatSchema,
  listingNameSchema,
  versionNumberSchema,
} from "@durables/schemas";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { formatAddress, shownRemoval } from "../activities/responses";
import type {
  ListingKey,
  ListingVersion,
  ListingVersions,
  Storage,
  Version,
  VersionDocument,
} from "../storage/storage";
import {
  buildAnswer,
  readOnlyAnnotations,
  toolDescription,
  toolResult,
  type ActivityAnswer,
  type ActivityFields,
  type Answer,
  type DurablesFields,
} from "./answer";
import { limitToolRead } from "./read-limit";
import type { ToolRegistration } from "./server";

// The get_activity tool (ADR 0016): one activity by its address, with its code, detected facts
// and Implement snippets. It reads storage directly and combines the version with its listing,
// so its answer carries state that can change: the listing's removal, the version's deprecation
// and its current description. It is not a version endpoint. Nothing here is stored in a cache
// or sets a cache header, and the version route's year-long cache is untouched (ADR 0006).

/** The tool's name, as an agent calls it. */
export const getActivityName = "get_activity";

/** What the tool does, ahead of the warning about publisher-written text in its description. */
export const getActivityPurpose = [
  "Fetches one activity from Durables by its address: handle/name@version, or handle/name for the latest version.",
  "The latest version is the highest version number, even when that version is deprecated.",
  "The answer carries the activity's address, its publisher's handle, its SDK, chips and detected facts, with its code and Implement snippets.",
  "It says when the listing was removed from search and by whom, and when the version is deprecated and which address replaces it.",
].join(" ");

/** The address an agent asked for. The version is undefined when it asked for the latest. */
export interface RequestedAddress extends ListingKey {
  version: string | undefined;
}

/** The outcome of reading an address as text: its parts, or why it is refused. */
export type ParsedAddress =
  { ok: true; address: RequestedAddress } | { ok: false; message: string };

/** The refusal for text that is not an address at all. */
export const addressFormatMessage =
  "Give the address as handle/name or handle/name@version, such as ada/charge-card or ada/charge-card@1.2.0.";

const refused = (part: string, message: string): ParsedAddress => ({
  ok: false,
  message: `The ${part} in the address is not valid. ${message}`,
});

/** The first message a shared schema refuses a part of the address with. */
const refusalOf = (schema: z.ZodType, value: string): string | undefined => {
  const parsed = schema.safeParse(value);
  return parsed.success
    ? undefined
    : (parsed.error.issues[0]?.message ?? addressFormatMessage);
};

/**
 * Reads `handle/name` or `handle/name@version`. The handle and the name are checked with the
 * shared handle and listing-name schemas, and a version with the shared version-number schema.
 * Nothing is trimmed or lowercased, so an address with an uppercase letter or a space is
 * refused, never corrected. No refusal repeats the text it was given.
 */
export const parseActivityAddress = (text: string): ParsedAddress => {
  const slash = text.indexOf("/");
  if (slash === -1) {
    return { ok: false, message: addressFormatMessage };
  }
  const handle = text.slice(0, slash);
  const rest = text.slice(slash + 1);
  const at = rest.indexOf("@");
  const name = at === -1 ? rest : rest.slice(0, at);
  const version = at === -1 ? undefined : rest.slice(at + 1);

  const handleRefusal = refusalOf(handleFormatSchema, handle);
  if (handleRefusal !== undefined) {
    return refused("handle", handleRefusal);
  }
  const nameRefusal = refusalOf(listingNameSchema, name);
  if (nameRefusal !== undefined) {
    return refused("name", nameRefusal);
  }
  if (version !== undefined) {
    const versionRefusal = refusalOf(versionNumberSchema, version);
    if (versionRefusal !== undefined) {
      return refused("version", versionRefusal);
    }
  }
  return { ok: true, address: { handle, name, version } };
};

/**
 * The tool's one input. A call with an address `parseActivityAddress` refuses never reaches the
 * tool, and the tool receives the address already split into its parts.
 */
export const activityAddressSchema = z
  .string()
  .describe(
    "The activity's address: handle/name@version, or handle/name for the latest version. Lowercase, exactly as Durables shows it.",
  )
  .transform((text, context): RequestedAddress => {
    const parsed = parseActivityAddress(text);
    if (!parsed.ok) {
      context.issues.push({
        code: "custom",
        message: parsed.message,
        input: text,
      });
      return z.NEVER;
    }
    return parsed.address;
  });

/** The address as it was asked for: `handle/name@version`, or `handle/name` with no version. */
export const formatRequestedAddress = ({
  handle,
  name,
  version,
}: RequestedAddress): string =>
  version === undefined
    ? `${handle}/${name}`
    : formatAddress({ handle, name, version });

/**
 * The tool error when no activity is at the address: no listing, no such version, or a version
 * whose document is missing. It repeats the address it was asked for, as the API's not-found
 * answer does, and carries no publisher.
 */
export const noSuchActivity = (
  requested: RequestedAddress,
): CallToolResult => ({
  content: [
    {
      type: "text",
      text: `No activity is published at ${formatRequestedAddress(requested)}.`,
    },
  ],
  isError: true,
});

/**
 * The latest of a listing's versions: the highest version number, compared as numbers, so
 * 1.10.0 is above 1.9.0. A deprecated version counts like any other, as the site treats it.
 * Undefined when there are no versions.
 */
export const latestVersion = (
  versions: readonly ListingVersion[],
): ListingVersion | undefined =>
  versions.reduce<ListingVersion | undefined>(
    (highest, candidate) =>
      highest === undefined ||
      compareVersionNumbers(candidate.version, highest.version) > 0
        ? candidate
        : highest,
    undefined,
  );

/**
 * The version of a listing an address asks for: the one it names, or the latest when it names
 * none. Undefined when the listing has no such version.
 */
export const requestedVersion = (
  versions: readonly ListingVersion[],
  version: string | undefined,
): ListingVersion | undefined =>
  version === undefined
    ? latestVersion(versions)
    : versions.find((candidate) => candidate.version === version);

/** Everything storage holds about one version, with its listing. */
export interface StoredActivity {
  /** The listing: who removed it from search, and its chips. */
  listing: ListingVersions;
  /** The version's state that can change: its description and deprecation. */
  state: ListingVersion;
  /** The version's row: the fields that never change. */
  version: Version;
  /** The version's document: its code, detected facts and snippets. */
  document: VersionDocument;
}

/**
 * One stored activity as the answer builder takes it: Durables' fields apart from the
 * publisher's. A removal when the publisher's account was deleted is answered as the
 * publisher's own, as the site shows it. A deprecated version names its replacement by its full
 * address, or null when it has none.
 */
export const activityFields = ({
  listing,
  state,
  version,
  document,
}: StoredActivity): ActivityFields => ({
  durables: {
    address: formatAddress(version),
    handle: version.handle,
    sdk: version.sdk,
    chips: listing.chips,
    facts: document.facts,
    removedBy: shownRemoval(listing.removedBy),
    deprecated:
      state.deprecation === null
        ? null
        : {
            replacement:
              state.deprecation.replacement === null
                ? null
                : formatAddress({
                    ...version,
                    version: state.deprecation.replacement,
                  }),
          },
  },
  publisher: {
    title: version.title,
    description: state.description,
    code: document.code,
    whatChanged: state.whatChanged,
    deprecationReason: state.deprecation?.reason ?? null,
    snippets: document.snippets,
  },
});

/**
 * What Durables says about an activity's state, in sentences an agent can pass on: that the
 * listing was removed and by whom, and that the version is deprecated and what replaces it.
 * Empty for a listed activity that is not deprecated. The words are Durables' own. The only
 * parts that vary are addresses, which the shared schemas have checked.
 */
export const activityNotes = ({
  address,
  removedBy,
  deprecated,
}: Pick<DurablesFields, "address" | "removedBy" | "deprecated">): string[] => {
  const notes: string[] = [];
  if (removedBy !== undefined && removedBy !== null) {
    const remover = removedBy === "durables" ? "Durables" : "its publisher";
    notes.push(
      `This activity was removed from search by ${remover}. Its address still works.`,
    );
  }
  if (deprecated !== undefined && deprecated !== null) {
    notes.push(
      deprecated.replacement === null
        ? `${address} is deprecated by its publisher. It has no replacement.`
        : `${address} is deprecated by its publisher. Use ${deprecated.replacement} instead.`,
    );
  }
  return notes;
};

/**
 * The body of a get_activity answer: Durables' fields and its notes, then the publisher's
 * fenced block.
 */
export interface GetActivityAnswer extends ActivityAnswer {
  /** Durables' own sentences about removal and deprecation. Empty when there is nothing to say. */
  notes: string[];
}

/** Builds the answer for one stored activity, with a new token on every marker in it. */
export const getActivityAnswer = (
  stored: StoredActivity,
): Answer<GetActivityAnswer> =>
  buildAnswer((activity) => {
    const fields = activityFields(stored);
    const { publisherContent, ...durables } = activity(fields);
    return {
      ...durables,
      notes: activityNotes(fields.durables),
      publisherContent,
    };
  });

/**
 * Reads the activity at an address from storage: the listing with its versions, then the
 * version's row and its document. Undefined when there is no listing, when the listing has no
 * such version, or when the version's document is missing. The database is read first, so a
 * document with no row is never served (ADR 0005).
 */
export const readActivity = async (
  storage: Pick<
    Storage,
    "findListingVersions" | "findVersion" | "readVersionDocument"
  >,
  requested: RequestedAddress,
): Promise<StoredActivity | undefined> => {
  const listing = await storage.findListingVersions(requested);
  if (listing === undefined) {
    return undefined;
  }
  const state = requestedVersion(listing.versions, requested.version);
  if (state === undefined) {
    return undefined;
  }
  const address = {
    handle: listing.handle,
    name: listing.name,
    version: state.version,
  };
  const [version, document] = await Promise.all([
    storage.findVersion(address),
    storage.readVersionDocument(address),
  ]);
  return version === undefined || document === undefined
    ? undefined
    : { listing, state, version, document };
};

/**
 * Registers get_activity. Each call counts against the site's version read limit, keyed by the
 * connecting address, before storage is read (ADR 0006). The tool only reads.
 */
export const getActivity: ToolRegistration = (server, context) => {
  server.registerTool(
    getActivityName,
    {
      description: toolDescription(getActivityPurpose),
      inputSchema: { address: activityAddressSchema },
      annotations: readOnlyAnnotations,
    },
    async ({ address }) => {
      const limited = await limitToolRead(
        context.versionLimit,
        context.address,
      );
      if (limited !== undefined) {
        return limited;
      }
      const stored = await readActivity(context.storage, address);
      return stored === undefined
        ? noSuchActivity(address)
        : toolResult(getActivityAnswer(stored));
    },
  );
};
