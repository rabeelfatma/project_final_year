import React from "react";

const AUTH_HERO_SRC = "/images/auth-visual.webp";
/** Intrinsic pixels of public/images/auth-visual.webp (1:1 square) */
const AUTH_HERO_WIDTH = 2048;
const AUTH_HERO_HEIGHT = 2048;

/**
 * Shared split-screen shell for all auth pages.
 * Left: cover visual (57%). Right: centred form card (43%).
 * variant="signup" keeps the registration image pinned and widens the form card.
 */
export default function AuthSplitLayout({
  children,
  mediaTitle = "QuickCheck Hub",
  mediaSubtitle = "",
  variant = "default",
}) {
  const isSignup = variant === "signup";
  return (
    <div
      className={[
        "qc-auth-shell",
        "qc-auth-shell--split",
        isSignup ? "qc-auth-shell--split-signup" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="auth-layout">
        <aside className="auth-visual" aria-label="QuickCheck Hub registration visual">
          <img
            src={AUTH_HERO_SRC}
            alt="QuickCheck Hub"
            className="auth-visual__image"
            width={AUTH_HERO_WIDTH}
            height={AUTH_HERO_HEIGHT}
            loading="eager"
            decoding="async"
          />
          <div className="auth-visual__overlay" aria-hidden="true" />
          <div className="auth-visual__copy">
            <p className="auth-visual__brand">{mediaTitle}</p>
            {mediaSubtitle ? (
              <p className="auth-visual__text">{mediaSubtitle}</p>
            ) : null}
          </div>
        </aside>

        <main className="qc-auth-split__panel">
          <div
            className={[
              "qc-auth-card",
              "qc-auth-card--split",
              isSignup ? "qc-auth-card--signup-wide" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
