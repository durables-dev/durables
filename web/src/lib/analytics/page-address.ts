import { analyticsHostname } from "./analytics-host";

/** The parts of an address the cleaned address is built from. */
export interface PageLocation {
  pathname: string;
  search: string;
  hash: string;
}

/**
 * The address a page view sends: the full `https://durables.dev` address of the page's path,
 * with no parameters and no hash (ADR 0017). Parameters are never sent, so the search words,
 * and the whole return address the Sign in page carries, never reach Google.
 *
 * The results page sends its bare path, `/search`, too.
 */
export function cleanedAddress({ pathname }: PageLocation): string {
  return `https://${analyticsHostname}${pathname}`;
}
