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
