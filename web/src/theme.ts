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

/** Colours for the drawing libraries, kept in step with the CSS variables in styles.css. `page` is the sheet a visual stands on, `desk` the page around it. */
export interface ChartColors {
  text: string; muted: string; grid: string; border: string; page: string; desk: string; surface: string;
  palette: string[]; soft: string;
}

export const CHART_COLORS: Record<Theme, ChartColors> = {
  light: {
    text: "#1b1d1b", muted: "#5f635e", grid: "#e9eae6", border: "#858a83", page: "#ffffff", desk: "#fbfbfa", surface: "#ffffff",
    palette: ["#005ed4", "#fb651c", "#08a97d", "#901a7f", "#8b6000", "#b272e7"], soft: "#bfd0e8",
  },
  dark: {
    text: "#eceeeb", muted: "#a1a59f", grid: "#2c2e2c", border: "#737872", page: "#1a1b1a", desk: "#141514", surface: "#202220",
    palette: ["#6aabf2", "#fd904f", "#2ddca6", "#e1418e", "#9e7d17", "#9a62f3"], soft: "#465668",
  },
};
