// Google Analytics' own cookies: `_ga`, `_ga_<container>`, and the older `_gid` and `_gat`.
const googleCookieName = /^(?:_ga(?:_.+)?|_gid|_gat(?:_.+)?)$/;

/** The names of Google Analytics' cookies in a `document.cookie` string. */
export function googleAnalyticsCookieNames(cookies: string): string[] {
  const names = cookies
    .split(";")
    .map((cookie) => cookie.split("=", 1)[0]?.trim() ?? "")
    .filter((name) => googleCookieName.test(name));
  return [...new Set(names)];
}

/**
 * The `document.cookie` assignments that delete a cookie, whether it was set for this host
 * alone or for this host's domain or a parent of it, as Google Analytics sets its cookies.
 */
export function cookieDeletions(name: string, hostname: string): string[] {
  const expired = `${name}=; Max-Age=0; Path=/`;
  const labels = hostname.split(".");
  const domains = labels
    .slice(0, -1)
    .map((_, index) => labels.slice(index).join("."));
  return [expired, ...domains.map((domain) => `${expired}; Domain=${domain}`)];
}
