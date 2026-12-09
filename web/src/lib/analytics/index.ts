// The analytics module (ADR 0017). Other code reaches Google Analytics and the visitor's
// choice through these exports only.
export { isAnalyticsHost } from "./analytics-host";
export {
  readAnalyticsChoice,
  subscribeToAnalyticsChoice,
  writeAnalyticsChoice,
  type AnalyticsChoice,
  type MadeAnalyticsChoice,
} from "./choice";
export {
  measurementId,
  recordTileChoice,
  sendHit,
  showPage,
  startAnalytics,
} from "./google-analytics";
export type { AnalyticsHit, HitContext, HitParamValue } from "./hit";
export {
  addressNeedsSdks,
  cleanedAddress,
  type PageLocation,
} from "./page-address";
export type { PageView } from "./page-views";
export { useAnalyticsChoice } from "./use-analytics-choice";
