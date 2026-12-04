import styles from "./limit-message.module.css";
import { useCountdown } from "./use-countdown";

export interface LimitMessageProps {
  /** What happened, such as "Too many searches in a short time". */
  heading: string;
  /** When the visitor can try again, such as "You can search again in a minute." */
  line: string;
  /** The seconds the API asked the visitor to wait. The button counts down from them. */
  retryAfterSeconds: number;
  /** Loads again what was refused. Called when the enabled button is pressed. */
  onRetry: () => void;
  /**
   * 1 when the message is the page's own heading, as on the activity page; 2 when it sits
   * inside a page that has one, as on search results. Defaults to 2.
   */
  headingLevel?: 1 | 2;
}

function tryAgainLabel(left: number): string {
  if (left <= 0) {
    return "Try again";
  }
  return left === 1
    ? "Try again in 1 second"
    : `Try again in ${String(left)} seconds`;
}

// The message shown when a read reaches its limit: a heading, a line, and one Try again
// button that counts down to when trying again can work. The heading and the line sit in a
// status region, announced once when the message appears. The button sits outside it, so
// the count is not read out each second.
export function LimitMessage({
  heading,
  line,
  retryAfterSeconds,
  onRetry,
  headingLevel = 2,
}: LimitMessageProps) {
  const left = useCountdown(retryAfterSeconds);
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const onPage = headingLevel === 1;

  return (
    <div className={styles["limit"]}>
      <div role="status" className={styles["announced"]}>
        <Heading className={styles[onPage ? "pageHeading" : "heading"]}>
          {heading}
        </Heading>
        <p className={styles[onPage ? "pageLine" : "line"]}>{line}</p>
      </div>
      <button
        type="button"
        className={styles["retry"]}
        disabled={left > 0}
        onClick={onRetry}
      >
        {tryAgainLabel(left)}
      </button>
    </div>
  );
}
