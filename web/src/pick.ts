import { createContext, useContext } from "react";

export interface Sort { column: number; down: boolean }
/** What a visual needs to know to let its parts be picked, and how to show them. */
export interface Picking {
  id?: string;
  /** Its parts may grow in, because its data is arriving or the user just asked to see it this way. A visual in an old chat is simply there. */
  live?: "data" | "view";
  picked: string[]; marked: string[];
  /** It fills the screen, so it may be taller. */
  big?: boolean;
  /** Picks or drops a part. With `range`, also everything between it and the last one picked. */
  toggle?: (name: string, range?: boolean) => void;
  scale?: number[] | null;
  /** Cells of a table whose numbers did not come from the user. See check-numbers.ts. */
  doubt?: ReadonlySet<string>;
  /** The same, as parts of a chart. */
  doubtful?: string[];
  /** The order a table is sorted in, kept here so Copy and the other views know it. */
  sort?: Sort | null; onSort?: (sort: Sort | null) => void;
}
export const PickContext = createContext<Picking>({ picked: [], marked: [] });
export const usePicking = () => useContext(PickContext);

/** How a hint says to look at a part: a finger can't point without touching. */
export const pointAt = () => (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? "Tap" : "Point at");
