import {
  useAnalyticsChoice,
  writeAnalyticsChoice,
  type AnalyticsChoice,
  type MadeAnalyticsChoice,
} from "@/lib/analytics";
import { useId } from "react";
import styles from "./analytics-choice-panel.module.css";

const choiceLines: Readonly<Record<AnalyticsChoice, string>> = {
  accepted: "Analytics: you've accepted Google Analytics.",
  declined: "Analytics: you've declined Google Analytics.",
  unset: "Analytics: you haven't chosen yet.",
};

// The Privacy page's analytics choice (ADR 0017): the current choice, then Decline and Accept.
// It reads and writes the choice through the analytics module only, so a choice made on the
// cookie bar or in another tab shows here at once. The line is the status region, so a change
// is announced; it is in the markup from the first render.
export function AnalyticsChoicePanel() {
  const choice = useAnalyticsChoice();
  const lineId = useId();

  function choose(next: MadeAnalyticsChoice) {
    if (next !== choice) writeAnalyticsChoice(next);
  }

  return (
    <div role="group" aria-labelledby={lineId} className={styles["panel"]}>
      <p id={lineId} role="status" className={styles["line"]}>
        {choiceLines[choice]}
      </p>
      <div className={styles["buttons"]}>
        <ChoiceButton
          label="Decline"
          className={styles["decline"]}
          pressed={choice === "declined"}
          onClick={() => {
            choose("declined");
          }}
        />
        <ChoiceButton
          label="Accept"
          className={styles["accept"]}
          pressed={choice === "accepted"}
          onClick={() => {
            choose("accepted");
          }}
        />
      </div>
    </div>
  );
}

interface ChoiceButtonProps {
  label: string;
  className: string | undefined;
  pressed: boolean;
  onClick: () => void;
}

function ChoiceButton({
  label,
  className,
  pressed,
  onClick,
}: ChoiceButtonProps) {
  return (
    <button
      type="button"
      className={`${styles["button"] ?? ""} ${className ?? ""}`}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {pressed && (
        <svg
          className={styles["check"]}
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12l5 5 9-10" />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}
