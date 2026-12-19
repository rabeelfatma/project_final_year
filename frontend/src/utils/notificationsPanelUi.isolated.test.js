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
    expect(topBar).toContain(
      'className="qc-utility-overlay qc-utility-overlay--notifications"'
    );
    expect(topBar).toContain(
      'className="qc-utility-panel qc-utility-panel--notifications"'
    );
    expect(topBar).toContain("qc-filter-chip");
    expect(topBar).toContain("qc-toolbar-select");
    expect(topBar).toContain("qc-chat-toolbar-btn");
    expect(topBar).toContain("qc-notification-card");
    expect(topBar).toContain("qc-icon-btn");
    expect(topBar).toContain("OverflowMenu");
  });

  it("uses a subtle dark overlay without blue/slate tint or blur", () => {
    expect(css).toMatch(
      /\.qc-utility-overlay\s*\{[^}]*background:\s*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\.22\s*\)/s
    );
    expect(css).toMatch(
      /\.qc-utility-overlay--notifications\s*\{[^}]*background:\s*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\.18\s*\)/s
    );
    expect(css).toMatch(
      /\.qc-utility-overlay\s*\{[^}]*backdrop-filter:\s*none\s*!important/s
    );
    expect(css).toMatch(
      /\.qc-utility-overlay\s*\{[^}]*-webkit-backdrop-filter:\s*none\s*!important/s
    );
    expect(css).toMatch(/\.qc-utility-overlay\s*\{[^}]*filter:\s*none\s*!important/s);
    expect(css).toContain("qc-utility-overlay--notifications");
    expect(topBar).toContain("qc-utility-overlay--notifications");
    expect(css).not.toMatch(
      /\.qc-utility-overlay\s*\{[^}]*background:\s*rgba\(\s*2\s*,\s*6\s*,\s*23/s
    );
    expect(css).not.toMatch(
      /qc-utility-overlay--notifications[^\{]*\{[^}]*backdrop-filter:\s*blur/s
    );
  });

  it("matches sidebar dark background and border (no accent top bar)", () => {
    expect(css).toMatch(
      /\.qc-utility-panel--notifications\s*\{[^}]*background:\s*var\(--sidebar-bg\)/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications\s*\{[^}]*border:\s*1px solid var\(--sidebar-border\)/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel\.qc-utility-panel--notifications\s*\{[^}]*background:\s*var\(--sidebar-bg\)\s*!important/s
    );
    expect(css).not.toMatch(
      /\.qc-utility-panel--notifications\s*\{[^}]*border-top:\s*2px solid var\(--accent\)/s
    );
  });

  it("scopes accent-border hover/focus for cards and controls", () => {
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-filter-chip:not\(\.is-active\):hover[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-filter-chip:not\(\.is-active\):hover[\s\S]*?background:\s*var\(--sidebar-bg\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-toolbar-select:hover[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-icon-btn:hover:not\(:disabled\)[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-icon-btn:hover:not\(:disabled\)[\s\S]*?background:\s*var\(--sidebar-bg\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-overflow-trigger:hover:not\(:disabled\)[\s\S]*?border-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-overflow-trigger:hover:not\(:disabled\)[\s\S]*?color:\s*var\(--accent\)/
    );
    // Cards: sidebar bg always; accent border only on hover/focus
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notification-card(?:,\s*\.qc-utility-panel--notifications \.qc-notification-card\.is-unread)?\s*\{[^}]*background:\s*var\(--sidebar-bg\)\s*!important/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notification-card:hover[\s\S]*?border-color:\s*var\(--accent\)\s*!important/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notification-card:hover[\s\S]*?background:\s*var\(--sidebar-bg\)\s*!important/
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notification-card:focus-visible[\s\S]*?border-color:\s*var\(--accent\)\s*!important/
    );
    expect(css).not.toMatch(
      /\.qc-utility-panel--notifications \.qc-notification-card\.is-unread\s*\{[^}]*color-mix/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notification-card__menu \.qc-overflow-trigger:hover:not\(:disabled\)[\s\S]*?color:\s*var\(--accent\)/
    );
    expect(css).toMatch(/\.qc-utility-panel--notifications \.qc-notifications-list\s*\{/);
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notification-card__menu\s*\{/
    );
    expect(topBar).toContain("qc-notification-card__menu");
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-chat-toolbar-btn:hover:not\(:disabled\)[\s\S]*?border-color:\s*var\(--accent\)/
    );
  });

  it("keeps a single list scrollbar (panel itself does not scroll)", () => {
    expect(css).toMatch(
      /\.qc-utility-panel\s*\{[^}]*overflow:\s*hidden\s*!important/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notifications-list\s*\{[^}]*overflow-y:\s*auto/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notifications-list\s*\{[^}]*overflow-x:\s*hidden/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notifications-list\s*\{[^}]*max-height:\s*none/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notifications-list::-webkit-scrollbar\s*\{[^}]*width:\s*6px/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notifications-list::-webkit-scrollbar-thumb:hover\s*\{[^}]*background:\s*var\(--accent/s
    );
    expect(topBar).toContain("qc-notifications-header");
    expect(topBar).toContain("qc-notifications-list");
  });

  it("keeps Unread, All types, Mark all read, and ⋮ on one toolbar row", () => {
    expect(topBar).toContain("qc-notifications-toolbar__actions");
    expect(topBar).toContain("qc-notifications-mark-read");
    expect(topBar).toContain("qc-notifications-toolbar__menu");
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notifications-toolbar\s*\{[^}]*flex-wrap:\s*nowrap/s
    );
    expect(css).toMatch(
      /\.qc-utility-panel--notifications \.qc-notifications-toolbar__actions\s*\{[^}]*inline-flex/s
    );
    const toolbarIdx = topBar.indexOf('className="qc-notifications-toolbar mb-3"');
    const markIdx = topBar.indexOf("qc-notifications-mark-read", toolbarIdx);
    const menuIdx = topBar.indexOf("qc-notifications-toolbar__menu", toolbarIdx);
    expect(toolbarIdx).toBeGreaterThan(-1);
    expect(markIdx).toBeGreaterThan(toolbarIdx);
    expect(menuIdx).toBeGreaterThan(markIdx);
  });
});
