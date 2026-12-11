import type { AnalyticsChoice } from "./choice";
import type { AnalyticsHit, HitContext } from "./hit";

/** A page as a view reports it: its cleaned address and its fixed title. */
export interface PageView {
  address: string;
  title: string;
}

/** Follows the page shown and the visitor's choice, and decides when a view is sent. */
export interface PageViewTracker {
  /** The page now showing. Sends its view when the visitor has accepted and its address is new. */
  show: (page: PageView, choice: AnalyticsChoice) => void;
  /** The visitor's choice changed. Accepting sends the current page's view at once. */
  choose: (choice: AnalyticsChoice) => void;
}

/**
 * A page view tracker that hands each view to `send`. The first view sends the referrer the
 * browser gives; each later view sends the previous view's cleaned address.
 */
export function createPageViewTracker(
  send: (hit: AnalyticsHit) => void,
  documentReferrer: () => string,
): PageViewTracker {
  let current: PageView | undefined;
  let choiceNow: AnalyticsChoice = "unset";
  let lastSent: string | undefined;

  function sendView(page: PageView): void {
    const referrer = lastSent ?? documentReferrer();
    const context: HitContext = {
      page_location: page.address,
      page_title: page.title,
    };
    if (referrer !== "") context.page_referrer = referrer;
    send({ event: "page_view", context });
    lastSent = page.address;
  }

  return {
    show(page, choice) {
      current = page;
      choiceNow = choice;
      if (choice === "accepted" && page.address !== lastSent) sendView(page);
    },
    choose(choice) {
      const accepting = choice === "accepted" && choiceNow !== "accepted";
      choiceNow = choice;
      if (accepting && current !== undefined) sendView(current);
    },
  };
}
