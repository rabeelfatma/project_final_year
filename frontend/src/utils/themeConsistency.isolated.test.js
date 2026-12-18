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

  it("uses canonical sidebar black for all dark chrome surfaces", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--bg:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--page:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--surface:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--surface-2:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--elevated:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--input-bg:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--header-bg:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--chart-tooltip-bg:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--border:\s*#243244/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--text:\s*#F8FAFC/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--muted:\s*#A8B7C8/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--sidebar-bg:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--qc-page-bg:\s*#070B0F/s);
    expect(css).toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--qc-card-bg:\s*#070B0F/s);
    expect(css).not.toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--surface:\s*#0C1218/s);
    expect(css).not.toMatch(/:root\[data-theme="dark"\]\s*\{[^}]*--surface:\s*#111923/s);
    expect(css).toMatch(/\.qc-auth-shell\s*\{[^}]*background:\s*var\(--bg\)/s);
    expect(css).toMatch(/\.qc-dashboard-sidebar[\s\S]*?background:\s*var\(--sidebar-bg\)/);
    // No leftover hard-coded near-black / navy page outliers.
    expect(css).not.toMatch(/background:\s*#0b0b0f\b/i);
    expect(css).not.toMatch(/background:\s*#121218\b/i);
    expect(css).not.toMatch(/background:\s*#0b1b33\b/i);
    expect(css).not.toMatch(/background:\s*#0a1628\b/i);
    expect(css).not.toMatch(/background:\s*#0C1218\b/i);
    expect(css).not.toMatch(/background:\s*#101820\b/i);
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
      /\.qc-status-badge\.is-awaiting[\s\S]*?var\(--status-pending/
    );
    expect(css).not.toMatch(/#3b82f6/);
    expect(css).not.toMatch(/#67e8f9/);
  });

  it("table rows use neutral dark hover, not accent-blue fills", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    // Global + directory/registration: transparent fill; accent via outline only.
    expect(css).toMatch(
      /\.qc-table tbody tr:hover:not\(\.qc-table-empty\)\s*\{[^}]*background:\s*transparent/s
    );
    expect(css).toMatch(
      /\.qc-table--registration tbody tr:hover:not\(\.qc-table-empty\)[\s\S]*?background:\s*transparent/
    );
    expect(css).toMatch(
      /\.qc-table--registration tbody tr:hover:not\(\.qc-table-empty\)[\s\S]*?outline-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-table--directory tbody tr:hover:not\(\.qc-table-empty\)[\s\S]*?outline-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-admin-assignments-table tbody tr\.qc-admin-assignment-row:hover[\s\S]*?outline-color:\s*var\(--accent\)/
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
      /\.qc-selectable-card\.is-selected\s*\{[^}]*border-color:\s*var\(--primary-color\)[^}]*background:\s*var\(--qc-card-bg,\s*var\(--bg\)\)/s
    );
    expect(css).toMatch(
      /\.qc-auth-add-entry\s*\{[^}]*border:\s*1px dashed var\(--primary-color\)/s
    );
    expect(css).toMatch(
      /\.qc-auth-add-entry\s*\{[^}]*background:\s*var\(--surface-2\)/s
    );
  });
});

