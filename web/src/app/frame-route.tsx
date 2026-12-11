import { PageMessage } from "@/components/page-message";
import { restorePromptPath } from "@/lib/account-paths";
import { Navigate, Outlet, useMatches, useRouteError } from "react-router";
import { errorHeading } from "./error-heading";
import { PageFrame } from "./page-frame";
import { RestoredNotice } from "./restored-notice";
import {
  pageViewTitle,
  showsContribute,
  showsCookieBar,
  showsFooter,
  showsSignIn,
} from "./route-handle";
import { useHeldForRestore } from "./use-held-for-restore";
import { usePageView } from "./use-page-view";

// Layout route module: every page renders inside the frame. A page opts out of the footer
// slot with `handle: { footer: false }`, and out of the header's Contribute button with
// `handle: { contribute: false }`, and out of its Sign in link with `handle: { signIn: false }`.
// The Privacy page opts out of the analytics cookie bar with `handle: { cookieBar: false }`
// (see route-handle.ts).
//
// While a sign-in is held for the Restore choice, every other page leads back to the Restore
// prompt. After a Restore, the page it lands on shows that the account is restored.
//
// Each page reports its analytics view with its route's fixed title, before any redirect, so a
// redirect counts as a view of each address.
export function Component() {
  const matches = useMatches();
  const heldForRestore = useHeldForRestore();
  usePageView(pageViewTitle(matches));

  if (heldForRestore) return <Navigate to={restorePromptPath} replace />;

  return (
    <PageFrame
      footer={showsFooter(matches)}
      contribute={showsContribute(matches)}
      signIn={showsSignIn(matches)}
      cookieBar={showsCookieBar(matches)}
    >
      <RestoredNotice />
      <Outlet />
    </PageFrame>
  );
}

// An unknown address, or a page that fails, still renders inside the frame, so the logo
// link home is always there.
export function ErrorBoundary() {
  const error = useRouteError();
  const matches = useMatches();
  const heldForRestore = useHeldForRestore();
  const heading = errorHeading(error);
  usePageView(heading);

  if (heldForRestore) return <Navigate to={restorePromptPath} replace />;

  return (
    <PageFrame cookieBar={showsCookieBar(matches)}>
      <PageMessage heading={heading} />
    </PageFrame>
  );
}
