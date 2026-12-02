import { Testing } from "cdktn";
import { BotManagement } from "../.gen/providers/cloudflare/bot-management";
import { Crawlers } from "./crawlers";

interface Synthesized {
  resource: Record<string, Record<string, Record<string, unknown>>>;
}

const synthesized = Testing.synthScope((scope) => {
  new Crawlers(scope, "crawlers", { zoneId: "zone-id" });
});
const stack = JSON.parse(synthesized) as Synthesized;

function policy(): Record<string, unknown> {
  const policies = Object.values(
    stack.resource[BotManagement.tfResourceType] ?? {},
  );
  expect(policies).toHaveLength(1);
  return policies[0]!;
}

test("creates the bot management policy on the zone", () => {
  expect(synthesized).toHaveResourceWithProperties(BotManagement, {
    zone_id: "zone-id",
  });
});

test("blocks training crawlers, including mixed-purpose ones", () => {
  expect(policy()["ai_training"]).toBe("block");
});

test("allows AI search crawlers", () => {
  expect(policy()["aisearch"]).toBe("disabled");
});

test("allows agents fetching a page for a person", () => {
  expect(policy()["ai_user"]).toBe("disabled");
});

test("syncs the policy into robots.txt", () => {
  expect(policy()["bot_preference_sync_enabled"]).toBe(true);
});

// Cloudflare keeps the crawler lists; a hand-written rule would go stale.
test("defines no user-agent or custom zone rule for crawlers", () => {
  expect(Object.keys(stack.resource)).toEqual([BotManagement.tfResourceType]);
  for (const type of [
    "cloudflare_ruleset",
    "cloudflare_user_agent_blocking_rule",
    "cloudflare_firewall_rule",
    "cloudflare_filter",
  ]) {
    expect(stack.resource[type]).toBeUndefined();
  }
});

// Search and Agent stay allowed only while the legacy "block AI bots" toggle and the link
// maze are left alone; setting either here would refuse crawlers the policy allows.
test("sets nothing beyond the three policies and the sync", () => {
  expect(Object.keys(policy()).sort()).toEqual(
    [
      "ai_training",
      "ai_user",
      "aisearch",
      "bot_preference_sync_enabled",
      "zone_id",
    ].sort(),
  );
});
