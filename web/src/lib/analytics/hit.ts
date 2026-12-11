/** The page a hit describes. Set before the hit, so later hits on the page reuse it. */
export interface HitContext {
  page_location?: string;
  page_title?: string;
  page_referrer?: string;
}

/** A value an event parameter carries. */
export type HitParamValue = string | number;

/** A page view or an event, sent through the analytics module. */
export interface AnalyticsHit {
  /** Google Analytics' event name: `page_view`, or an event of our own. */
  event: string;
  /** Set before the hit is sent. Omitted parts keep what was set last. */
  context?: HitContext;
  params?: Readonly<Record<string, HitParamValue>>;
}

const contextFields = ["page_location", "page_title", "page_referrer"] as const;

/** Parameters that would identify a visitor. They are never sent. */
const userFields = new Set(["user_id", "user_properties", "user_data"]);

/** The page fields a context sets, and nothing else. */
export function hitContextFields(context: HitContext): HitContext {
  const fields: HitContext = {};
  for (const field of contextFields) {
    const value = context[field];
    if (value !== undefined) fields[field] = value;
  }
  return fields;
}

/** An event's parameters, with any that would identify a visitor left out. */
export function hitParams(
  params: Readonly<Record<string, HitParamValue>> | undefined,
): Record<string, HitParamValue> {
  return Object.fromEntries(
    Object.entries(params ?? {}).filter(([name]) => !userFields.has(name)),
  );
}
