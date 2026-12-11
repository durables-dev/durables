import { addressNeedsSdks, showPage } from "@/lib/analytics";
import { sdkCatalogQuery } from "@/lib/sdk-catalog";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useLocation } from "react-router";
import { pageViewAddress } from "./page-view-address";

/**
 * Tells the analytics module which page is showing, with its fixed title. The module sends a
 * view when the visitor has accepted and the cleaned address has changed. A page that redirects
 * still shows its own address first, so each address counts as a view.
 *
 * The results page's address carries its SDKs, so its view waits for the SDK catalog, read
 * from the same query cache the page itself reads. Other pages never read the catalog here.
 */
export function usePageView(title: string): void {
  const location = useLocation();
  const catalog = useQuery({
    ...sdkCatalogQuery,
    enabled: addressNeedsSdks(location),
  });
  const address = pageViewAddress(location, catalog);

  useEffect(() => {
    if (address !== undefined) showPage({ address, title });
  }, [address, title]);
}
