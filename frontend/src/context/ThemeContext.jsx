import { createContext, useContext, useEffect, useMemo, useState } from "react";

const ThemeContext = createContext(null);

/** Exact QuickCheck Hub primary blue — sampled from Submit Registration Request. */
export const PRIMARY_COLOR = "#1683F8";
export const PRIMARY_SOFT_LIGHT = "rgba(22, 131, 248, 0.12)";
export const PRIMARY_SOFT_DARK = "rgba(22, 131, 248, 0.18)";

// Accent swatches remain in Settings UI. Primary interactive chrome always uses PRIMARY_COLOR
// so sky/deep/legacy blues cannot drift the application away from #1683F8.
export const ACCENTS = {
  blue: {
    name: "Blue",
    value: PRIMARY_COLOR,
    valueDark: PRIMARY_COLOR,
    soft: PRIMARY_SOFT_LIGHT,
    softDark: PRIMARY_SOFT_DARK,
    secondary: PRIMARY_COLOR,
    tertiary: PRIMARY_COLOR,
  },
  sky: {
    name: "Sky",
    value: PRIMARY_COLOR,
    valueDark: PRIMARY_COLOR,
    soft: PRIMARY_SOFT_LIGHT,
    softDark: PRIMARY_SOFT_DARK,
    secondary: PRIMARY_COLOR,
    tertiary: PRIMARY_COLOR,
  },
  deep: {
    name: "Deep",
    value: PRIMARY_COLOR,
    valueDark: PRIMARY_COLOR,
    soft: PRIMARY_SOFT_LIGHT,
    softDark: PRIMARY_SOFT_DARK,
    secondary: PRIMARY_COLOR,
    tertiary: PRIMARY_COLOR,
  },
  red: {
    name: "Red",
    value: PRIMARY_COLOR,
    valueDark: PRIMARY_COLOR,
    soft: PRIMARY_SOFT_LIGHT,
    softDark: PRIMARY_SOFT_DARK,
    secondary: PRIMARY_COLOR,
    tertiary: PRIMARY_COLOR,
  },
  purple: {
    name: "Purple",
    value: PRIMARY_COLOR,
    valueDark: PRIMARY_COLOR,
    soft: PRIMARY_SOFT_LIGHT,
    softDark: PRIMARY_SOFT_DARK,
    secondary: PRIMARY_COLOR,
    tertiary: PRIMARY_COLOR,
  },
  teal: {
    name: "Teal",
    value: PRIMARY_COLOR,
    valueDark: PRIMARY_COLOR,
    soft: PRIMARY_SOFT_LIGHT,
    softDark: PRIMARY_SOFT_DARK,
    secondary: PRIMARY_COLOR,
    tertiary: PRIMARY_COLOR,
  },
};

const LEGACY_ACCENT_MAP = {
  cyan: "blue",
  green: "blue",
  orange: "blue",
  emerald: "blue",
  sky: "blue",
  deep: "blue",
  red: "blue",
  purple: "blue",
  teal: "blue",
};

function resolveAccentKey(stored) {
  if (LEGACY_ACCENT_MAP[stored]) return LEGACY_ACCENT_MAP[stored];
  if (ACCENTS[stored]) return stored;
  return "blue";
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "dark");
  const [accent, setAccentState] = useState(() =>
    resolveAccentKey(localStorage.getItem("accent") || "blue")
  );

  const setAccent = (key) => {
    setAccentState(resolveAccentKey(key));
  };

  useEffect(() => {
    const isDark = theme === "dark";
    const soft = isDark ? PRIMARY_SOFT_DARK : PRIMARY_SOFT_LIGHT;
    const mixBase = isDark ? "#0B1118" : "#FFFFFF";

    document.documentElement.setAttribute("data-theme", theme);
    const root = document.documentElement;

    // Single source of truth for primary interactive blue across the app.
    root.style.setProperty("--primary-color", PRIMARY_COLOR);
    root.style.setProperty("--accent", PRIMARY_COLOR);
    root.style.setProperty("--accent-soft", soft);
    root.style.setProperty("--accent-bg", soft);
    root.style.setProperty("--sidebar-active-bg", PRIMARY_COLOR);
    root.style.setProperty("--sidebar-active-indicator", PRIMARY_COLOR);
    root.style.setProperty("--sidebar-hover-bg", soft);
    root.style.setProperty("--qc-primary", PRIMARY_COLOR);
    root.style.setProperty("--qc-primary-deep", PRIMARY_COLOR);
    root.style.setProperty("--qc-primary-light", PRIMARY_COLOR);
    root.style.setProperty("--primary-indigo", PRIMARY_COLOR);
    root.style.setProperty("--deep-indigo", PRIMARY_COLOR);
    root.style.setProperty("--bright-indigo", PRIMARY_COLOR);
    root.style.setProperty("--violet", PRIMARY_COLOR);
    root.style.setProperty("--chart-primary", PRIMARY_COLOR);
    root.style.setProperty("--chart-secondary", PRIMARY_COLOR);
    root.style.setProperty("--chart-tertiary", PRIMARY_COLOR);
    root.style.setProperty(
      "--chart-quaternary",
      `color-mix(in srgb, ${PRIMARY_COLOR} 28%, ${mixBase})`
    );
    root.style.setProperty("--chart-grid", isDark ? "#263849" : "#DCE6F0");
    root.style.setProperty("--chart-axis", isDark ? "#A8B8C9" : "#52657A");
    root.style.setProperty("--chart-tooltip-bg", isDark ? "#111C27" : "#FFFFFF");
    localStorage.setItem("theme", theme);
    localStorage.setItem("accent", accent);
  }, [theme, accent]);

  const value = useMemo(
    () => ({
      theme,
      accent,
      accents: ACCENTS,
      primaryColor: PRIMARY_COLOR,
      setTheme,
      setAccent,
      toggleTheme: () => setTheme((prev) => (prev === "dark" ? "light" : "dark")),
    }),
    [theme, accent]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
