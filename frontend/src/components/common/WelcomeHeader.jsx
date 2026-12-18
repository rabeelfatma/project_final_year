import React from "react";
import "./WelcomeHeader.css";

function toTitleCase(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  return raw
    .split(/\s+/)
    .map((part) => {
      if (!part) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(" ");
}

function formatWelcomeDate(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  } catch (_) {
    return date.toDateString();
  }
}

/**
 * Shared Overview welcome line for Teacher / Student / Admin.
 * Props: { name, subtitle }
 */
export default function WelcomeHeader({ name, subtitle }) {
  const displayName = toTitleCase(name);
  const dateLabel = formatWelcomeDate();
  const sub = String(subtitle || "").trim();

  return (
    <header className="qc-welcome-header">
      <h1 className="qc-welcome-header__title">
        {displayName ? (
          <>
            Welcome back,{" "}
            <span className="qc-welcome-header__name">{displayName}</span>
          </>
        ) : (
          "Welcome back"
        )}
      </h1>
      <p className="qc-welcome-header__meta">
        <span className="qc-welcome-header__date">{dateLabel}</span>
        {sub ? (
          <>
            <span className="qc-welcome-header__dot" aria-hidden="true">
              ·
            </span>
            <span className="qc-welcome-header__subtitle">{sub}</span>
          </>
        ) : null}
      </p>
    </header>
  );
}
