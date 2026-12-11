import { useSyncExternalStore } from "react";
import {
  readAnalyticsChoice,
  subscribeToAnalyticsChoice,
  type AnalyticsChoice,
} from "./choice";

/** The visitor's analytics choice, kept current when it changes anywhere on the site. */
export function useAnalyticsChoice(): AnalyticsChoice {
  return useSyncExternalStore(subscribeToAnalyticsChoice, readAnalyticsChoice);
}
