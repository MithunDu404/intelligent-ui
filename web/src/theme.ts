import { createContext, useContext, useEffect, useState } from "react";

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
  const theme: Theme = pref === "system" ? (systemDark ? "dark" : "light") : pref;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = CHART_COLORS[theme].page;
    try { pref === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, pref); } catch { /* private mode */ }
  }, [pref, theme]);
  return [pref, setPref, theme];
}

export const ThemeContext = createContext<Theme>("light");
export const useTheme = () => useContext(ThemeContext);

export const FONT = '"Anek Devanagari Variable", system-ui, sans-serif';

/** Colours for the drawing libraries, kept in step with the CSS variables in styles.css. */
export interface ChartColors {
  text: string; muted: string; grid: string; border: string; page: string; surface: string;
  palette: string[]; soft: string;
}

export const CHART_COLORS: Record<Theme, ChartColors> = {
  light: {
    text: "#101e24", muted: "#4b5e66", grid: "#dbe4e8", border: "#7a9099", page: "#f7f9fa", surface: "#ffffff",
    palette: ["#0e8f93", "#df7140", "#303fba", "#9e2b4c", "#6f9a2b", "#a05fc9"], soft: "#a6c0c7",
  },
  dark: {
    text: "#eaf2f5", muted: "#92a8b2", grid: "#1f3038", border: "#5a7582", page: "#0b1317", surface: "#132026",
    palette: ["#35b8bc", "#f89f7e", "#6064e2", "#ca4068", "#9ac455", "#b07fe0"], soft: "#3d5c67",
  },
};
