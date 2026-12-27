import { useState } from "react";

/** Whether a form says something else by now than when it was opened. */
export function useIsChanged(says: unknown): boolean {
  const now = JSON.stringify(says);
  const [first] = useState(now);
  return now !== first;
}
