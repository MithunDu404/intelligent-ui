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
    try { pref === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, pref); } catch { /* private mode */ }
  }, [pref, theme]);
  return [pref, setPref, theme];
}

export const ThemeContext = createContext<Theme>("light");
export const useTheme = () => useContext(ThemeContext);

/** Colours for charts, kept in step with the CSS variables in styles.css. */
export interface ChartColors { text: string; muted: string; grid: string; axis: string; palette: string[]; tooltipBg: string }

export const CHART_COLORS: Record<Theme, ChartColors> = {
  light: {
    text: "#1c1d22", muted: "#6b6f7b", grid: "#ececf1", axis: "#d6d7de", tooltipBg: "#ffffff",
    palette: ["#5b5bd6", "#12a594", "#e5484d", "#f5a524", "#8e4ec6", "#0090ff"],
  },
  dark: {
    text: "#ececf1", muted: "#9b9ead", grid: "#2a2b33", axis: "#3a3c47", tooltipBg: "#1b1c22",
    palette: ["#8b8dfc", "#3dd6bd", "#ff6b70", "#ffc53d", "#bf7af0", "#52a9ff"],
  },
};
