/**
 * Isolated frontend contract: Google-only social buttons (Vitest).
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const socialPath = path.join(
  root,
  "frontend",
  "src",
  "components",
  "auth",
  "AuthSocialButtons.jsx"
);
const loginPath = path.join(
  root,
  "frontend",
  "src",
  "pages",
  "authentication",
  "Login.jsx"
);
const cssPath = path.join(root, "frontend", "src", "index.css");

describe("AuthSocialButtons Google-only UI", () => {
  it("contains Continue with Google and no other social providers", () => {
    const src = fs.readFileSync(socialPath, "utf8");
    expect(src).toMatch(/Continue with Google/);
    expect(src).toMatch(/oauth\/google\/start/);
    expect(src).not.toMatch(/Continue with GitHub/);
    expect(src).not.toMatch(/Continue with Facebook/);
    expect(src).not.toMatch(/GitHubIcon/);
    expect(src).not.toMatch(/FacebookIcon/);
    expect(src).not.toMatch(/btn--github/);
    expect(src).not.toMatch(/btn--facebook/);
    expect(src).not.toMatch(/not configured/i);
    expect(src).not.toMatch(/Coming Soon/i);
  });

  it("Login page uses Google button only through AuthSocialButtons", () => {
    const src = fs.readFileSync(loginPath, "utf8");
    expect(src).toMatch(/AuthSocialButtons/);
    expect(src).not.toMatch(/Continue with GitHub/);
    expect(src).not.toMatch(/Continue with Facebook/);
  });

  it("auth CSS no longer styles github/facebook social buttons", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).not.toMatch(/\.qc-auth-social__btn--github\b/);
    expect(css).not.toMatch(/\.qc-auth-social__btn--facebook\b/);
    expect(css).toMatch(/\.qc-auth-social__btn--google\b/);
  });

  it("centers a full-width Google button under the divider", () => {
    const css = fs.readFileSync(cssPath, "utf8");
    const socialBlock = css.match(/\.qc-auth-social\s*\{[^}]+\}/);
    expect(socialBlock?.[0] || "").toMatch(/justify-content:\s*center/);
    expect(socialBlock?.[0] || "").not.toMatch(/grid-template-columns/);
    expect(css).toMatch(/\.qc-auth-social__btn\s*\{[^}]*width:\s*100%/s);
    expect(css).toMatch(/\.qc-auth-social__full\s*\{[^}]*display:\s*inline/s);
    expect(css).toMatch(/\.qc-auth-social__short\s*\{[^}]*display:\s*none/s);
  });
});
