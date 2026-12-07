# ADR 0017: Google Analytics, with consent

**Status:** accepted, 2026-12-07. **Decided by:** David Dieruf. Supersedes the analytics parts of [ADR 0009](0009-analytics-and-privacy.md). Decided on DUR-137, after row T10 of DUR-120's API map (2026-11-26).

## Decision

- **Site analytics are Google Analytics 4,** in place of Cloudflare Web Analytics. The Cloudflare Web Analytics site is removed from `infrastructure/`.
- **Google Analytics' own cookies are allowed, set only after the visitor agrees.** It does not run cookieless.
- **Consent mode is basic.** Google's script is not loaded, and nothing is sent, until the visitor accepts. Calls made before consent are dropped, not queued. When the visitor accepts, the current page's view is sent at once, as a new call.
- **A consent banner, built in our own code.** No third-party consent platform.
  - It is a bar across the bottom of the window, on every page except the Privacy page. Decline and Accept are its two choices.
  - The choice is stored in the browser. Once made, the bar doesn't show again in that browser.
  - The choice is changed on the Privacy page only, under "Your choices". The bar and the Privacy page share one stored choice, and a change in either takes effect at once, without a reload.
  - Withdrawing stops sending and deletes Google Analytics' cookies, without a reload.
- **Our own module, no package and no inline snippet.** It adds Google's `gtag.js` script tag only when the hostname is `durables.dev` and the visitor has accepted, so local development, previews and e2e send nothing. It configures `send_page_view: false`, `allow_google_signals: false` and `allow_ad_personalization_signals: false`.
- **The site sends its own page views, with a cleaned address and a fixed title.**
  - A view is sent whenever the cleaned address differs from the last one sent. A change to the hash, or to the search words alone, sends nothing.
  - The cleaned address is a full `https://durables.dev/…` address with no hash. On the results page it is rebuilt from the known SDKs, chips, category and a valid publisher handle, with the search words left out. Every other page sends its path with no parameters.
  - Each page sends a fixed title, never the browser tab's title. No user ID or user properties are ever set.
  - Choosing a home page tile is its own event, carrying the category chosen.
- **The measurement ID is a constant in web's code.** It is not a secret.
- **The property is set up by hand** in Google Analytics' console, with these settings:
  - all enhanced measurement off: scroll, outbound clicks, form interactions, file downloads, video, site search and history-change page views;
  - Google signals off, no ads link, ad personalization off;
  - data retention 2 months;
  - granular location and device data off;
  - unwanted referrals: `github.com`, `gitlab.com`, `accounts.google.com` and `login.microsoft.com`;
  - account data sharing off, and user-provided data collection off;
  - one custom dimension, for the tile event's category parameter.
- **`Referrer-Policy: no-referrer` stays** in `web/public/_headers`. The first view sends the site the visitor came from, and later views send the previous cleaned address.
- **The Content-Security-Policy allows Google's published host list for Google Analytics 4,** in place of Cloudflare's two hosts, and no other third party.

## Why

Every search and browse view is the one page `/search`, with what the visitor chose in the query string. Cloudflare Web Analytics records the path only and has no custom events, so the operator can't see which categories, filters and SDKs are used, or which home page tiles are chosen.

Without cookies, Google Analytics can't tell visits and visitors apart reliably, and its standard reports wouldn't show the site's traffic. Cookies mean consent, so the banner is part of the decision. Basic consent mode sends Google nothing at all until the visitor agrees.

The search words are what a visitor typed, so they are never sent. The cleaned address and the fixed title keep handles, words and publisher-written titles out of every hit. A Sign in link carries the current address as its return page, which is why every page other than results sends its bare path.

The property has no Terraform provider in this project, and adding one would widen what the deploy token can reach. Its settings are few and change rarely, so they are set by hand and recorded here.

## Consequences

- **ADR 0009 is superseded in its analytics parts only:** the choice of Cloudflare Web Analytics, its no-cookie and no-banner reasoning, and its first two consequences. Its smallest-footprint rule stands. Reports stay anonymous, the Workflow Builder still sends nothing, and site counts still come from Durables' own data.
- **The property is an exception to ADR 0003's "defined in one place".** Its settings live in this record, not in `infrastructure/`. A change to them is a change to this record.
- **The Privacy page names Google as a recipient.** It says what is recorded, that cookies are set only after consent, how to change the choice, and how long data is kept. The Security page describes the new Content-Security-Policy. Both are written for a lawyer's review before launch, along with the banner's wording.
- **`web` stores one more thing in the browser,** the visitor's analytics choice, and allows Google Analytics' cookies once the visitor has accepted.
- **e2e tests start with a choice already stored,** except the banner's own tests.
- **The Cloudflare Web Analytics site is destroyed by the first deploy after its removal.** Nothing is done by hand. The deploy token's analytics permission is taken off once that release has deployed.
- **Anything that collects more is still a new decision,** as ADR 0009 says.
