// The visitor's analytics choice (ADR 0017). This is the one place it is kept: the cookie bar,
// the Privacy page's choice panel and the analytics module all read and write it here.

/** What the visitor chose about Google Analytics. "unset" until they choose. */
export type AnalyticsChoice = "accepted" | "declined" | "unset";

/** A choice the visitor can make. */
export type MadeAnalyticsChoice = Exclude<AnalyticsChoice, "unset">;

/** The localStorage key the choice is kept under. */
export const analyticsChoiceStorageKey = "durables.analytics.choice";

/** The choice a stored value holds. Anything not recognised reads as no choice. */
export function parseAnalyticsChoice(stored: string | null): AnalyticsChoice {
  return stored === "accepted" || stored === "declined" ? stored : "unset";
}

/** Told the new choice each time it changes. */
export type AnalyticsChoiceListener = (choice: AnalyticsChoice) => void;

/** The stored choice, which can be read, written and subscribed to. */
export interface AnalyticsChoiceStore {
  read: () => AnalyticsChoice;
  write: (choice: MadeAnalyticsChoice) => void;
  /** Calls the listener on every change, until the returned function is called. */
  subscribe: (listener: AnalyticsChoiceListener) => () => void;
  /** Takes a value another tab wrote to the storage key. */
  receive: (stored: string | null) => void;
}

/**
 * A choice kept in the given storage. The choice in this page is held in memory, so it holds
 * for the page even when the storage cannot be read or written.
 */
export function createAnalyticsChoiceStore(
  storage: Pick<Storage, "getItem" | "setItem"> | undefined,
): AnalyticsChoiceStore {
  let current: AnalyticsChoice | undefined;
  const listeners = new Set<AnalyticsChoiceListener>();

  function read(): AnalyticsChoice {
    current ??= readStored(storage);
    return current;
  }

  // Compares with the choice held in memory, never the storage, which may already hold the
  // new value.
  function change(choice: AnalyticsChoice): void {
    if (choice === current) return;
    current = choice;
    for (const listener of [...listeners]) listener(choice);
  }

  return {
    read,
    write(choice) {
      read(); // So a choice already stored is not reported as a change.
      try {
        storage?.setItem(analyticsChoiceStorageKey, choice);
      } catch {
        // Full or refused storage: the choice holds for this page only.
      }
      change(choice);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    receive(stored) {
      change(parseAnalyticsChoice(stored));
    },
  };
}

function readStored(
  storage: Pick<Storage, "getItem"> | undefined,
): AnalyticsChoice {
  try {
    return parseAnalyticsChoice(
      storage?.getItem(analyticsChoiceStorageKey) ?? null,
    );
  } catch {
    return "unset";
  }
}

/**
 * The browser's local storage, or undefined when the browser does not allow it. Reading
 * `localStorage` itself throws when storage is turned off.
 */
function localStorageIfAvailable(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

const store = createAnalyticsChoiceStore(localStorageIfAvailable());
let watchingOtherTabs = false;

/** The visitor's choice in this browser. */
export function readAnalyticsChoice(): AnalyticsChoice {
  return store.read();
}

/** Stores the visitor's choice and tells every subscriber at once. */
export function writeAnalyticsChoice(choice: MadeAnalyticsChoice): void {
  store.write(choice);
}

/**
 * Calls the listener whenever the choice changes, in this page or in another tab of this
 * site. Returns the function that stops it.
 */
export function subscribeToAnalyticsChoice(
  listener: AnalyticsChoiceListener,
): () => void {
  if (!watchingOtherTabs) {
    watchingOtherTabs = true;
    window.addEventListener("storage", (event) => {
      if (event.key === analyticsChoiceStorageKey)
        store.receive(event.newValue);
    });
  }
  return store.subscribe(listener);
}
