import React, { useState, useEffect } from "react";
import Navbar from "../../components/common/Navbar";
import Footer from "../../components/common/Footer";
import FeaturesSection from "./Features";
import AboutSection from "./About";
import LearnMoreSection from "./LearnMore";

const HEADING_TEXT = "QuickCheck Hub";

/* =========================================================
   MAIN PAGE — full-bleed campus background behind navbar + hero;
   Features / About / Learn More sit on translucent panels.
========================================================= */

export default function LandingPage() {
  return (
    <div className="qc-landing-page text-[var(--text-primary)] font-sans">
      <GlobalStyles />

      {/* Full-viewport campus — cover, no contain / no side gaps */}
      <div className="qc-landing-bg" aria-hidden="true" />

      <Navbar />

      <section id="home" className="qc-landing-hero" aria-label="Home">
        <HomeSection />
      </section>

      <section id="features" className="qc-landing-panel">
        <FeaturesSection />
      </section>

      <section id="about" className="qc-landing-panel">
        <AboutSection />
      </section>

      <section id="learn-more" className="qc-landing-panel">
        <LearnMoreSection />
      </section>

      <Footer />
    </div>
  );
}

/* ---------- shared keyframes + landing full-bleed styles ---------- */

function GlobalStyles() {
  return (
    <style>{`
      html { scroll-behavior: smooth; }

      @keyframes fadeInUp {
        from { opacity: 0; transform: translateY(20px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .animate-fadeInUp { animation: fadeInUp 0.7s ease-out both; }

      @keyframes blink {
        0%, 100% { opacity: 1; }
        50% { opacity: 0; }
      }
      .animate-blink { animation: blink 0.8s step-start infinite; }

      .qc-landing-page {
        position: relative;
        min-height: 100%;
        background: transparent;
      }

      /* Full-bleed campus — cover entire viewport, behind navbar + hero */
      .qc-landing-bg {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 0;
        width: 100vw;
        height: 100vh;
        height: 100dvh;
        max-width: none;
        margin: 0;
        padding: 0;
        pointer-events: none;
        background-color: #060c18;
        background-image: url("/campus-hero.png");
        background-size: cover;
        background-position: center 32%;
        background-repeat: no-repeat;
      }

      .qc-landing-bg::after {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(
          180deg,
          rgba(6, 12, 24, 0.5) 0%,
          rgba(6, 12, 24, 0.34) 28%,
          rgba(6, 12, 24, 0.3) 48%,
          rgba(6, 12, 24, 0.45) 100%
        );
      }

      .qc-landing-page > :not(.qc-landing-bg) {
        position: relative;
        z-index: 1;
      }

      /* Theme-aware glass navbar */
      .qc-public-nav {
        position: sticky !important;
        top: 0;
        z-index: 50 !important;
        background: color-mix(in srgb, var(--bg) 55%, transparent) !important;
        backdrop-filter: blur(18px) saturate(1.1);
        -webkit-backdrop-filter: blur(18px) saturate(1.1);
        border-bottom: 1px solid color-mix(in srgb, var(--border, #334155) 70%, transparent) !important;
        box-shadow: 0 8px 28px color-mix(in srgb, #000 22%, transparent) !important;
        color: var(--text-primary);
      }

      .qc-public-nav .qc-landing-mobile-menu {
        background: color-mix(in srgb, var(--bg) 88%, transparent) !important;
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border-color: color-mix(in srgb, var(--border, #334155) 70%, transparent) !important;
        color: var(--text-primary);
      }

      /* logo.png is 24bpp RGB with baked black corners — circular clip */
      .qc-nav-logo-clip {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 2.25rem;
        height: 2.25rem;
        border-radius: 50%;
        overflow: hidden;
        flex-shrink: 0;
        background: transparent;
        clip-path: circle(50% at 50% 50%);
        -webkit-clip-path: circle(50% at 50% 50%);
      }

      @media (min-width: 640px) {
        .qc-nav-logo-clip {
          width: 2.5rem;
          height: 2.5rem;
        }
      }

      .qc-nav-logo-clip img {
        width: 110%;
        height: 110%;
        max-width: none;
        object-fit: cover;
        object-position: center;
        display: block;
        border-radius: 50%;
        transform: scale(1.05);
      }

      /* Hero: transparent so campus shows; keep copy in upper sky band (avoid building signage) */
      .qc-landing-hero {
        width: 100%;
        min-height: calc(100svh - 4.25rem);
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: center;
        background: transparent;
      }

      .qc-landing-hero__content {
        width: 100%;
        display: flex;
        justify-content: center;
        padding: clamp(1.5rem, 3.5vh, 2.75rem) 1rem 2rem;
      }

      /*
        Landing panels — theme-aware glass over the SAME fixed campus bg.
      */
      .qc-landing-panel > div {
        background: color-mix(in srgb, var(--bg) 72%, transparent) !important;
        backdrop-filter: blur(16px) saturate(1.05);
        -webkit-backdrop-filter: blur(16px) saturate(1.05);
        min-height: unset !important;
        color: var(--text-primary);
      }

      #features.qc-landing-panel > div {
        background: color-mix(in srgb, var(--bg) 68%, transparent) !important;
        backdrop-filter: blur(18px) saturate(1.08);
        -webkit-backdrop-filter: blur(18px) saturate(1.08);
      }

      .qc-landing-page .qc-public-footer {
        background: color-mix(in srgb, var(--bg) 86%, transparent) !important;
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        border-top: 1px solid color-mix(in srgb, var(--border, #334155) 70%, transparent);
        color: var(--muted);
        position: relative;
        z-index: 1;
      }

      /* Shared glass cards — theme surfaces via CSS variables */
      #features .qc-feature-card,
      #about .qc-feature-card {
        background: color-mix(in srgb, var(--card-bg) 78%, transparent) !important;
        backdrop-filter: blur(12px) saturate(1.05);
        -webkit-backdrop-filter: blur(12px) saturate(1.05);
        border: 1px solid color-mix(in srgb, var(--border, #334155) 75%, transparent);
        border-radius: 0.75rem;
        box-shadow: 0 8px 24px color-mix(in srgb, #000 18%, transparent) !important;
        color: var(--text-primary);
        transition:
          transform 280ms ease,
          border-color 280ms ease,
          background-color 280ms ease,
          box-shadow 280ms ease;
      }

      #features .qc-feature-card:hover,
      #about .qc-feature-card:hover {
        transform: translateY(-5px);
        border-color: color-mix(in srgb, var(--accent, #1683F8) 55%, transparent);
        background: color-mix(in srgb, var(--card-bg-hover, var(--card-bg)) 88%, transparent) !important;
        box-shadow:
          0 14px 32px color-mix(in srgb, #000 28%, transparent),
          0 0 0 1px color-mix(in srgb, var(--accent, #1683F8) 28%, transparent),
          0 0 22px color-mix(in srgb, var(--accent, #1683F8) 16%, transparent) !important;
      }

      /* Feature cards only: solid blue hover border (light + dark) */
      #features .qc-feature-card:hover {
        border-color: var(--accent, #1683F8) !important;
      }

      #features .qc-feature-card.is-active,
      #about .qc-feature-card.is-active {
        background: color-mix(in srgb, var(--card-bg-hover, var(--card-bg)) 92%, transparent) !important;
        border-color: color-mix(in srgb, var(--accent, #1683F8) 50%, transparent);
        box-shadow:
          0 12px 28px color-mix(in srgb, #000 24%, transparent),
          0 0 18px color-mix(in srgb, var(--accent, #1683F8) 14%, transparent) !important;
        transform: translateY(-2px);
      }

      #features .qc-feature-card.is-active:hover,
      #about .qc-feature-card.is-active:hover {
        transform: translateY(-5px);
      }

      #features .qc-feature-card.is-active p,
      #about .qc-feature-card.is-active p {
        color: var(--text-primary) !important;
      }

      #features .qc-feature-card h3,
      #about .qc-feature-card h4 {
        color: var(--text-primary) !important;
      }

      #features .qc-feature-card p,
      #about .qc-feature-card p {
        color: var(--muted);
      }

      /* Faculty/admin cards — display-only; compact, centered text */
      #about .qc-feature-card--static {
        cursor: default;
        transition: border-color 0.25s ease;
      }

      #about .qc-about-admin-card {
        width: 100%;
        max-width: 16.5rem;
        min-height: 6.25rem;
        padding: 1rem 1.15rem !important;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        margin-left: auto;
        margin-right: auto;
      }

      #about .qc-about-faculty-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 1rem;
        max-width: 52rem;
        margin-left: auto;
        margin-right: auto;
        align-items: stretch;
      }

      @media (min-width: 640px) {
        #about .qc-about-faculty-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 1.1rem;
        }
      }

      @media (min-width: 768px) {
        #about .qc-about-faculty-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 1.15rem;
        }
      }

      #about .qc-about-faculty-card {
        width: 100%;
        min-height: 5.75rem;
        height: 100%;
        padding: 0.9rem 1rem !important;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
      }

      #about .qc-about-admin-card h4,
      #about .qc-about-faculty-card h4 {
        margin-bottom: 0.25rem;
        font-size: 1rem;
        line-height: 1.3;
        text-align: center;
      }

      #about .qc-about-admin-card p,
      #about .qc-about-faculty-card p {
        margin: 0;
        text-align: center;
        line-height: 1.35;
      }

      #features .qc-features-heading {
        color: var(--text-primary) !important;
        text-shadow: none;
      }

      #features .qc-features-heading span {
        color: var(--accent);
      }

      /* Features grid — compact, 3-col desktop, single-line titles when possible */
      #features .qc-features-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0.95rem;
        max-width: 68rem;
        margin-left: auto;
        margin-right: auto;
        align-items: stretch;
      }

      @media (min-width: 640px) {
        #features .qc-features-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 1rem;
        }
      }

      @media (min-width: 900px) {
        #features .qc-features-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 1.05rem;
        }
      }

      #features .qc-features-card {
        padding: 0.85rem 0.95rem !important;
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
      }

      #features .qc-features-card h3 {
        margin: 0;
        font-size: 0.98rem;
        font-weight: 600;
        line-height: 1.25;
        letter-spacing: -0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      #features .qc-features-card p {
        margin: 0;
        font-size: 0.8125rem;
        line-height: 1.45;
      }

      @media (max-width: 639px) {
        #features .qc-features-card h3 {
          white-space: normal;
        }
      }

      /* Hero copy stays high-contrast over campus photo overlay */
      .qc-landing-hero__title {
        color: #ffffff;
      }

      .qc-landing-hero__desc {
        color: rgba(248, 250, 252, 0.95);
      }

      :root[data-theme="light"] .qc-landing-bg::after {
        background: linear-gradient(
          180deg,
          rgba(6, 12, 24, 0.42) 0%,
          rgba(6, 12, 24, 0.28) 28%,
          rgba(6, 12, 24, 0.26) 48%,
          rgba(6, 12, 24, 0.4) 100%
        );
      }

      /* Explicit charcoal vs light glass so theme text stays readable */
      :root[data-theme="dark"] .qc-landing-panel > div {
        background: rgba(7, 11, 15, 0.58) !important;
      }

      :root[data-theme="dark"] #features.qc-landing-panel > div {
        background: rgba(7, 11, 15, 0.52) !important;
      }

      :root[data-theme="dark"] #features .qc-feature-card,
      :root[data-theme="dark"] #about .qc-feature-card {
        background: rgba(28, 36, 48, 0.72) !important;
        border-color: rgba(255, 255, 255, 0.12);
      }

      :root[data-theme="dark"] #features .qc-feature-card:hover,
      :root[data-theme="dark"] #about .qc-feature-card:hover,
      :root[data-theme="dark"] #features .qc-feature-card.is-active,
      :root[data-theme="dark"] #about .qc-feature-card.is-active {
        background: rgba(34, 44, 58, 0.82) !important;
      }

      :root[data-theme="light"] .qc-landing-panel > div,
      :root[data-theme="light"] #features.qc-landing-panel > div {
        background: rgba(244, 248, 252, 0.82) !important;
      }

      :root[data-theme="light"] .qc-public-nav {
        background: rgba(255, 255, 255, 0.78) !important;
        border-bottom-color: rgba(16, 24, 40, 0.1) !important;
        box-shadow: 0 8px 28px rgba(16, 24, 40, 0.08) !important;
      }

      :root[data-theme="light"] .qc-public-nav .qc-landing-mobile-menu {
        background: rgba(255, 255, 255, 0.92) !important;
        border-color: rgba(16, 24, 40, 0.1) !important;
      }

      :root[data-theme="light"] #features .qc-feature-card,
      :root[data-theme="light"] #about .qc-feature-card {
        background: rgba(255, 255, 255, 0.9) !important;
        border-color: rgba(16, 24, 40, 0.12);
        box-shadow: 0 8px 24px rgba(16, 24, 40, 0.08) !important;
      }

      :root[data-theme="light"] #features .qc-feature-card:hover,
      :root[data-theme="light"] #about .qc-feature-card:hover,
      :root[data-theme="light"] #features .qc-feature-card.is-active,
      :root[data-theme="light"] #about .qc-feature-card.is-active {
        background: rgba(234, 243, 252, 0.96) !important;
      }

      /* Core Admins + Faculty Members: accent border only (no lift / glow / resize) */
      #about .qc-feature-card--static:hover,
      #about .qc-about-admin-card:hover,
      #about .qc-about-faculty-card:hover {
        transform: none !important;
        border-color: var(--accent, #1683F8) !important;
        box-shadow: 0 8px 24px color-mix(in srgb, #000 18%, transparent) !important;
      }

      :root[data-theme="dark"] #about .qc-feature-card--static:hover,
      :root[data-theme="dark"] #about .qc-about-admin-card:hover,
      :root[data-theme="dark"] #about .qc-about-faculty-card:hover {
        background: rgba(28, 36, 48, 0.72) !important;
        box-shadow: 0 8px 24px color-mix(in srgb, #000 18%, transparent) !important;
      }

      :root[data-theme="light"] #about .qc-feature-card--static:hover,
      :root[data-theme="light"] #about .qc-about-admin-card:hover,
      :root[data-theme="light"] #about .qc-about-faculty-card:hover {
        background: rgba(255, 255, 255, 0.9) !important;
        box-shadow: 0 8px 24px rgba(16, 24, 40, 0.08) !important;
      }

      :root[data-theme="light"] .qc-landing-page .qc-public-footer {
        background: rgba(255, 255, 255, 0.9) !important;
        border-top-color: rgba(16, 24, 40, 0.1);
      }

      #features,
      #about,
      #learn-more {
        scroll-margin-top: 4.25rem;
      }

      @media (max-width: 639px) {
        .qc-landing-bg {
          background-position: center 28%;
        }
        .qc-landing-hero {
          min-height: calc(100svh - 4.25rem);
        }
        .qc-landing-hero__content {
          padding-top: 1.25rem;
          padding-bottom: 2rem;
        }
      }
    `}</style>
  );
}

