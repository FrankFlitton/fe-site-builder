import { useEffect, useId, useRef } from "react";
import { useEscapeStackStore } from "@/store/escapeStackStore";

/**
 * Registers `dismiss` on the shared Escape stack while `active` is true, so
 * this overlay is dismissed by Escape only when it's the most recently
 * activated one — see escapeStackStore.ts for why that matters.
 */
export function useEscapeDismiss(active: boolean, dismiss: () => void) {
  const id = useId();
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => {
    if (!active) return;
    const { push, remove } = useEscapeStackStore.getState();
    push({ id, dismiss: () => dismissRef.current() });
    return () => remove(id);
  }, [active, id]);
}
