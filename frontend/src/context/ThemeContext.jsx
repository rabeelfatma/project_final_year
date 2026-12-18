import { createContext, useContext, useEffect, useMemo, useState } from "react";

const ThemeContext = createContext(null);

/** Default Blue accent — matches Login / Submit Registration Request. */
export const PRIMARY_COLOR = "#1683F8";

function hexToRgba(hex, alpha) {
  const raw = String(hex || "").replace("#", "").trim();
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return `rgba(22, 131, 248, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function makeAccent(name, value, secondary, tertiary) {
  return {
    name,
    value,
    valueDark: value,
    soft: hexToRgba(value, 0.12),
    softDark: hexToRgba(value, 0.18),
    secondary: secondary || value,
    tertiary: tertiary || value,
  };
}

// Six distinct accent swatches. Blue default matches the Login button (#1683F8).
export const ACCENTS = {
  blue: makeAccent("Blue", "#1683F8", "#1683F8", "#1683F8"),
  sky: makeAccent("Sky", "#38BDF8", "#7DD3FC", "#0EA5E9"),
  deep: makeAccent("Deep", "#6366F1", "#818CF8", "#4F46E5"),
  red: makeAccent("Red", "#EF4444", "#F87171", "#DC2626"),
  purple: makeAccent("Purple", "#A855F7", "#C084FC", "#9333EA"),
  teal: makeAccent("Teal", "#14B8A6", "#2DD4BF", "#0D9488"),
};

const LEGACY_ACCENT_MAP = {
  cyan: "sky",
  green: "teal",
  emerald: "teal",
  orange: "blue",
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
    const selected = ACCENTS[accent] || ACCENTS.blue;
    const accentValue = selected.value;
    const soft = isDark ? selected.softDark : selected.soft;
    const secondary = selected.secondary || accentValue;
    const tertiary = selected.tertiary || accentValue;
    // Match centralized dark page/sidebar token (#070B0F) and light page token.
    const mixBase = isDark ? "#070B0F" : "#FFFFFF";

    document.documentElement.setAttribute("data-theme", theme);
    const root = document.documentElement;

    // Selected accent drives interactive chrome across the app.
    root.style.setProperty("--primary-color", accentValue);
    root.style.setProperty("--accent", accentValue);
    root.style.setProperty("--accent-soft", soft);
    root.style.setProperty("--accent-bg", soft);
    root.style.setProperty("--sidebar-active-bg", accentValue);
    root.style.setProperty("--sidebar-active-indicator", accentValue);
    root.style.setProperty("--sidebar-hover-bg", soft);
    root.style.setProperty("--qc-primary", accentValue);
    root.style.setProperty("--qc-primary-deep", tertiary);
    root.style.setProperty("--qc-primary-light", secondary);
    root.style.setProperty("--primary-indigo", accentValue);
    root.style.setProperty("--deep-indigo", tertiary);
    root.style.setProperty("--bright-indigo", secondary);
    root.style.setProperty("--violet", secondary);
    root.style.setProperty("--chart-primary", accentValue);
    root.style.setProperty("--chart-secondary", secondary);
    root.style.setProperty("--chart-tertiary", tertiary);
    root.style.setProperty(
      "--chart-quaternary",
      `color-mix(in srgb, ${accentValue} 28%, ${mixBase})`
    );
    root.style.setProperty("--chart-grid", isDark ? "#243244" : "#DCE6F0");
    root.style.setProperty("--chart-axis", isDark ? "#A8B7C8" : "#52657A");
    root.style.setProperty("--chart-tooltip-bg", isDark ? "#070B0F" : "#FFFFFF");
    // Selection chrome: accent border/ring first; keep fills subtle so surfaces stay dark.
    root.style.setProperty(
      "--selection-hover-bg",
      `color-mix(in srgb, ${accentValue} 8%, transparent)`
    );
    root.style.setProperty(
      "--selection-selected-bg",
      `color-mix(in srgb, ${accentValue} 10%, transparent)`
    );
    root.style.setProperty("--selection-border", accentValue);
    root.style.setProperty(
      "--selection-ring",
      `color-mix(in srgb, ${accentValue} 28%, transparent)`
    );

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
