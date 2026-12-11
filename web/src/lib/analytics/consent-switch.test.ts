import { describe, expect, test } from "vitest";
import type { AnalyticsChoice } from "./choice";
import {
  consentSwitch,
  initialAnalyticsState,
  type AnalyticsState,
} from "./consent-switch";

const production = "durables.dev";

/** The state after following each choice in turn from a fresh page. */
function after(choices: AnalyticsChoice[], hostname: string): AnalyticsState {
  return choices.reduce(
    (state, choice) => consentSwitch(state, choice, hostname).state,
    initialAnalyticsState,
  );
}

describe("on a fresh page on durables.dev", () => {
  test("with no choice, neither loads the script nor sends", () => {
    expect(consentSwitch(initialAnalyticsState, "unset", production)).toEqual({
      state: { loaded: false, sending: false },
      loadScript: false,
      deleteCookies: false,
    });
  });

  test("with the choice declined, neither loads nor sends", () => {
    expect(
      consentSwitch(initialAnalyticsState, "declined", production),
    ).toEqual({
      state: { loaded: false, sending: false },
      loadScript: false,
      deleteCookies: false,
    });
  });

  test("with the choice accepted, loads and sends", () => {
    expect(
      consentSwitch(initialAnalyticsState, "accepted", production),
    ).toEqual({
      state: { loaded: true, sending: true },
      loadScript: true,
      deleteCookies: false,
    });
  });
});

test.each([
  ["localhost", "localhost"],
  ["a workers.dev address", "durables-web.durables.workers.dev"],
  ["a subdomain of durables.dev", "www.durables.dev"],
])(
  "with the choice accepted on %s, loads nothing and sends nothing",
  (_, hostname) => {
    expect(consentSwitch(initialAnalyticsState, "accepted", hostname)).toEqual({
      state: { loaded: false, sending: false },
      loadScript: false,
      deleteCookies: false,
    });
  },
);

test("going from accepted to declined stops sending and asks for the cookies to be deleted", () => {
  const accepted = after(["accepted"], production);

  expect(consentSwitch(accepted, "declined", production)).toEqual({
    state: { loaded: true, sending: false },
    loadScript: false,
    deleteCookies: true,
  });
});

test("declining when the visitor never accepted has nothing to delete", () => {
  const unchosen = after(["unset"], production);

  expect(consentSwitch(unchosen, "declined", production).deleteCookies).toBe(
    false,
  );
});

test("declining again after a withdrawal deletes nothing more", () => {
  const withdrawn = after(["accepted", "declined"], production);

  expect(consentSwitch(withdrawn, "declined", production)).toEqual({
    state: { loaded: true, sending: false },
    loadScript: false,
    deleteCookies: false,
  });
});

test("accepting a second time does not load the script again", () => {
  const accepted = after(["accepted"], production);

  expect(consentSwitch(accepted, "accepted", production)).toEqual({
    state: { loaded: true, sending: true },
    loadScript: false,
    deleteCookies: false,
  });
});

test("accepting again after a withdrawal sends again without loading the script again", () => {
  const withdrawn = after(["accepted", "declined"], production);

  expect(consentSwitch(withdrawn, "accepted", production)).toEqual({
    state: { loaded: true, sending: true },
    loadScript: false,
    deleteCookies: false,
  });
});

test("a choice that becomes unset after accepting stops sending and asks for the cookies to be deleted", () => {
  const accepted = after(["accepted"], production);

  expect(consentSwitch(accepted, "unset", production)).toEqual({
    state: { loaded: true, sending: false },
    loadScript: false,
    deleteCookies: true,
  });
});
