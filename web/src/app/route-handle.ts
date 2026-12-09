/** What a route module may export as `handle`. The page frame reads it. */
export interface RouteHandle {
  /** Set to false to leave the frame's footer slot empty, as search results will. */
  footer?: boolean;
  /** Set to false to leave the Contribute button out of the header, as the Contribute flow does. */
  contribute?: boolean;
  /** Set to false to leave the Sign in link out of the header, as the Contribute and Sign in pages do. */
  signIn?: boolean;
  /** Set to false to leave out the analytics cookie bar, as the Privacy page does. */
  cookieBar?: boolean;
  /**
   * The fixed title the page's analytics view sends, never the browser tab's title, which can
   * hold a handle or a publisher-written title (ADR 0017).
   */
  pageViewTitle?: string;
}

function optsOut(
  matches: readonly { handle: unknown }[],
  key: keyof RouteHandle,
): boolean {
  return matches.some(
    (match) => (match.handle as RouteHandle | undefined)?.[key] === false,
  );
}

/** Whether the frame shows its footer slot for the matched routes. Any match can opt out. */
export function showsFooter(matches: readonly { handle: unknown }[]): boolean {
  return !optsOut(matches, "footer");
}

/** Whether the header shows the Contribute button for the matched routes. Any match can opt out. */
export function showsContribute(
  matches: readonly { handle: unknown }[],
): boolean {
  return !optsOut(matches, "contribute");
}

/** Whether the header shows the Sign in link for the matched routes. Any match can opt out. */
export function showsSignIn(matches: readonly { handle: unknown }[]): boolean {
  return !optsOut(matches, "signIn");
}

/** Whether the frame may draw the analytics cookie bar for the matched routes. Any match can opt out. */
export function showsCookieBar(
  matches: readonly { handle: unknown }[],
): boolean {
  return !optsOut(matches, "cookieBar");
}

/** The title a view sends for an address no page claims. */
export const notFoundTitle = "Page not found";

/**
 * The fixed title a view of the matched routes sends: the deepest route's. A route that sets none
 * is treated as an address no page claims.
 */
export function pageViewTitle(matches: readonly { handle: unknown }[]): string {
  for (const match of [...matches].reverse()) {
    const title = (match.handle as RouteHandle | undefined)?.pageViewTitle;
    if (title !== undefined) return title;
  }
  return notFoundTitle;
}
