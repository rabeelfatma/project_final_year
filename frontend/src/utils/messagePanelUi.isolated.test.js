import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { profileInitials, profilePictureUrl } from "./profilePictureUrl.js";

const root = path.resolve(import.meta.dirname, "..");
const messagePanel = fs.readFileSync(
  path.join(root, "components/common/MessagePanel.jsx"),
  "utf8"
);
const profileAvatar = fs.readFileSync(
  path.join(root, "components/common/ProfileAvatar.jsx"),
  "utf8"
);
const adminDash = fs.readFileSync(
  path.join(root, "pages/dashboards/AdminDashboard.jsx"),
  "utf8"
);
const indexCss = fs.readFileSync(path.join(root, "index.css"), "utf8");

describe("Message panel profile pictures + stability", () => {
  it("renders ProfileAvatar in list, header, and bubbles", () => {
    assert.match(messagePanel, /import ProfileAvatar/);
    assert.match(messagePanel, /<ProfileAvatar/);
    assert.match(messagePanel, /user\.profilePicture/);
    assert.match(messagePanel, /selectedUser\.profilePicture/);
    assert.match(messagePanel, /message\.sender\?\.profilePicture/);
    assert.match(messagePanel, /ownProfilePicture/);
  });

  it("polls conversations silently without re-showing loading copy", () => {
    assert.match(messagePanel, /loadUsers\(\{ silent: true \}\)/);
    assert.match(messagePanel, /usersStatus === "loading" && users\.length === 0/);
    assert.match(messagePanel, /Loading conversations/);
  });

  it("ProfileAvatar falls back without inventing URLs", () => {
    assert.match(profileAvatar, /onError/);
    assert.match(profileAvatar, /profileInitials/);
    assert.equal(profilePictureUrl(""), "");
    assert.equal(profileInitials("Ada Lovelace"), "AL");
    assert.match(profilePictureUrl("uploads/profilePictures/a.png"), /uploads\/profilePictures\/a\.png/);
  });
});

describe("Login stores nested profilePicture for own Messages avatar", () => {
  it("reads profilePicture from data.user on student/teacher and admin login", () => {
    const loginSrc = fs.readFileSync(
      path.join(root, "pages/authentication/Login.jsx"),
      "utf8"
    );
    const adminLoginSrc = fs.readFileSync(
      path.join(root, "pages/authentication/AdminLogin.jsx"),
      "utf8"
    );
    assert.match(loginSrc, /data\.user\?\.profilePicture/);
    assert.match(adminLoginSrc, /data\.user\?\.profilePicture/);
    assert.match(loginSrc, /userProfilePicture/);
    assert.match(adminLoginSrc, /userProfilePicture/);
  });
});

describe("Admin registration modals + hover", () => {
  it("uses sticky header close controls for Review/View Details", () => {
    assert.match(adminDash, /qc-modal__sticky-header/);
    assert.match(adminDash, /qc-modal__scroll-body/);
    assert.match(adminDash, /qc-modal--admin-detail/);
    assert.match(adminDash, /openAdminDetailModal/);
    assert.match(adminDash, /ProfileAvatar/);
    assert.match(adminDash, /qc-admin-dashboard/);
    assert.match(adminDash, /qc-modal__profile-avatar/);
    assert.match(adminDash, /hidePictureField/);
  });

  it("scopes admin border-only hover CSS and purple pending summary", () => {
    assert.match(indexCss, /\.qc-admin-dashboard \.qc-stat-card:hover/);
    assert.match(indexCss, /\.qc-table--directory tbody tr:hover:not\(\.qc-table-empty\)/);
    assert.match(indexCss, /\.qc-modal-backdrop--admin/);
    assert.match(indexCss, /\.qc-modal__sticky-header/);
    assert.match(indexCss, /qc-admin-reg-summary-card--pending/);
    assert.match(indexCss, /#8b5cf6|#a78bfa/);
    assert.match(adminDash, /qc-admin-reg-summary-card--pending/);
    assert.match(adminDash, /qc-admin-reg-summary-card--awaiting/);
    assert.match(adminDash, /qc-admin-reg-summary-card--ready/);
    assert.match(indexCss, /\.qc-admin-dashboard \.qc-table-wrap:hover/);
    assert.match(indexCss, /\.qc-chat-bubble:hover\s*\{[^}]*border-color:\s*var\(--accent\)/s);
    assert.match(indexCss, /\.qc-ai-chat-item:hover\s*\{[^}]*border-color:\s*var\(--accent\)/s);
    assert.doesNotMatch(adminDash, /Double-click a row to enter selection mode/);
  });
});