/* =========================================================
   HOME — single description, upper-middle, no building-signage overlap
========================================================= */

function HomeSection() {
  return (
    <div className="qc-landing-hero__content">
      <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex flex-col items-center text-center gap-3 sm:gap-4">
        <TypewriterHeading text={HEADING_TEXT} />

        <p
          className="qc-landing-hero__desc text-sm md:text-[0.95rem] leading-relaxed animate-fadeInUp max-w-xl"
          style={{ animationDelay: "200ms" }}
        >
          QuickCheck Hub automates assignment evaluation using Gemini AI, AI Detection,
          and Plagiarism Detection. Students submit assignments, while teachers review
          results, provide feedback, and publish grades.
        </p>
      </div>
    </div>
  );
}

function TypewriterHeading({ text }) {
  const [displayed, setDisplayed] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let timeout;

    if (!isDeleting && displayed.length < text.length) {
      timeout = setTimeout(() => {
        setDisplayed(text.slice(0, displayed.length + 1));
      }, 100);
    } else if (!isDeleting && displayed.length === text.length) {
      timeout = setTimeout(() => setIsDeleting(true), 1800);
    } else if (isDeleting && displayed.length > 0) {
      timeout = setTimeout(() => {
        setDisplayed(text.slice(0, displayed.length - 1));
      }, 50);
    } else if (isDeleting && displayed.length === 0) {
      timeout = setTimeout(() => setIsDeleting(false), 400);
    }

    return () => clearTimeout(timeout);
  }, [displayed, isDeleting, text]);

  const splitIndex = Math.min(displayed.length, 10); // "QuickCheck" = 10 chars; " Hub" accented

  return (
    <h1 className="qc-landing-hero__title text-3xl sm:text-4xl md:text-[2.75rem] font-bold tracking-tight leading-[1.15] min-h-[1.15em] flex items-center justify-center drop-shadow-sm text-center whitespace-nowrap">
      <span>
        {displayed.slice(0, splitIndex)}
        <span className="accent-text">{displayed.slice(splitIndex)}</span>
        <span className="inline-block w-[2px] h-8 md:h-10 bg-[var(--accent)] align-middle ml-1 animate-blink" />
      </span>
    </h1>
  );
}
