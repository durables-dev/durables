import { LimitMessage } from "@/components/limit-message";
import { readLimitFrom, type ReadLimit } from "@/lib/read-limit";
import type { Search } from "@/lib/search-address";
import { appliedCategory } from "@/lib/search-filters";
import { useInfiniteQuery } from "@tanstack/react-query";
import { browseQuery } from "./browse-query";
import { countLine } from "./count-line";
import { ResultCard } from "./result-card";
import styles from "./search-results.module.css";
import { useReachEnd } from "./use-reach-end";

export interface SearchResultsProps {
  /** The search the address holds. */
  search: Search;
  /**
   * Called when the empty state's Clear filters is clicked. It clears as the sidebar's Clear
   * does: every filter goes and the words stay.
   */
  onClearAll: () => void;
  /** Called when the category pill is removed. */
  onRemoveCategory: () => void;
}

/** The limit message's wording on search results. */
const limitHeading = "Too many searches in a short time";
const limitLine = "You can search again in a minute.";

// The results area: the count and sort, with the category pill beside it while a category
// applies, then the cards in batches of 50. The next batch loads
// when the end of the list scrolls into view. A failure on a later batch keeps the cards
// already shown. While the first batch loads, or if it fails, the area says so instead.
// A read limit on a batch the visitor is waiting for shows the limit message in place of the
// failure. A refused background refetch keeps the cards on screen and shows nothing.
export function SearchResults({
  search,
  onClearAll,
  onRemoveCategory,
}: SearchResultsProps) {
  const results = useInfiniteQuery(browseQuery(search));
  const canLoadMore =
    results.hasNextPage &&
    !results.isFetchingNextPage &&
    !results.isFetchNextPageError;
  const endRef = useReachEnd(() => {
    void results.fetchNextPage();
  }, canLoadMore);

  if (results.data === undefined) {
    const limit = readLimitFrom(results.error);
    if (limit !== undefined) {
      // Trying again shows the loading line, then the results or a fresh message.
      if (results.isFetching) {
        return <LoadingResults />;
      }
      return (
        <div className={styles["limited"]}>
          <LimitMessage
            key={results.errorUpdatedAt}
            heading={limitHeading}
            line={limitLine}
            retryAfterSeconds={limit.seconds}
            onRetry={() => {
              void results.refetch();
            }}
          />
        </div>
      );
    }
    if (results.isError) {
      return (
        <div className={styles["message"]}>
          <h2 className={styles["messageHeading"]}>Something went wrong</h2>
          <p className={styles["messageText"]}>
            Results could not be loaded. Try again in a moment.
          </p>
          <button
            type="button"
            className={styles["retry"]}
            disabled={results.isFetching}
            onClick={() => {
              void results.refetch();
            }}
          >
            {results.isFetching ? "Trying again…" : "Try again"}
          </button>
        </div>
      );
    }
    return <LoadingResults />;
  }

  const [first] = results.data.pages;
  const count = first?.count ?? 0;
  const cards = results.data.pages.flatMap((batch) => batch.activities);
  const category = appliedCategory(search);

  return (
    <div className={styles["results"]}>
      <div className={styles["summary"]}>
        <p className={styles["count"]} aria-live="polite">
          {countLine(count, first?.sort ?? "newest")}
        </p>
        {category === undefined ? null : (
          <button
            type="button"
            className={styles["pill"]}
            aria-label={`Remove ${category}`}
            onClick={onRemoveCategory}
          >
            {category}
            <span aria-hidden="true"> ×</span>
          </button>
        )}
      </div>
      {cards.length === 0 ? (
        <div className={styles["empty"]}>
          <h2 className={styles["messageHeading"]}>No activities match</h2>
          <p className={styles["messageText"]}>
            Try removing a filter or describing what you need differently.
          </p>
          <button
            type="button"
            className={styles["clearAll"]}
            onClick={onClearAll}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div className={styles["grid"]}>
            {cards.map((card) => (
              <ResultCard key={card.address} card={card} search={search} />
            ))}
          </div>
          <div ref={endRef} className={styles["end"]}>
            <ListEnd
              hasMore={results.hasNextPage}
              loading={results.isFetchingNextPage}
              failed={results.isFetchNextPageError}
              limit={
                results.isFetchNextPageError
                  ? readLimitFrom(results.error)
                  : undefined
              }
              limitKey={results.errorUpdatedAt}
              onRetry={() => {
                void results.fetchNextPage();
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}

function LoadingResults() {
  return (
    <p className={styles["loading"]} role="status">
      Loading activities…
    </p>
  );
}

interface ListEndProps {
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  /** The read limit the next batch was refused by, when that is why it failed. */
  limit: ReadLimit | undefined;
  /** Changes with each refusal, so a repeated refusal starts a fresh countdown. */
  limitKey: number;
  onRetry: () => void;
}

// What shows under the last card: "Loading more…" while the next batch comes, the limit
// message or a way to try again if it failed, and "That's every match." once every match is
// on screen.
function ListEnd({
  hasMore,
  loading,
  failed,
  limit,
  limitKey,
  onRetry,
}: ListEndProps) {
  if (loading) {
    return <p role="status">Loading more…</p>;
  }
  if (failed && limit !== undefined) {
    return (
      <div className={styles["limitedMore"]}>
        <LimitMessage
          key={limitKey}
          heading={limitHeading}
          line={limitLine}
          retryAfterSeconds={limit.seconds}
          onRetry={onRetry}
        />
      </div>
    );
  }
  if (failed) {
    return (
      <>
        <p>More activities could not be loaded.</p>
        <button type="button" className={styles["retry"]} onClick={onRetry}>
          Try again
        </button>
      </>
    );
  }
  if (!hasMore) {
    return <p>That’s every match.</p>;
  }
  return null;
}
