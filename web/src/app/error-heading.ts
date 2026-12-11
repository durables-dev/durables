import { isRouteErrorResponse } from "react-router";
import { notFoundTitle } from "./route-handle";

/** The heading for an error the frame catches. Also the fixed title its view sends. */
export const failedPageTitle = "Something went wrong";

/**
 * The heading, and the fixed title, for an error the frame catches: "Page not found" for an
 * address no page claims, "Something went wrong" for a page that fails.
 */
export function errorHeading(error: unknown): string {
  return isRouteErrorResponse(error) && error.status === 404
    ? notFoundTitle
    : failedPageTitle;
}
