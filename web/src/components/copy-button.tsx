import { useState } from "react";
import styles from "./copy-button.module.css";

export const COPY_FAILED_MESSAGE =
  "Couldn't copy the code. Select it and copy it yourself.";

export interface CopyButtonProps {
  /** What a press copies, exactly as given. */
  text: string;
  /** The button's whole accessible name, such as "Copy install command". */
  accessibleName: string;
}

interface CopyResult {
  outcome: "copied" | "failed";
  /** The text the outcome belongs to, so a new `text` starts with an empty status. */
  text: string;
  /** Which press this was. Each press shows a new node, so the same outcome is announced again. */
  press: number;
}

// The site's Copy button (web/CONVENTIONS.md, Code display and Accessibility): a status
// region that is in the markup from the start, then the button. A copy shows "Copied" in the
// region, and a copy the clipboard refuses shows the failure message. The two are siblings
// with no wrapper, so whatever holds them lays them out; the status takes its colour from there.
export function CopyButton({ text, accessibleName }: CopyButtonProps) {
  const [copy, setCopy] = useState<CopyResult | null>(null);
  const shown = copy?.text === text ? copy : null;

  async function copyText() {
    let outcome: CopyResult["outcome"];
    try {
      await navigator.clipboard.writeText(text);
      outcome = "copied";
    } catch {
      outcome = "failed";
    }
    setCopy((last) => ({ outcome, text, press: (last?.press ?? 0) + 1 }));
  }

  return (
    <>
      <p role="status" className={styles["status"]}>
        {shown && (
          <span key={shown.press}>
            {shown.outcome === "copied" ? "Copied" : COPY_FAILED_MESSAGE}
          </span>
        )}
      </p>
      <button
        type="button"
        className={styles["button"]}
        aria-label={accessibleName}
        onClick={() => void copyText()}
      >
        Copy
      </button>
    </>
  );
}
