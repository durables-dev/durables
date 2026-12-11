import { useAnalyticsChoice, writeAnalyticsChoice } from "@/lib/analytics";
import type { MouseEvent } from "react";
import { Link } from "react-router";
import styles from "./cookie-bar.module.css";

const privacyPath = "/privacy";

// The analytics cookie bar (ADR 0017). It shows while the visitor has not chosen, and closes
// as soon as a choice is stored, here or anywhere else on the site. The page frame draws it
// last, after the footer, and leaves it out on the Privacy page. It never takes focus.
export function CookieBar() {
  const choice = useAnalyticsChoice();
  if (choice !== "unset") return null;

  return (
    <section aria-label="Analytics cookies" className={styles["bar"]}>
      <p className={styles["text"]}>
        We use Google Analytics cookies if you accept. You can change this on
        the{" "}
        <Link to={privacyPath} className={styles["link"]} onClick={openAtTop}>
          Privacy page
        </Link>
        .
      </p>
      <div className={styles["buttons"]}>
        <button
          type="button"
          className={styles["decline"]}
          onClick={() => {
            writeAnalyticsChoice("declined");
          }}
        >
          Decline
        </button>
        <button
          type="button"
          className={styles["accept"]}
          onClick={() => {
            writeAnalyticsChoice("accepted");
          }}
        >
          Accept
        </button>
      </div>
    </section>
  );
}

// The router keeps the window's scroll position between pages, and the bar is followed from
// wherever the visitor has scrolled to. The Privacy page opens at its top. A click that opens
// a new tab or window leaves this page where it is.
function openAtTop(event: MouseEvent<HTMLAnchorElement>) {
  const newTabOrWindow =
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey;
  if (!newTabOrWindow) window.scrollTo(0, 0);
}
