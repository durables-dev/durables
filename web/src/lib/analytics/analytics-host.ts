/** The one hostname Google Analytics runs on (ADR 0017). */
export const analyticsHostname = "durables.dev";

/**
 * Whether Google Analytics may load on this hostname. Only the production site passes:
 * localhost, workers.dev, preview addresses and every subdomain fail, so local development,
 * previews and e2e send nothing.
 */
export function isAnalyticsHost(hostname: string): boolean {
  return hostname === analyticsHostname;
}
