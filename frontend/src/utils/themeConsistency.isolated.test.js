/**
 * Theme + search chrome contracts — no network, no DB.
 * Blue default is #1683F8; six accent swatches remain distinct and selectable.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cssPath = path.join(root, "index.css");
const themePath = path.join(root, "context", "ThemeContext.jsx");

describe("QuickCheck Hub theme consistency", () => {
  it("defines six distinct accent swatches and applies the selected accent", () => {
    const src = fs.readFileSync(themePath, "utf8");
    expect(src).toMatch(/export const PRIMARY_COLOR = "#1683F8"/);
    expect(src).toMatch(/makeAccent\("Blue", "#1683F8"/);
    expect(src).toMatch(/makeAccent\("Sky", "#38BDF8"/);
    expect(src).toMatch(/makeAccent\("Deep", "#6366F1"/);
    expect(src).toMatch(/makeAccent\("Red", "#EF4444"/);
    expect(src).toMatch(/makeAccent\("Purple", "#A855F7"/);
    expect(src).toMatch(/makeAccent\("Teal", "#14B8A6"/);
    expect(src).toMatch(/const accentValue = selected\.value/);
    expect(src).toMatch(/setProperty\("--primary-color", accentValue\)/);
    expect(src).toMatch(/setProperty\("--accent", accentValue\)/);
    expect(src).toMatch(/setProperty\("--qc-primary", accentValue\)/);
    expect(src).toMatch(/setProperty\("--sidebar-active-bg", accentValue\)/);
    // Regression: do not force non-blue swatches to the blue hex.
    expect(src).not.toMatch(/sky:\s*\{[^}]*value:\s*PRIMARY_COLOR/s);
    expect(src).not.toMatch(/red:\s*\{[^}]*value:\s*PRIMARY_COLOR/s);
    expect(src).not.toMatch(/teal:\s*"blue"/);
    expect(src).not.toMatch(/purple:\s*"blue"/);
  });

  it("CSS defaults --primary-color to Blue #1683F8 and wires accent aliases", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/--primary-color:\s*#1683F8\s*;/);
    expect(css).toMatch(/--accent:\s*var\(--primary-color\)\s*;/);
    expect(css).toMatch(/--qc-primary:\s*var\(--primary-color\)\s*;/);
  });

  it("uses one charcoal dark page background and shared surface hierarchy", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--bg:\s*#090D12/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--surface:\s*#111923/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--surface-2:\s*#16212D/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--border:\s*#273849/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--text:\s*#F8FAFC/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--muted:\s*#A8B7C8/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--sidebar-bg:\s*#090D12/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--qc-page-bg:\s*#090D12/s);
    expect(css).not.toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--bg:\s*#0B1118/s);
    expect(css).toMatch(/\.qc-auth-shell\s*\{[^}]*background:\s*var\(--bg\)/s);
  });

  it("sidebar active and primary buttons both use --accent", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/\.qc-btn-primary\s*\{[^}]*background:\s*var\(--accent\)/s);
    expect(css).toMatch(
      /\.qc-dashboard-sidebar\s+\.qc-nav-item\.is-active\s*\{[^}]*background:\s*var\(--accent\)/s
    );
    expect(css).toMatch(
      /\.qc-sidebar-brand__mark\s*\{[^}]*background:\s*var\(--accent\)/s
    );
  });

  it("search field overrides beat global input border specificity", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(
      /\.qc-search-field\s+input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/
    );
    expect(css).toMatch(
      /\.qc-search-field\s+input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\):focus/
    );
    expect(css).toMatch(/border:\s*0\s*!important/);
  });

  it("awaiting badges and checkboxes follow primary token (no alternate blue hexes)", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(
      /\.qc-status-badge\.is-awaiting\s*\{[^}]*var\(--primary-color\)/s
    );
    expect(css).not.toMatch(/#3b82f6/);
    expect(css).not.toMatch(/#60a5fa/);
    expect(css).not.toMatch(/#67e8f9/);
  });

  it("table rows use neutral dark hover, not accent-blue fills", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(
      /\.qc-table tbody tr:hover:not\(\.qc-table-empty\)\s*\{[^}]*background:\s*var\(--surface-2\)/s
    );
    expect(css).toMatch(
      /\.qc-table--registration tbody tr:hover:not\(\.qc-table-empty\)\s*\{[^}]*background:\s*var\(--surface-2\)/s
    );
    expect(css).toMatch(/\.qc-table tbody tr\.qc-table-empty:hover/);
    expect(css).not.toMatch(
      /\.qc-table tbody tr:hover:not\(\.qc-table-empty\)\s*\{[^}]*background:\s*var\(--accent-soft\)/s
    );
  });

  it("selectable cards keep dark surfaces and use primary borders", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/--selection-hover-bg:/);
    expect(css).toMatch(/--selection-selected-bg:/);
    expect(css).toMatch(
      /\.qc-selectable-card:hover\s*\{[^}]*border-color:\s*var\(--primary-color\)/s
    );
    expect(css).toMatch(
      /\.qc-selectable-card\.is-selected\s*\{[^}]*border-color:\s*var\(--primary-color\)[^}]*background:\s*var\(--surface-2\)/s
    );
    expect(css).toMatch(
      /\.qc-auth-add-entry\s*\{[^}]*border:\s*1px dashed var\(--primary-color\)/s
    );
    expect(css).toMatch(
      /\.qc-auth-add-entry\s*\{[^}]*background:\s*var\(--surface-2\)/s
    );
  });
});

