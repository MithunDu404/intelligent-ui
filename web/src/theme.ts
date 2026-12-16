import { createContext, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";

export type ThemePref = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "iui-theme";
const media = () => (typeof window !== "undefined" && window.matchMedia
  ? window.matchMedia("(prefers-color-scheme: dark)") : null);

export function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch { return "system"; }
}

/** The user's choice (system, light or dark) and what it resolves to right now. */
export function useThemePref(): [ThemePref, (p: ThemePref) => void, Theme] {
  const [pref, setPref] = useState<ThemePref>(readPref);
  const [systemDark, setSystemDark] = useState(() => !!media()?.matches);
  useEffect(() => {
    const m = media();
    if (!m) return;
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const [printing, setPrinting] = useState(false);   // paper is white
  useEffect(() => {
    const [on, off] = [true, false].map((to) => () => flushSync(() => setPrinting(to)));
    window.addEventListener("beforeprint", on); window.addEventListener("afterprint", off);
    return () => { window.removeEventListener("beforeprint", on); window.removeEventListener("afterprint", off); };
  }, []);
  const theme: Theme = printing ? "light" : pref === "system" ? (systemDark ? "dark" : "light") : pref;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = CHART_COLORS[theme].desk;
    try { pref === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, pref); } catch { /* private mode */ }
  }, [pref, theme]);
  return [pref, setPref, theme];
}

export const ThemeContext = createContext<Theme>("light");
export const useTheme = () => useContext(ThemeContext);

export const FONT = '"Anek Devanagari Variable", system-ui, sans-serif';

/** Colours for the drawing libraries, kept in step with the CSS variables in styles.css. `page` is the sheet a visual stands on, `desk` the page around it.
 * Stardust (docs/look.md): `palette[0]` is the lit ink of what matters, `soft` the dust of the rest; the other hues are soft and kept
 * for things that must be told apart. `accent` is the one highlight of a drawing, a widget or a 3D scene, where ink is the outline. */
export interface ChartColors {
  text: string; muted: string; grid: string; border: string; page: string; desk: string; surface: string;
  palette: string[]; soft: string; accent: string;
}

export const CHART_COLORS: Record<Theme, ChartColors> = {
  light: {
    text: "#16181d", muted: "#5a6070", grid: "#dfe3eb", border: "#868c9c", page: "#ffffff", desk: "#f3f5f9", surface: "#ffffff",
    palette: ["#1d2130", "#4a72b8", "#bd6a3f", "#348a6a", "#a14e7c", "#8a7330"], soft: "#d3d7df", accent: "#4a72b8",
  },
  dark: {
    text: "#eef0f5", muted: "#a4aaba", grid: "#272b39", border: "#6e7487", page: "#0e1017", desk: "#06070b", surface: "#12141c",
    palette: ["#e8ecf5", "#8fb0e0", "#e0a17c", "#83c4aa", "#cf8fb0", "#c9b47e"], soft: "#3a3f4d", accent: "#8fb0e0",
  },
};
