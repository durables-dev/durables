import {
  readAnalyticsChoice,
  subscribeToAnalyticsChoice,
} from "@/lib/analytics";
import { analyticsChoiceStorageKey } from "@/lib/analytics/choice";

// The visitor's stored analytics choice, for component tests of what shows before and after a
// choice. The page holds the choice in memory once read, so a test forgets it the way another
// tab clearing it would be seen.

/** What the browser's storage holds for the choice. */
export function storedAnalyticsChoice(): string | null {
  return localStorage.getItem(analyticsChoiceStorageKey);
}

/** Clears the stored choice and tells the page, so the next test starts with no choice. */
export function forgetAnalyticsChoice(): void {
  // Subscribing once makes the page listen for changes made in another tab.
  subscribeToAnalyticsChoice(() => undefined)();
  localStorage.removeItem(analyticsChoiceStorageKey);
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: analyticsChoiceStorageKey,
      newValue: null,
    }),
  );
  if (readAnalyticsChoice() !== "unset") {
    throw new Error("The analytics choice was not forgotten.");
  }
}
