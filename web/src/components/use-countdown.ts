import { useEffect, useState } from "react";

interface Count {
  /** The seconds the count started from. */
  from: number;
  /** The seconds still to go. */
  left: number;
}

/**
 * Counts down once a second from `seconds` and answers the whole seconds left, never below
 * zero. Given different seconds, it starts again from them. Zero, a negative number or a
 * value that is not a number answers zero at once. The timer stops at zero and when the
 * component using it goes away.
 */
export function useCountdown(seconds: number): number {
  const [count, setCount] = useState<Count>({ from: seconds, left: seconds });
  // New seconds restart the count during render, so the stale number never paints.
  if (!Object.is(count.from, seconds)) {
    setCount({ from: seconds, left: seconds });
  }
  const left = count.left > 0 ? count.left : 0;
  const running = left > 0;
  const startedFrom = count.from;

  useEffect(() => {
    if (!running) {
      return undefined;
    }
    const timer = setInterval(() => {
      setCount((current) => ({
        from: current.from,
        left: Math.max(0, current.left - 1),
      }));
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [running, startedFrom]);

  return left;
}
