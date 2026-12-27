import { useSyncExternalStore } from "react";

/**
 * What is open on a page, by account and outside of the page: whoever leaves
 * one and takes a link back gets another one, with the first still under it.
 * All of them show the same. It is gone when the tab is closed.
 */
export function keptByAccount<T>(nothing: T, isWorthKeeping: (its: T) => boolean) {
  const all = new Map<string, T>();
  const pages = new Set<() => void>();

  function follow(look: () => void): () => void {
    pages.add(look);
    return () => {
      pages.delete(look);
    };
  }
  const of = (userId: string): T => all.get(userId) ?? nothing;
  function put(userId: string, its: T | null): void {
    if (its !== null && isWorthKeeping(its)) all.set(userId, its);
    else all.delete(userId);
    for (const look of pages) look();
  }
  return {
    of,
    put,
    change: (userId: string, change: (now: T) => Partial<T>): void => put(userId, { ...of(userId), ...change(of(userId)) }),
    /** For a page, which is drawn anew with every change. */
    useIt: (userId: string): T => useSyncExternalStore(follow, () => of(userId)),
    /** For logging out. */
    forget: (): void => {
      for (const userId of [...all.keys()]) put(userId, null);
    },
    some: (test: (its: T) => boolean): boolean => [...all.values()].some(test),
  };
}
