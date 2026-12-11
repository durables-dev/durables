import { isAnalyticsHost } from "./analytics-host";
import type { AnalyticsChoice } from "./choice";

/** Where Google Analytics stands in this page. */
export interface AnalyticsState {
  /** Google's script tag has been added. It is never added twice. */
  loaded: boolean;
  /** Hits are sent. When false, every call is dropped. */
  sending: boolean;
}

/** Before the choice is first read: nothing loaded, nothing sent. */
export const initialAnalyticsState: AnalyticsState = {
  loaded: false,
  sending: false,
};

/** What to do when the choice is read or changes. */
export interface ConsentStep {
  state: AnalyticsState;
  /** Add Google's script tag now. */
  loadScript: boolean;
  /** Delete Google Analytics' cookies now. */
  deleteCookies: boolean;
}

/**
 * The consent switch. Google Analytics runs only once the visitor has accepted, and only on
 * the production hostname. Withdrawing stops sending and deletes its cookies.
 */
export function consentSwitch(
  state: AnalyticsState,
  choice: AnalyticsChoice,
  hostname: string,
): ConsentStep {
  const sending = choice === "accepted" && isAnalyticsHost(hostname);
  const loadScript = sending && !state.loaded;
  return {
    state: { loaded: state.loaded || loadScript, sending },
    loadScript,
    deleteCookies: state.sending && !sending,
  };
}
