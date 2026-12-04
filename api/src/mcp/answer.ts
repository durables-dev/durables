import type {
  CallToolResult,
  ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import type {
  LineRef,
  NamedLineRef,
  Provenance,
  RunsAs,
  StoredFacts,
} from "../checks/facts";
import type { RemovalSource, Sdk, Snippet } from "../storage/storage";
import {
  fencePublisherText,
  newMarkerToken,
  publisherTextWarning,
} from "./publisher-text";

// The answer builder both tools use (ADR 0016). Every answer keeps what Durables wrote apart
// from what the publisher wrote. Durables' fields are answered as they are, except the names
// in the detected facts, which come from the publisher's code and are fenced where they sit.
// The publisher's fields sit in their own `publisherContent` block, each one fenced with the
// response's markers (src/mcp/publisher-text.ts). A tool hands the builder plain fields and
// never fences, or leaves unfenced, anything itself.

/** A deprecated version's state, in Durables' own fields. The reason is the publisher's. */
export interface DeprecatedState {
  /** The address of the version to use instead. Null when there is none. */
  replacement: string | null;
}

/**
 * What Durables wrote about an activity, as a tool hands it over. Answered outside
 * `publisherContent`. Nothing here is fenced except the names in `facts` (see `AnswerFacts`).
 */
export interface DurablesFields {
  /** The full address: `handle/name@version`. */
  address: string;
  /** The publisher's handle. */
  handle: string;
  sdk: Sdk;
  /** The listing's chips. Empty when it has none. */
  chips: readonly string[];
  /**
   * The facts the publish-time checks detected, as storage holds them. Left out of an answer
   * that carries none.
   */
  facts?: StoredFacts;
  /**
   * Who took the listing out of search. Null while it is listed. Left out of an answer that
   * carries no removed state.
   */
  removedBy?: RemovalSource | null;
  /**
   * Null when the version is not deprecated. Left out of an answer that carries no deprecated
   * state.
   */
  deprecated?: DeprecatedState | null;
}

/**
 * What the publisher wrote about an activity, as storage holds it. Every field here is fenced
 * inside `publisherContent`. A field that is absent or null is left out of the answer.
 */
export interface PublisherFields {
  title: string;
  description: string;
  /** The code exactly as published. Fenced whole, whatever its length. */
  code?: string;
  /** The What changed note. */
  whatChanged?: string | null;
  /** Why the version was deprecated. */
  deprecationReason?: string | null;
  /** The Implement snippets. Their labels come from the publisher's code, so both are fenced. */
  snippets?: readonly Snippet[];
}

/** One activity for an answer: Durables' fields and the publisher's, still apart and unfenced. */
export interface ActivityFields {
  durables: DurablesFields;
  publisher: PublisherFields;
}

/** One Implement snippet in an answer. Both strings are fenced. */
export interface FencedSnippet {
  name: string;
  code: string;
}

/** The publisher's block of an answer. Every string in it is fenced. */
export interface PublisherContent {
  title: string;
  description: string;
  code?: string;
  whatChanged?: string;
  deprecationReason?: string;
  snippets?: FencedSnippet[];
}

/**
 * The detected facts as an answer carries them: the shape storage holds, in Durables' part of
 * the answer. The strings that come from the publisher's code are fenced with the response's
 * markers: the activity's name, the input and output type names, and each configuration and
 * dependency name. The SDK, how the activity runs, the provenance and every line number are
 * Durables' own closed sets and numbers, and are answered as given.
 */
export interface AnswerFacts {
  sdk: Sdk;
  /** The name is fenced. */
  activity: NamedLineRef;
  /** Fenced. Null stays null. */
  input: string | null;
  /** Fenced. Null stays null. */
  output: string | null;
  runsAs: RunsAs;
  nonRetryableErrors: LineRef[];
  /** Each name is fenced. */
  configurationRead: NamedLineRef[];
  /** Each name is fenced. */
  dependencies: NamedLineRef[];
  heartbeats: LineRef[];
  provenance?: Provenance;
}

/**
 * One activity in an answer: Durables' fields, with the names in the facts fenced, then the
 * publisher's fenced block.
 */
export interface ActivityAnswer extends Omit<DurablesFields, "facts"> {
  facts?: AnswerFacts;
  publisherContent: PublisherContent;
}

/** Turns one activity's fields into its part of the answer being built. */
export type AnswerActivity = (activity: ActivityFields) => ActivityAnswer;

/** One built response. */
export interface Answer<Body> {
  /** The token every marker in this response carries. No other response shares it. */
  readonly token: string;
  readonly body: Body;
}

/**
 * The detected facts for an answer, each one picked out by name, with the strings that come
 * from the publisher's code fenced for the given token. A fact this does not name stays out of
 * the answer, so a string fact added to storage later is answered only once it is decided here
 * whether to fence it.
 */
const answerFacts = (
  {
    sdk,
    activity,
    input,
    output,
    runsAs,
    nonRetryableErrors,
    configurationRead,
    dependencies,
    heartbeats,
    provenance,
  }: StoredFacts,
  token: string,
): AnswerFacts => {
  const fence = (text: string) => fencePublisherText(text, token);
  const fencedName = ({ name, line }: NamedLineRef): NamedLineRef => ({
    name: fence(name),
    line,
  });
  const lineOnly = ({ line }: LineRef): LineRef => ({ line });
  return {
    sdk,
    activity: fencedName(activity),
    input: input === null ? null : fence(input),
    output: output === null ? null : fence(output),
    runsAs,
    nonRetryableErrors: nonRetryableErrors.map(lineOnly),
    configurationRead: configurationRead.map(fencedName),
    dependencies: dependencies.map(fencedName),
    heartbeats: heartbeats.map(lineOnly),
    ...(provenance === undefined ? {} : { provenance }),
  };
};

/**
 * Durables' fields, picked out by name. An object that carries more than these, such as a
 * storage row with its title, passes none of the rest into Durables' part of the answer. The
 * names in the facts are fenced for the given token (see `answerFacts`).
 */
const durablesFields = (
  { address, handle, sdk, chips, facts, removedBy, deprecated }: DurablesFields,
  token: string,
): Omit<ActivityAnswer, "publisherContent"> => ({
  address,
  handle,
  sdk,
  chips: [...chips],
  ...(facts === undefined ? {} : { facts: answerFacts(facts, token) }),
  ...(removedBy === undefined ? {} : { removedBy }),
  ...(deprecated === undefined
    ? {}
    : {
        deprecated:
          deprecated === null ? null : { replacement: deprecated.replacement },
      }),
});

/** The publisher's block, with every field that is present fenced for the given token. */
const publisherContent = (
  {
    title,
    description,
    code,
    whatChanged,
    deprecationReason,
    snippets,
  }: PublisherFields,
  token: string,
): PublisherContent => {
  const fence = (text: string) => fencePublisherText(text, token);
  return {
    title: fence(title),
    description: fence(description),
    ...(code === undefined ? {} : { code: fence(code) }),
    ...(whatChanged === undefined || whatChanged === null
      ? {}
      : { whatChanged: fence(whatChanged) }),
    ...(deprecationReason === undefined || deprecationReason === null
      ? {}
      : { deprecationReason: fence(deprecationReason) }),
    ...(snippets === undefined
      ? {}
      : {
          snippets: snippets.map(({ label, code: snippetCode }) => ({
            name: fence(label),
            code: fence(snippetCode),
          })),
        }),
  };
};

/**
 * Builds one response. `compose` lays out the answer's body, and turns each activity it holds
 * into its part of the answer with the function it is given: one activity for `get_activity`, a
 * list for `search`. Every marker in the response carries one token, made here, and each call
 * makes a new one, so two responses built in the same request never share a token.
 */
export const buildAnswer = <Body>(
  compose: (activity: AnswerActivity) => Body,
): Answer<Body> => {
  const token = newMarkerToken();
  return {
    token,
    body: compose(({ durables, publisher }) => ({
      ...durablesFields(durables, token),
      publisherContent: publisherContent(publisher, token),
    })),
  };
};

/** A built response as a tool answers it: the body as one block of JSON text. */
export const toolResult = (answer: Answer<unknown>): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(answer.body) }],
});

/** A tool's description: what the tool does, then the warning about publisher-written text. */
export const toolDescription = (purpose: string): string =>
  `${purpose}\n\n${publisherTextWarning}`;

/** The annotation both tools carry. They only read (ADR 0016). */
export const readOnlyAnnotations: ToolAnnotations = { readOnlyHint: true };
