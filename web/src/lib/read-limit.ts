import { z } from "zod";
import { problemFrom } from "./problem";

// The read-limit answer (api: http/read-limit.ts): browse, search, listing and version reads
// refuse a client over its limit with this Problem Details type. The site cannot read response
// headers, so the seconds come from the body's `retryAfter`, which matches Retry-After.

/** The Problem Details type of the read-limit answer. */
export const readLimitedType = "https://durables.dev/problems/read-limited";

/** The seconds to wait when the answer does not say: the read limits' period. */
export const defaultReadLimitSeconds = 60;

const retryAfterSchema = z.number().int().positive();

/** A read the API refused because the client reached a read limit. */
export interface ReadLimit {
  /** Seconds until the client can try again. */
  seconds: number;
}

/**
 * The read limit an API call was refused by, or undefined when the error is anything else,
 * including a 429 of another type such as publishing's.
 */
export function readLimitFrom(error: unknown): ReadLimit | undefined {
  const problem = problemFrom(error);
  if (problem?.type !== readLimitedType) return undefined;
  const retryAfter = retryAfterSchema.safeParse(problem["retryAfter"]);
  return {
    seconds: retryAfter.success ? retryAfter.data : defaultReadLimitSeconds,
  };
}

/**
 * Whether a query refetches on focus or reconnect. It doesn't while its last answer is a
 * read-limit refusal: the visitor's Try again asks again instead.
 */
export function refetchUnlessReadLimited(query: {
  state: { error: unknown };
}): boolean {
  return readLimitFrom(query.state.error) === undefined;
}
