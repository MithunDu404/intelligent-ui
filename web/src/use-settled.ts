import { useEffect, useRef, useState } from "react";

type Doings = { [k: string]: (...args: never[]) => unknown };
/** The same functions on every render, each running its newest version. */
export function useSettled<T extends object>(now: T): T {
  const latest = useRef(now as Doings);
  latest.current = now as Doings;
  return useState(() => Object.fromEntries(Object.keys(now).map((k) => [k, (...args: never[]) => latest.current[k](...args)])) as T)[0];
}

export function useNarrow(query: string): boolean {
  const [narrow, setNarrow] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return narrow;
}

/** The value from before for as long as the new one is the same in what matters, so that what is drawn from it can be skipped. */
export function useSame<T>(now: T, same: (a: T, b: T) => boolean): T {
  const kept = useRef(now);
  if (kept.current !== now && !same(kept.current, now)) kept.current = now;
  return kept.current;
}
export const alikeIn = <T,>(...keys: (keyof T)[]) => (a: T[], b: T[]) => a.length === b.length && a.every((x, i) => x === b[i] || keys.every((k) => x[k] === b[i][k]));
