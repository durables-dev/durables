import {
  addressNeedsSdks,
  cleanedAddress,
  type PageLocation,
} from "@/lib/analytics";
import { catalogSdks, type SdkCatalog } from "@/lib/sdk-catalog";

/** The SDK catalog read, as far as a page view needs it. */
export interface CatalogRead {
  /** True until the first read has answered or failed. */
  isPending: boolean;
  /** The catalog, when a read has answered. */
  data: SdkCatalog | undefined;
}

/**
 * The cleaned address the page's view sends, or undefined while the view must wait. Only the
 * results page waits, for the first catalog read. If that read failed, its view is sent
 * without SDKs.
 */
export function pageViewAddress(
  location: PageLocation,
  catalog: CatalogRead,
): string | undefined {
  if (addressNeedsSdks(location) && catalog.isPending) return undefined;
  return cleanedAddress(location, catalogSdks(catalog.data));
}
