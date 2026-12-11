# Architecture decision records

Decisions that shape how Durables is built. Each record states the decision, why it was made, and what follows from it. Conventions for each surface are written against these records; where a record leaves something open, it says so.

| ADR                                                      | Decision                                                                                                                                 |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [0001](0001-fresh-start.md)                              | Build from scratch on the `mvp` branch; no proof-of-concept code is reused                                                               |
| [0002](0002-cloudflare-hosting.md)                       | Host on Cloudflare: Workers on the paid plan, with billing alerts                                                                        |
| [0003](0003-infrastructure-as-code.md)                   | Define and deploy the whole system with CDK Terrain; Wrangler is for local development only                                              |
| [0004](0004-local-development.md)                        | Everything runs locally through Wrangler, with no Cloudflare account needed to test                                                      |
| [0005](0005-data-stores.md)                              | D1 for accounts, ownership and the search index; R2 for activity and version documents                                                   |
| [0006](0006-caching-and-rate-limits.md)                  | Versions are cached at the edge for good; publishing, the preview and reads are rate-limited; training crawlers are blocked              |
| [0007](0007-sign-in-and-accounts.md)                     | Sign in through GitHub, GitLab, Google or Microsoft for identity only; tokens are never stored; handles are permanent                    |
| [0008](0008-detection-and-checks.md)                     | Detection is regex-based; checks run through a pluggable pipeline with an AI tier reserved                                               |
| [0009](0009-analytics-and-privacy.md)                    | Cloudflare Web Analytics with no cookies; the smallest possible data footprint. Analytics superseded by 0017                             |
| [0010](0010-surfaces-and-stacks.md)                      | Four surfaces, `web`, `api`, `infrastructure` and `e2e`, and the stack for each                                                          |
| [0011](0011-development-container.md)                    | Develop and test in one dev container; running natively is not supported                                                                 |
| [0012](0012-work-on-main.md)                             | Work on `main` now the site is live; `mvp` and `p-o-c` are deleted                                                                       |
| [0013](0013-sdk-registry.md)                             | Every SDK's specifics live in one api registry; web holds none; identification never depends on list order                               |
| [0014](0014-release-branches.md)                         | Work collects on a `release/<date>` branch; one release pull request into `main` deploys it                                              |
| [0015](0015-removal-deprecation-and-account-deletion.md) | Removal records who removed a listing; deprecation and the description are per version; account deletion has a 30-day grace period       |
| [0016](0016-mcp-server.md)                               | An MCP server at `/mcp` gives coding agents two read-only tools; publisher text is fenced as content; tools share the site's read limits |
| [0017](0017-google-analytics-with-consent.md)            | Google Analytics replaces Cloudflare's, behind our own consent bar in basic consent mode; nothing is sent before the visitor accepts     |

Records are numbered in the order they were written and never renumbered. A superseded record stays in place with a note pointing to its replacement.
