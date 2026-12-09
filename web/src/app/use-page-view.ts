import { cleanedAddress, showPage } from "@/lib/analytics";
import { useEffect } from "react";
import { useLocation } from "react-router";

/**
 * Tells the analytics module which page is showing, with its fixed title. The module sends a
 * view when the visitor has accepted and the cleaned address has changed. A page that redirects
 * still shows its own address first, so each address counts as a view.
 */
export function usePageView(title: string): void {
  const address = cleanedAddress(useLocation());

  useEffect(() => {
    showPage({ address, title });
  }, [address, title]);
}
