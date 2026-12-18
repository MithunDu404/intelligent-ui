import { createContext, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";

export type ThemePref = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "iui-theme";
const media = () => (typeof window !== "undefined" && window.matchMedia
  ? window.matchMedia("(prefers-color-scheme: dark)") : null);

function readPref(): ThemePref {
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
 * Stardust (docs/look.md): `palette[0]` is the sunlight on what matters, `soft` the dust of the rest; the other hues are kept
 * for things that must be told apart, `palette[2]` also for what is below zero. `accent` is the one highlight of a drawing, a widget or a 3D scene, where ink is the outline. */
export interface ChartColors {
  text: string; muted: string; grid: string; border: string; page: string; desk: string; surface: string;
  palette: string[]; soft: string; accent: string;
}

export const CHART_COLORS: Record<Theme, ChartColors> = {
  light: {
    text: "#14191c", muted: "#58605f", grid: "#e6dece", border: "#88877e", page: "#fffdf8", desk: "#f5efe4", surface: "#fffdf8",
    palette: ["#dd5a1e", "#427679", "#224692", "#6b5406", "#801d53", "#6f9779"], soft: "#d6d8d2", accent: "#dd5a1e",
  },
  dark: {
    text: "#fff8ec", muted: "#abb0ad", grid: "#26343b", border: "#727c80", page: "#0e171d", desk: "#060d12", surface: "#121d24",
    palette: ["#ff9a5e", "#82bec3", "#6d93c7", "#fccd67", "#cc7386", "#a2dfbd"], soft: "#3a4a52", accent: "#ff9a5e",
  },
};
