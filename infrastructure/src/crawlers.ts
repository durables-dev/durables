import { Construct } from "constructs";
import { BotManagement } from "../.gen/providers/cloudflare/bot-management";

export interface CrawlersProps {
  /** The durables.dev zone, supplied at deploy. */
  readonly zoneId: string;
}

/**
 * Cloudflare's AI Crawler and Agent access policies, one action per behavior. "block" refuses
 * matching requests across the zone; "disabled" is the dashboard's "Allow (do not block)".
 * Training covers mixed-purpose crawlers used for both training and search, so they are
 * blocked too.
 */
export const aiCrawlerPolicy = {
  training: "block",
  search: "disabled",
  agent: "disabled",
} as const;

// AI training crawlers that identify themselves are turned away; AI search crawlers and
// agents fetching a page for a person are not (ADR 0006). The policy is on the zone, because
// pages outside the API are served without running the Worker. Cloudflare keeps the crawler
// lists current, so there is no user-agent rule here. Bot Preference Sync prepends the
// matching managed lines to web/public/robots.txt as it is served; the file is unchanged.
// The deploy token needs Bot Management Write for this resource.
export class Crawlers extends Construct {
  readonly policy: BotManagement;

  constructor(scope: Construct, id: string, { zoneId }: CrawlersProps) {
    super(scope, id);

    this.policy = new BotManagement(this, "policy", {
      zoneId,
      aiTraining: aiCrawlerPolicy.training,
      aisearch: aiCrawlerPolicy.search,
      aiUser: aiCrawlerPolicy.agent,
      botPreferenceSyncEnabled: true,
    });
  }
}
