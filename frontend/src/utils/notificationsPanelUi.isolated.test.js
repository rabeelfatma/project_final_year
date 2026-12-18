/**
 * Notifications popup chrome — shared DashboardTopBar panel for all roles.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = fs.readFileSync(path.join(root, "index.css"), "utf8");
const topBar = fs.readFileSync(
  path.join(root, "components/common/DashboardTopBar.jsx"),
  "utf8"
);

describe("Notifications panel UI (Admin/Teacher/Student shared)", () => {
  it("uses the shared portal overlay + panel from DashboardTopBar", () => {
    expect(topBar).toContain('className="qc-utility-overlay"');
    expect(topBar).toContain('className="qc-utility-panel"');
    expect(topBar).toContain("qc-filter-chip");
    expect(topBar).toContain("qc-toolbar-select");
    expect(topBar).toContain("qc-chat-toolbar-btn");
    expect(topBar).toContain("qc-notification-card");
    expect(topBar).toContain("qc-icon-btn");
    expect(topBar).toContain("OverflowMenu");
  });

  it("uses a neutral dark overlay without blue/slate tint", () => {
    expect(css).toMatch(
      /\.qc-utility-overlay\s*\{[^}]*background:\s*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\.48\s*\)/s
    );
    expect(css).toMatch(/\.qc-utility-overlay\s*\{[^}]*backdrop-filter:\s*none/s);
    expect(css).not.toMatch(
      /\.qc-utility-overlay\s*\{[^}]*background:\s*rgba\(\s*2\s*,\s*6\s*,\s*23/s
    );
  });

  it("keeps panel on canonical bg with dashboard border (no accent top bar)", () => {
    expect(css).toMatch(/\.qc-utility-panel\s*\{[^}]*background:\s*var\(--bg\)/s);
    expect(css).toMatch(/\.qc-utility-panel\s*\{[^}]*border:\s*1px solid var\(--border\)/s);
    expect(css).not.toMatch(
      /\.qc-utility-panel\s*\{[^}]*border-top:\s*2px solid var\(--accent\)/s
    );
  });

  it("scopes border-only hover for notification controls", () => {
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-filter-chip:not\(\.is-active\):hover[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-filter-chip:not\(\.is-active\):hover[\s\S]*?background:\s*var\(--bg\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-toolbar-select:hover[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-icon-btn:hover:not\(:disabled\)[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-icon-btn:hover:not\(:disabled\)[\s\S]*?background:\s*var\(--bg\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-overflow-trigger:hover:not\(:disabled\)[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-notification-card:hover[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-notification-card:hover[\s\S]*?background:\s*var\(--bg\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel \.qc-chat-toolbar-btn:hover:not\(:disabled\)[\s\S]*?border-color:\s*var\(--accent\)/
    );
  });
});
