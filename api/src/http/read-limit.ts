import type { Session } from "../auth/auth";
import { type ProblemDetails, ProblemError } from "./problem";
import { publisherLimitKey } from "./rate-limits";

// The read limits (ADR 0006): browse, search and the listing read share BROWSE_LIMIT, and
// version reads use VERSION_LIMIT. Each is checked per client. A signed-in reader is keyed by
// publisher identity from the signed session cookie, with no database read. An anonymous reader
// is keyed by the connecting address Cloudflare reports, with IPv6 grouped by its /64.

/** The header Cloudflare sets to the connecting client's address. */
export const connectingAddressHeader = "CF-Connecting-IP";

/**
 * The key every request with no connecting address shares, so it is still limited. It holds no
 * colon or dot, so it never matches an address key or a publisher key.
 */
export const fallbackClientKey = "no-connecting-address";

/** The seconds a limited client waits before trying again: the read limits' period. */
export const readLimitRetrySeconds = 60;

/** The Problem Details type of the read-limit answer, shared by browse, listing and version reads. */
export const readLimitedType = "https://durables.dev/problems/read-limited";

/** The read-limit answer's body. `retryAfter` holds the same seconds as the Retry-After header. */
export interface ReadLimitedProblem extends ProblemDetails {
  type: typeof readLimitedType;
  status: 429;
  /** Seconds until the client can try again. */
  retryAfter: number;
}

/** The refusal when a client has used up a read limit. Each site page words its own message. */
export const readLimited = () => {
  const extensions: Pick<ReadLimitedProblem, "retryAfter"> = {
    retryAfter: readLimitRetrySeconds,
  };
  return new ProblemError({
    type: readLimitedType,
    status: 429,
    title: "Read limit reached",
    detail: `Too many requests in a short time. Try again in ${readLimitRetrySeconds} seconds.`,
    extensions,
    headers: { "Retry-After": String(readLimitRetrySeconds) },
  });
};

const hexDigits = "0123456789abcdef";

/** One IPv6 group of one to four hex digits, as a number, or undefined when it is not one. */
const hexGroup = (text: string): number | undefined =>
  text.length >= 1 &&
  text.length <= 4 &&
  [...text.toLowerCase()].every((digit) => hexDigits.includes(digit))
    ? Number.parseInt(text, 16)
    : undefined;

/** The two 16-bit groups of a dotted IPv4 address, or undefined when it is not one. */
const ipv4Groups = (text: string): number[] | undefined => {
  const octets = text.split(".");
  const values = octets.map((octet) =>
    octet.length >= 1 &&
    octet.length <= 3 &&
    [...octet].every((digit) => digit >= "0" && digit <= "9")
      ? Number(octet)
      : Number.NaN,
  );
  if (values.length !== 4 || values.some((value) => !(value <= 255))) {
    return undefined;
  }
  const [a = 0, b = 0, c = 0, d = 0] = values;
  return [a * 256 + b, c * 256 + d];
};

/** The groups of a colon-separated run, with a dotted IPv4 tail allowed when `last` is true. */
const groupsOf = (run: string, last: boolean): number[] | undefined => {
  if (run === "") {
    return [];
  }
  const parts = run.split(":");
  const groups: number[] = [];
  for (const [index, part] of parts.entries()) {
    if (last && index === parts.length - 1 && part.includes(".")) {
      const tail = ipv4Groups(part);
      if (tail === undefined) {
        return undefined;
      }
      groups.push(...tail);
      continue;
    }
    const group = hexGroup(part);
    if (group === undefined) {
      return undefined;
    }
    groups.push(group);
  }
  return groups;
};

/** The eight 16-bit groups of an IPv6 address, or undefined when it does not parse. */
const ipv6Groups = (address: string): number[] | undefined => {
  const [withoutZone = ""] = address.split("%");
  const halves = withoutZone.split("::");
  if (halves.length > 2) {
    return undefined;
  }
  const [head = "", tail] = halves;
  if (tail === undefined) {
    const groups = groupsOf(head, true);
    return groups?.length === 8 ? groups : undefined;
  }
  const before = groupsOf(head, false);
  const after = groupsOf(tail, true);
  if (before === undefined || after === undefined) {
    return undefined;
  }
  const missing = 8 - before.length - after.length;
  return missing >= 1
    ? [...before, ...Array<number>(missing).fill(0), ...after]
    : undefined;
};

/** True for ::ffff:0:0/96, where an IPv6 address carries an IPv4 one. */
const isIpv4Mapped = (groups: readonly number[]): boolean =>
  groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;

/**
 * The key for a connecting address. IPv4 is used as it is. IPv6 is grouped by its /64, so one
 * client cannot rotate through its own addresses for a new budget. An IPv4-mapped IPv6 address
 * is keyed by its IPv4 address. An IPv6 value that does not parse is used as it is.
 */
export const addressLimitKey = (address: string): string => {
  if (!address.includes(":")) {
    return address;
  }
  const groups = ipv6Groups(address);
  if (groups === undefined) {
    return address.toLowerCase();
  }
  if (isIpv4Mapped(groups)) {
    const [high = 0, low = 0] = groups.slice(6);
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(":")}::/64`;
};

/**
 * The client a read is counted against: the publisher identity for a signed-in reader, otherwise
 * the connecting address, otherwise the shared fallback key.
 */
export const clientLimitKey = ({
  address,
  session,
}: {
  address: string | undefined;
  session: Pick<Session, "provider" | "providerAccountId"> | undefined;
}): string => {
  if (session !== undefined) {
    return publisherLimitKey(session);
  }
  const trimmed = address?.trim();
  return trimmed ? addressLimitKey(trimmed) : fallbackClientKey;
};

/** What the read-limit helper needs from a request: its headers and its session. */
export interface ReadLimitRequest {
  req: { header(name: string): string | undefined };
  var: { auth: { session(): Promise<Session | undefined> } };
}

/**
 * The read limit, for a route to call with a rate-limit binding and its request. It checks the
 * limit under the request's client key and throws the read-limit problem when refused. The
 * session is read from its signed cookie only, never the database. A session that cannot be
 * read, including when the signing key is missing, keys the request by address instead.
 */
export const limitRead = async (
  limit: RateLimit,
  c: ReadLimitRequest,
): Promise<void> => {
  const session = await c.var.auth.session().catch((error: unknown) => {
    if (error instanceof ProblemError) {
      return undefined;
    }
    throw error;
  });
  const key = clientLimitKey({
    address: c.req.header(connectingAddressHeader),
    session,
  });
  const { success } = await limit.limit({ key });
  if (!success) {
    throw readLimited();
  }
};
