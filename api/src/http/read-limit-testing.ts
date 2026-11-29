// Test-only helpers for integration tests that make limited reads. Never import this from a route.

/**
 * A connecting address no other test uses. Reads are limited per client (ADR 0006), so a test
 * that brings its own address starts with a full budget and spends no one else's.
 */
export const freshAddress = (): string => {
  const [a = 0, b = 0, c = 0] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${a}.${b}.${c}`;
};
