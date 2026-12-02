# ADR 0006: Edge caching and rate limits

**Status:** accepted, 2026-10-08. **Decided by:** David Dieruf.

## Decision

- Everything about a published version is **cached at Cloudflare's edge indefinitely**: its page, its document, its snippets. Versions never change, so the cache never has to be invalidated for them. Only the listing's mutable fields (the one-line description, and later removal and deprecation state) are served from the index, read on every request. **Changed 2026-11-28.**
- **Rate limits** apply per client to the endpoints that do real work or carry code: publishing, the detection preview in the contribute flow (ADR 0008), browse and search, the listing read, the version read, and later fetching a linked file and reporting. Browse, search and the listing read share one budget of 120 requests a minute. Version reads have 30 a minute. A person browsing, searching and opening activities at a normal pace never reaches either; collecting every version's code is slow for one client, not impossible. **Changed 2026-11-28.**
- **AI training crawlers that identify themselves are blocked.** AI search crawlers, and agents fetching a page for a person, are not. Cloudflare's managed AI crawler policy enforces this on the zone, and `robots.txt` states the same rule. **Added 2026-11-28.**

## Why

Both keep cost bounded. Caching means most traffic to activity pages never reaches a Worker or a database. Rate limits stop one abuser or one bug from running up usage-based charges on the paid plan (ADR 0002).

Limits on reads also keep bulk collection slow. Publishers share activities for developers to look up one at a time, and Durables is becoming easier for agents to find and fetch from, so one client must not be able to collect the whole catalog's code quickly. Agents can find and fetch only, and bulk collection is made slow rather than impossible (GitHub issue 184). Blocking training crawlers keeps publishers' code out of model training without turning away the AI search and assistants that send developers to it.

## Consequences

- Pages for a version must be designed so the immutable part (code, detected facts, snippets) is separable from the small mutable part (description, status), or the mutable part is fetched separately by the page.
- Caching is implemented in `api`, not in Cloudflare rules: a Worker is the origin, so its responses reach the edge cache only through the Cache API. Version endpoints return only immutable fields, are stored through the Cache API and carry `Cache-Control: public, max-age=31536000, immutable`. Listing endpoints carry the mutable fields and `Cache-Control: public, max-age=0, s-maxage=60`. They are never stored through the Cache API, so the edge does not keep them: every listing read reaches D1, and the browser always revalidates. An update returns the new value in its response and `web` keeps it, so the publisher sees the change right away; other visitors see it on their next read. Search and browse responses are not cached at the edge or in the browser (`Cache-Control: no-store`): they are read from the D1 index on every request, so a changed description appears in search results right away (DUR-9). **Changed 2026-11-28.**
- Rate limits are Worker `ratelimit` bindings: declared with their limit and period in `api/wrangler.toml`, which `infrastructure/` reads when it defines the Worker, and applied by one call in each limited handler. Every period is 60 seconds, since Cloudflare allows only 10 or 60. Limits are counted in each Cloudflare location separately and are approximate.

  | Limit                    | Per minute | Applied to                                  | Keyed by                                                                                   |
  | ------------------------ | ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------------ |
  | Publishing               | 10         | publishing a listing or a version           | the signed-in publisher's provider identity                                                |
  | Detection preview        | 60         | checks in the contribute flow               | the signed-in publisher's provider identity                                                |
  | Browse and listing reads | 120        | browse, search and the listing read, shared | the publisher's identity when signed in; otherwise the connecting address, IPv6 by its /64 |
  | Version reads            | 30         | the version read, cached or not             | as browse and listing reads                                                                |

  The connecting address is `CF-Connecting-IP`. An IPv6 address is grouped by its /64, so one client cannot rotate addresses within its network for a new budget. Agents and people behind one shared address share a budget unless they sign in. **Changed 2026-11-28.**

- The version read's limit is checked before the Cache API lookup, so a read answered from cache counts. The Cache API runs the Worker on every request and keeps entries only in the data center that stored them, so counting only misses would leave any version already cached there unlimited. A refused read is never stored, because only a 200 is. Moving version reads to Workers Cache, which answers without running the Worker, would stop cached reads being counted, and needs this record revisited first.
- A refused read answers 429 Problem Details with its own type, a `Retry-After` header carrying the period in seconds, and the same seconds in the body. Agents read the header; `web` reads the body, because its API client keeps the body and status of a failed response but not its headers. `web` never retries a 429 and shows a limit message with a countdown from those seconds.
- Cloudflare's zone-level rate-limiting rules were the original intent, but on a Free zone they allow one IP-only rule with a 10-second window, too coarse to be the limit and not worth a Pro plan for a site this size. A zone rule remains the escalation path if abuse appears. **Changed 2026-10-09.**
- The crawler policy is `cloudflare_bot_management` in `infrastructure/`: Training blocked, Search and Agent allowed, and Bot Preference Sync on. It lives on the zone rather than in the Worker, because pages are static assets that never run the Worker. Cloudflare keeps the list of crawlers in each behavior; a crawler used for both search and training counts as training and is blocked. The deploy token carries Bot Management Write for it. Bot Preference Sync prepends Cloudflare's managed directives to `robots.txt`, so the file states the same rule as the block; `web/public/robots.txt` keeps its own lines for the API, Contribute and the sitemap.
- Billing alerts (ADR 0002) are the backstop if any of these mechanisms is misconfigured.

## Notes

- **2026-11-16, mutable fields per version.** [ADR 0015](0015-removal-deprecation-and-account-deletion.md) adds removal and deprecation state and moves the description to each version. All of them are still served with the listing under its short cache rules, never in the year-cached version response.
- **2026-11-28, limits on bulk collection (DUR-121).** Adds the read limits, the client key, the limit answer and the crawler policy, and reverses "Browsing and search are not rate-limited". It also corrects the listing's caching: its `s-maxage=60` never made the edge keep a listing, because a Worker's responses reach the edge cache only through the Cache API and the listing read is never stored there.
