/**
 * Theme + search chrome contracts — no network, no DB.
 * Primary interactive blue must stay locked to #1683F8.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cssPath = path.join(root, "index.css");
const themePath = path.join(root, "context", "ThemeContext.jsx");

describe("QuickCheck Hub theme consistency", () => {
  it("locks primary interactive tokens to #1683F8", () => {
    const src = fs.readFileSync(themePath, "utf8");
    expect(src).toMatch(/export const PRIMARY_COLOR = "#1683F8"/);
    expect(src).toMatch(/setProperty\("--primary-color", PRIMARY_COLOR\)/);
    expect(src).toMatch(/setProperty\("--accent", PRIMARY_COLOR\)/);
    expect(src).toMatch(/setProperty\("--qc-primary", PRIMARY_COLOR\)/);
    expect(src).toMatch(/setProperty\("--sidebar-active-bg", PRIMARY_COLOR\)/);
    expect(src).not.toMatch(/value:\s*"#60B5FF"/);
    expect(src).not.toMatch(/value:\s*"#0969DA"/);
  });

  it("CSS defines --primary-color as #1683F8 and wires accent aliases", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/--primary-color:\s*#1683F8\s*;/);
    expect(css).toMatch(/--accent:\s*var\(--primary-color\)\s*;/);
    expect(css).toMatch(/--qc-primary:\s*var\(--primary-color\)\s*;/);
    expect(css).not.toMatch(/--qc-primary-deep:\s*#0969DA/);
    expect(css).not.toMatch(/--qc-primary-light:\s*#60B5FF/);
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

  it("awaiting badges and checkboxes do not use alternate blue hexes", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(
      /\.qc-status-badge\.is-awaiting\s*\{[^}]*var\(--primary-color\)/s
    );
    expect(css).not.toMatch(/#3b82f6/);
    expect(css).not.toMatch(/#60a5fa/);
    expect(css).not.toMatch(/#67e8f9/);
  });

  it("selectable cards tint with primary blue instead of solid dark fills", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toMatch(/--selection-hover-bg:/);
    expect(css).toMatch(/--selection-selected-bg:/);
    expect(css).toMatch(
      /\.qc-selectable-card:hover\s*\{[^}]*border-color:\s*var\(--primary-color\)/s
    );
    expect(css).toMatch(
      /\.qc-selectable-card\.is-selected\s*\{[^}]*border-color:\s*var\(--primary-color\)/s
    );
    expect(css).toMatch(
      /\.qc-selectable-card:hover\s*\{[^}]*color-mix\(in srgb,\s*var\(--primary-color\)/s
    );
  });
});

