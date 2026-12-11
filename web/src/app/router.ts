import { createBrowserRouter, type RouteObject } from "react-router";
import { Component as Frame, ErrorBoundary as FrameError } from "./frame-route";
import type { RouteHandle } from "./route-handle";

const contributeHandle: RouteHandle = {
  footer: false,
  contribute: false,
  signIn: false,
  pageViewTitle: "Contribute",
};
const signInHandle: RouteHandle = { signIn: false, pageViewTitle: "Sign in" };
const restoreHandle: RouteHandle = {
  signIn: false,
  contribute: false,
  pageViewTitle: "Restore account",
};
const privacyHandle: RouteHandle = {
  cookieBar: false,
  pageViewTitle: "Privacy",
};

/** A page whose only handle entry is the fixed title its analytics view sends (ADR 0017). */
function titled(pageViewTitle: string): RouteHandle {
  return { pageViewTitle };
}

// React Router in data mode (web/CONVENTIONS.md). Every page route is lazy, so each feature
// is its own chunk. A route module exports Component, loader and friends by name.
//
// Every page sits inside the frame route, which draws the header and the footer slot. The
// frame is loaded up front, not lazily: React Router renders an unknown address with the
// root route's ErrorBoundary without loading a lazy root, and every page needs it anyway.
// Every top-level path is on the reserved-handle list in @durables/schemas.
//
// Every page route's handle names the fixed title its analytics view sends. An unknown address
// and a failed page send the error page's heading (frame-route.tsx).
export const routes: RouteObject[] = [
  {
    id: "frame",
    Component: Frame,
    ErrorBoundary: FrameError,
    children: [
      {
        path: "/",
        lazy: () => import("@/features/home/home-route"),
        handle: titled("Home"),
      },
      {
        // The step is in the address. The flow has no footer and no Contribute button or Sign
        // in link in its header, as the contribute canvas shows.
        path: "/contribute/:step?",
        lazy: () => import("@/features/contribute/contribute-route"),
        handle: contributeHandle,
      },
      {
        // The Sign in page. The header leaves out its own Sign in link here. The page to
        // return to after signing in is in the address's search params.
        path: "/sign-in",
        lazy: () => import("@/features/account/sign-in-route"),
        handle: signInHandle,
      },
      {
        // The Restore prompt, where a sign-in lands when its account is pending deletion.
        // Every other page leads back here until a choice is made (frame-route.tsx), so the
        // header offers neither Sign in nor Contribute.
        path: "/sign-in/restore",
        lazy: () => import("@/features/account/restore-route"),
        handle: restoreHandle,
      },
      {
        // The signed-in owner's profile. Only its owner can see it.
        path: "/profile",
        lazy: () => import("@/features/account/profile-route"),
        handle: titled("Your profile"),
      },
      {
        // The results page. The words and filters are in the address's search params.
        path: "/search",
        lazy: () => import("@/features/search/search-route"),
        handle: titled("Search"),
      },
      {
        // What the MCP server does and how to add it to a coding agent. A static page: it
        // has no loader and reads nothing from the API.
        path: "/agents",
        lazy: () => import("@/features/agents/agents-route"),
        handle: titled("Agents"),
      },
      {
        path: "/terms",
        lazy: () => import("@/features/legal/terms-route"),
        handle: titled("Terms"),
      },
      {
        // The Privacy page leaves out the analytics cookie bar. Its own choice panel takes
        // the bar's place.
        path: "/privacy",
        lazy: () => import("@/features/legal/privacy-route"),
        handle: privacyHandle,
      },
      {
        path: "/security",
        lazy: () => import("@/features/legal/security-route"),
        handle: titled("Security"),
      },
      {
        // A listing's address, /<handle>/<name>@<version>. Every site page's path is a
        // reserved handle, so it can never be read as a listing.
        path: "/:handle/:nameAtVersion",
        lazy: () => import("@/features/activity/listing-route"),
        handle: titled("Activity"),
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
