import { CopyButton } from "@/components/copy-button";
import styles from "./example-request.module.css";

/** The request a visitor can paste into their agent. Copy copies it exactly as written. */
export const EXAMPLE_REQUEST =
  "Set up a new Temporal project in Python with a workflow that charges a customer's card with Stripe and then emails them a receipt. Look on Durables for activities that already do each step, and tell me which ones you used and who published them.";

// The example request in a bordered box, with the shared Copy button in the box's top-right
// corner. The button's status sits beside it, and the request's text runs around the two.
export function ExampleRequest() {
  return (
    <div className={styles["box"]}>
      <div className={styles["copy"]}>
        <CopyButton
          text={EXAMPLE_REQUEST}
          accessibleName="Copy example request"
        />
      </div>
      <blockquote className={styles["request"]}>{EXAMPLE_REQUEST}</blockquote>
    </div>
  );
}
