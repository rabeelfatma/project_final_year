/**
 * Isolated UI contracts for Google account linking + login button layout.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

describe("Google account linking Settings UI", () => {
  it("Account & Security includes Login Methods without Admin Google signup", () => {
    const src = fs.readFileSync(
      path.join(root, "frontend", "src", "pages", "account", "SettingsPage.jsx"),
      "utf8"
    );
    expect(src).toMatch(/Login Methods/);
    expect(src).toMatch(/Link Google Account/);
    expect(src).toMatch(/Not linked|Connected/);
    expect(src).toMatch(/canLinkGoogle/);
    expect(src).toMatch(/role === "student" \|\| role === "teacher"/);
    expect(src).toMatch(/Change or reset password/);
    expect(src).not.toMatch(/role === "admin".*Link Google/s);
    expect(src).toMatch(/showLinkPassword/);
    expect(src).toMatch(/aria-label=\{\s*showLinkPassword \? "Hide password" : "Show password"\s*\}/);
    expect(src).toMatch(/google-link-password/);
    expect(src).toMatch(/EyeOff/);
  });

  it("OAuth complete handles linked outcome and returns to settings", () => {
    const src = fs.readFileSync(
      path.join(
        root,
        "frontend",
        "src",
        "pages",
        "authentication",
        "OAuthGoogleComplete.jsx"
      ),
      "utf8"
    );
    expect(src).toMatch(/outcome === "linked"/);
    expect(src).toMatch(/view=settings/);
    expect(src).toMatch(/storeGoogleLinkResult/);
  });

  it("active AppRoutes (main.jsx) mounts /oauth/google/complete — not only App.jsx", () => {
    const main = fs.readFileSync(
      path.join(root, "frontend", "src", "main.jsx"),
      "utf8"
    );
    const routes = fs.readFileSync(
      path.join(root, "frontend", "src", "routes", "AppRoutes.jsx"),
      "utf8"
    );
    expect(main).toMatch(/AppRoutes/);
    expect(main).not.toMatch(/from ["']\.\/App["']/);
    expect(routes).toMatch(/OAuthGoogleComplete/);
    expect(routes).toMatch(/path="\/oauth\/google\/complete"/);
    // Catch-all must not steal the OAuth return path.
    const completeIdx = routes.indexOf('/oauth/google/complete');
    const starIdx = routes.indexOf('path="*"');
    expect(completeIdx).toBeGreaterThan(-1);
    expect(starIdx).toBeGreaterThan(completeIdx);
  });

  it("register handoff navigates to signup or google=register role pick — never landing", () => {
    const src = fs.readFileSync(
      path.join(
        root,
        "frontend",
        "src",
        "pages",
        "authentication",
        "OAuthGoogleComplete.jsx"
      ),
      "utf8"
    );
    expect(src).toMatch(/outcome === "register"/);
    expect(src).toMatch(/\/signup\?role=/);
    expect(src).toMatch(/google=register/);
    expect(src).not.toMatch(/navigate\(\s*[`'"]\/[`'"]/);
  });

  it("Login continues Google registration after Student/Teacher selection", () => {
    const src = fs.readFileSync(
      path.join(root, "frontend", "src", "pages", "authentication", "Login.jsx"),
      "utf8"
    );
    expect(src).toMatch(/googleRegisterPending/);
    expect(src).toMatch(/get\("google"\) === "register"/);
    expect(src).toMatch(/readGoogleRegistrationTicket/);
  });
});
