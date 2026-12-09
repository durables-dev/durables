import { describe, expect, test, vi } from "vitest";
import {
  analyticsChoiceStorageKey,
  createAnalyticsChoiceStore,
  parseAnalyticsChoice,
} from "./choice";

/** A storage held in a map, as localStorage holds strings. */
function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("parseAnalyticsChoice", () => {
  test.each(["accepted", "declined"] as const)("reads %s", (stored) => {
    expect(parseAnalyticsChoice(stored)).toBe(stored);
  });

  test("reads nothing stored as no choice", () => {
    expect(parseAnalyticsChoice(null)).toBe("unset");
  });

  test.each(["yes", "Accepted", "true", "", '"accepted"', "unset"])(
    "reads the unrecognised value %j as no choice",
    (stored) => {
      expect(parseAnalyticsChoice(stored)).toBe("unset");
    },
  );
});

describe("the stored choice", () => {
  test("reads the choice already stored in the browser", () => {
    const store = createAnalyticsChoiceStore(
      memoryStorage({ [analyticsChoiceStorageKey]: "declined" }),
    );

    expect(store.read()).toBe("declined");
  });

  test("reads an unrecognised stored value as no choice", () => {
    const store = createAnalyticsChoiceStore(
      memoryStorage({ [analyticsChoiceStorageKey]: "maybe" }),
    );

    expect(store.read()).toBe("unset");
  });

  test("reads no choice when the browser allows no storage", () => {
    expect(createAnalyticsChoiceStore(undefined).read()).toBe("unset");
  });

  test("reads no choice when reading the storage throws", () => {
    const store = createAnalyticsChoiceStore({
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => undefined,
    });

    expect(store.read()).toBe("unset");
  });

  test("reads a written choice back, and keeps it in the storage", () => {
    const storage = memoryStorage();
    const store = createAnalyticsChoiceStore(storage);

    store.write("accepted");

    expect(store.read()).toBe("accepted");
    expect(storage.getItem(analyticsChoiceStorageKey)).toBe("accepted");
    expect(createAnalyticsChoiceStore(storage).read()).toBe("accepted");
  });

  test("tells every subscriber of the new choice when it is written", () => {
    const store = createAnalyticsChoiceStore(memoryStorage());
    const bar = vi.fn();
    const panel = vi.fn();
    store.subscribe(bar);
    store.subscribe(panel);

    store.write("declined");

    expect(bar).toHaveBeenCalledExactlyOnceWith("declined");
    expect(panel).toHaveBeenCalledExactlyOnceWith("declined");
  });

  test("tells subscribers nothing when the same choice is written again", () => {
    const store = createAnalyticsChoiceStore(memoryStorage());
    store.write("accepted");
    const listener = vi.fn();
    store.subscribe(listener);

    store.write("accepted");

    expect(listener).not.toHaveBeenCalled();
  });

  test("stops telling a subscriber once it unsubscribes", () => {
    const store = createAnalyticsChoiceStore(memoryStorage());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    unsubscribe();
    store.write("accepted");

    expect(listener).not.toHaveBeenCalled();
  });

  test("holds the choice for the page, and tells subscribers, when writing to the storage fails", () => {
    const store = createAnalyticsChoiceStore({
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    const listener = vi.fn();
    store.subscribe(listener);

    store.write("accepted");

    expect(store.read()).toBe("accepted");
    expect(listener).toHaveBeenCalledExactlyOnceWith("accepted");
  });

  test("takes a choice written in another tab and tells subscribers", () => {
    const store = createAnalyticsChoiceStore(memoryStorage());
    store.write("accepted");
    const listener = vi.fn();
    store.subscribe(listener);

    store.receive("declined");

    expect(store.read()).toBe("declined");
    expect(listener).toHaveBeenCalledExactlyOnceWith("declined");
  });

  test("tells subscribers of a choice from another tab before this page has read one", () => {
    const storage = memoryStorage();
    const store = createAnalyticsChoiceStore(storage);
    const listener = vi.fn();
    store.subscribe(listener);

    storage.setItem(analyticsChoiceStorageKey, "accepted");
    store.receive("accepted");

    expect(listener).toHaveBeenCalledExactlyOnceWith("accepted");
  });

  test("reads a choice cleared in another tab as no choice", () => {
    const store = createAnalyticsChoiceStore(memoryStorage());
    store.write("accepted");

    store.receive(null);

    expect(store.read()).toBe("unset");
  });
});
