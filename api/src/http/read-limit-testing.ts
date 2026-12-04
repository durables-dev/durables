import { readLimitRetrySeconds } from "./read-limit";

// Test-only helpers for integration tests that make limited reads. Never import this from a route.

/** The read limits' period in milliseconds: the length of one of the local limiter's windows. */
const windowMs = readLimitRetrySeconds * 1000;

/**
 * The time a test that fills a limit needs left in the window. Filling the browse limit takes
 * about a second, and a hook may wait this long within its 10-second timeout.
 */
const roomNeededMs = 5000;

/**
 * Waits, when the current window is nearly over, until the next one starts. The local rate-limit
 * binding counts in windows aligned to the clock's minutes, and every count starts again when a
 * minute ends. A test whose reads cross a minute would find its client's budget refilled and the
 * read it expects refused answered. A suite that fills a real limit runs this before each test.
 */
export const waitForRoomInWindow = async (): Promise<void> => {
  const left = windowMs - (Date.now() % windowMs);
  if (left < roomNeededMs) {
    await new Promise((resolve) => setTimeout(resolve, left + 100));
  }
};

/**
 * A connecting address no other test uses. Reads are limited per client (ADR 0006), so a test
 * that brings its own address starts with a full budget and spends no one else's.
 */
export const freshAddress = (): string => {
  const [a = 0, b = 0, c = 0] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${a}.${b}.${c}`;
};
