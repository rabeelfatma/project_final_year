/**
 * UI polish contracts: signup left visual + About admin/faculty border hover.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

describe("Signup side image restore", () => {
  it("PublicSignup uses AuthSplitLayout signup variant with auth-visual asset", () => {
    const signup = fs.readFileSync(
      path.join(root, "frontend", "src", "pages", "authentication", "PublicSignup.jsx"),
      "utf8"
    );
    const layout = fs.readFileSync(
      path.join(root, "frontend", "src", "components", "auth", "AuthSplitLayout.jsx"),
      "utf8"
    );
    const css = fs.readFileSync(path.join(root, "frontend", "src", "index.css"), "utf8");
    expect(signup).toMatch(/variant="signup"/);
    expect(layout).toMatch(/auth-visual\.webp/);
    expect(layout).toMatch(/qc-auth-shell--split-signup/);
    expect(css).toMatch(/\.qc-auth-shell--split-signup/);
    expect(
      fs.existsSync(path.join(root, "frontend", "public", "images", "auth-visual.webp"))
    ).toBe(true);
  });
});

describe("Landing Core Admin / Faculty hover", () => {
  it("applies accent border hover without transform lift on static about cards", () => {
    const src = fs.readFileSync(
      path.join(root, "frontend", "src", "pages", "landing", "LandingPage.jsx"),
      "utf8"
    );
    expect(src).toMatch(/qc-about-admin-card:hover/);
    expect(src).toMatch(/qc-about-faculty-card:hover/);
    expect(src).toMatch(/border-color:\s*var\(--accent/);
    expect(src).toMatch(/transform:\s*none\s*!important/);
  });
});
