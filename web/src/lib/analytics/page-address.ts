import { chipNames } from "@durables/schemas";
import type { SdkName } from "../sdk-catalog";
import { readSearch, searchAddress, searchPath } from "../search-address";
import { analyticsHostname } from "./analytics-host";

/** The parts of an address the cleaned address is built from. */
export interface PageLocation {
  pathname: string;
  search: string;
  hash: string;
}

/** `values` in the order `order` lists them. */
function inOrder<T>(values: readonly T[], order: readonly T[]): T[] {
  return [...values].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/**
 * Whether the page's cleaned address depends on the SDK catalog. Only the results page's does,
 * so only its view waits for the catalog.
 */
export function addressNeedsSdks({ pathname }: PageLocation): boolean {
  return pathname === searchPath;
}

/**
 * The address a page view sends: a full `https://durables.dev` address with no hash
 * (ADR 0017).
 *
 * Every page but the results page sends its path with no parameters, so the whole return
 * address the Sign in page carries never reaches Google.
 *
 * The results page sends the search the app read from its address, with the words left out:
 * its SDKs, chips, category and publisher. Only SDKs in `sdks`, the SDK catalog's names, are
 * kept, so an empty list sends no SDKs. Chips and a category the site doesn't know, and a
 * publisher that can't be a handle, are left out. Each value appears once, SDKs in catalog
 * order and chips in the site's order, so the same choices always give the same address.
 */
export function cleanedAddress(
  location: PageLocation,
  sdks: readonly SdkName[],
): string {
  const path = addressNeedsSdks(location)
    ? cleanedSearchPath(location.search, sdks)
    : location.pathname;
  return `https://${analyticsHostname}${path}`;
}

function cleanedSearchPath(search: string, sdks: readonly SdkName[]): string {
  const read = readSearch(new URLSearchParams(search), sdks);
  return searchAddress({
    sdks: inOrder(read.sdks, sdks),
    chips: inOrder(read.chips, chipNames),
    ...(read.category === undefined ? {} : { category: read.category }),
    ...(read.publisher === undefined ? {} : { publisher: read.publisher }),
  });
}
