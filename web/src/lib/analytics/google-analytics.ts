import {
  readAnalyticsChoice,
  subscribeToAnalyticsChoice,
  type AnalyticsChoice,
} from "./choice";
import { consentSwitch, initialAnalyticsState } from "./consent-switch";
import { cookieDeletions, googleAnalyticsCookieNames } from "./google-cookies";
import {
  hitContextFields,
  hitParams,
  type AnalyticsHit,
  type HitContext,
  type HitParamValue,
} from "./hit";
import { createPageViewTracker, type PageView } from "./page-views";
import { tileChoiceHit } from "./tile-choice";

// Every call to Google goes through this file (web/CONVENTIONS.md, ADR 0017). Nothing loads
// and nothing is sent until the visitor accepts on durables.dev. Calls before then are dropped.

/** The site's Google Analytics measurement ID. It is not a secret. */
export const measurementId = "G-9EGKQGQGS0";

const scriptSource = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;

/** Google's documented switch that stops gtag.js measuring for one measurement ID. */
const disableFlag = `ga-disable-${measurementId}` as const;

declare global {
  interface Window {
    dataLayer?: unknown[];
    [disableFlag: `ga-disable-${string}`]: boolean | undefined;
  }
}

type GtagCommand =
  | [command: "js", date: Date]
  | [
      command: "config",
      id: string,
      config: {
        send_page_view: false;
        allow_google_signals: false;
        allow_ad_personalization_signals: false;
      },
    ]
  | [command: "set", context: HitContext]
  | [command: "event", name: string, params: Record<string, HitParamValue>];

function gtag(...command: GtagCommand): void;
function gtag(): void {
  // gtag.js reads only Arguments objects from the data layer, never arrays.
  // eslint-disable-next-line prefer-rest-params -- the Arguments object itself is what gtag.js needs.
  (window.dataLayer ??= []).push(arguments);
}

let state = initialAnalyticsState;
let started = false;

// Google's automatic page views are off (send_page_view: false). The site sends each view
// itself, when the cleaned address changes and when the visitor accepts.
const pageViews = createPageViewTracker(sendHit, () => document.referrer);

/**
 * Starts the module: reads the stored choice and follows every change to it. Called once,
 * before the app renders.
 */
export function startAnalytics(): void {
  if (started) return;
  started = true;
  follow(readAnalyticsChoice());
  // The switch follows the change first, so a view sent on accepting is not dropped.
  subscribeToAnalyticsChoice((choice) => {
    follow(choice);
    pageViews.choose(choice);
  });
}

function follow(choice: AnalyticsChoice): void {
  const step = consentSwitch(state, choice, window.location.hostname);
  state = step.state;
  if (state.loaded) window[disableFlag] = !state.sending;
  if (step.loadScript) loadGoogleAnalytics();
  if (step.deleteCookies) deleteGoogleAnalyticsCookies();
}

function loadGoogleAnalytics(): void {
  gtag("js", new Date());
  gtag("config", measurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = scriptSource;
  document.head.append(script);
}

function deleteGoogleAnalyticsCookies(): void {
  for (const name of googleAnalyticsCookieNames(document.cookie)) {
    for (const deletion of cookieDeletions(name, window.location.hostname)) {
      document.cookie = deletion;
    }
  }
}

/**
 * Sends a page view or an event. Dropped, never queued, unless the visitor has accepted and
 * the site is on durables.dev. The context is set first, so later hits reuse it. No user ID
 * or user properties are ever sent.
 */
export function sendHit(hit: AnalyticsHit): void {
  if (!state.sending) return;
  if (hit.context !== undefined) gtag("set", hitContextFields(hit.context));
  gtag("event", hit.event, hitParams(hit.params));
}

/**
 * Tells the module which page is showing. A view is sent when the visitor has accepted and the
 * page's cleaned address differs from the last one sent. The fixed title is sent, never the
 * browser tab's title.
 */
export function showPage(page: PageView): void {
  pageViews.show(page, readAnalyticsChoice());
}

/**
 * Records that the visitor chose a home page category tile. Dropped like every hit until the
 * visitor accepts. The event uses the home page's address and title, already set.
 */
export function recordTileChoice(category: string): void {
  sendHit(tileChoiceHit(category));
}
