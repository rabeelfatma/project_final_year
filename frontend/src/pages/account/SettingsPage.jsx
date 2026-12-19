import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Bell,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import {
  getInAppNotificationsEnabled,
  setInAppNotificationsEnabled,
} from "../../utils/notificationPrefs";
import { getApiBaseUrl } from "../../utils/apiBase";
import api from "../../utils/api";
import {
  clearGoogleLinkResult,
  readGoogleLinkResult,
} from "../../utils/googleLinkResult";

const TABS = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "account", label: "Account & Security", icon: KeyRound },
];

/**
 * Shared Settings for Admin, Teacher, and Student.
 * Vertical left nav + content panel on the right (stacks on small screens).
 * Google Login Methods linking is Student/Teacher only.
 */
export default function SettingsPage({ onBack, role = "user" }) {
  const { theme, setTheme, accent, accents, setAccent } = useTheme();
  const [searchParams] = useSearchParams();
  const initialTab =
    searchParams.get("tab") === "account" ? "account" : "appearance";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() =>
    getInAppNotificationsEnabled()
  );

  const canLinkGoogle = role === "student" || role === "teacher";
  const [linkStatus, setLinkStatus] = useState(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [stepUpPassword, setStepUpPassword] = useState("");
  const [showLinkPassword, setShowLinkPassword] = useState(false);
  const [showStepUp, setShowStepUp] = useState(false);
  const [linkMsg, setLinkMsg] = useState("");
  const [linkErr, setLinkErr] = useState("");

  useEffect(() => {
    setNotificationsEnabled(getInAppNotificationsEnabled());
  }, []);

  useEffect(() => {
    if (searchParams.get("tab") === "account") {
      setActiveTab("account");
    }
  }, [searchParams]);

  useEffect(() => {
    const result = readGoogleLinkResult();
    if (!result) return;
    clearGoogleLinkResult();
    setActiveTab("account");
    if (result.ok) {
      setLinkMsg(result.message || "Google account linked successfully.");
      setLinkErr("");
    } else {
      setLinkErr(result.message || "Google account linking failed.");
      setLinkMsg("");
    }
  }, []);

  const loadLinkStatus = useCallback(async () => {
    if (!canLinkGoogle) return;
    setLinkLoading(true);
    try {
      const { data } = await api.get("/auth/oauth/google/link/status");
      setLinkStatus(data || null);
    } catch (err) {
      const message =
        err?.response?.data?.message ||
        "Unable to load login methods. Try again later.";
      setLinkErr(message);
    } finally {
      setLinkLoading(false);
    }
  }, [canLinkGoogle]);

  useEffect(() => {
    if (activeTab === "account" && canLinkGoogle) {
      loadLinkStatus();
    }
  }, [activeTab, canLinkGoogle, loadLinkStatus]);

  const toggleNotifications = () => {
    const next = !notificationsEnabled;
    setInAppNotificationsEnabled(next);
    setNotificationsEnabled(next);
  };

  const startGoogleLink = async (e) => {
    e?.preventDefault?.();
    if (!canLinkGoogle || linkBusy) return;
    setLinkErr("");
    setLinkMsg("");
    if (!String(stepUpPassword || "").trim()) {
      setLinkErr("Enter your account password to link Google.");
      setShowStepUp(true);
      return;
    }
    setLinkBusy(true);
    try {
      const { data } = await api.post("/auth/oauth/google/link/prepare", {
        password: stepUpPassword,
      });
      const startPath = String(data?.startPath || "").trim();
      if (!startPath) {
        setLinkErr("Unable to start Google linking. Please try again.");
        return;
      }
      window.location.assign(`${getApiBaseUrl()}${startPath}`);
    } catch (err) {
      const code = err?.response?.data?.code;
      const message =
        err?.response?.data?.message ||
        "Unable to start Google account linking.";
      setLinkErr(message);
      if (code === "GOOGLE_ALREADY_LINKED") {
        loadLinkStatus();
        setShowStepUp(false);
      }
    } finally {
      setLinkBusy(false);
      setStepUpPassword("");
    }
  };

  const linked = Boolean(linkStatus?.linked || linkStatus?.googleLinked);

  return (
    <div className="qc-settings-shell">
      <div className="qc-page-header qc-settings-header">
        <div>
          <h2 className="qc-page-title">Settings</h2>
          <p className="qc-page-subtitle">
            Appearance, notifications, and security for your {role} account.
          </p>
        </div>
        {typeof onBack === "function" && (
          <button type="button" onClick={onBack} className="qc-btn qc-btn-secondary">
            <ArrowLeft size={16} aria-hidden="true" />
            Back
          </button>
        )}
      </div>

      <div className="qc-settings-layout">
        <nav className="qc-settings-sidenav" aria-label="Settings sections">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`qc-settings-sidenav__item ${activeTab === id ? "is-active" : ""}`}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="qc-settings-content" role="tabpanel">
          {activeTab === "appearance" && (
            <section className="qc-card qc-settings-card">
              <div className="qc-settings-row">
                <div className="qc-settings-row__copy">
                  <p className="qc-settings-row__title">Theme mode</p>
                  <p className="qc-settings-row__hint">Saved on this device.</p>
                </div>
                <div className="qc-theme-pills" role="group" aria-label="Theme mode">
                  <button
                    type="button"
                    className={`qc-theme-pill ${theme === "light" ? "is-selected" : ""}`}
                    onClick={() => setTheme("light")}
                    aria-pressed={theme === "light"}
                  >
                    <Sun size={14} aria-hidden="true" />
                    Light
                  </button>
                  <button
                    type="button"
                    className={`qc-theme-pill ${theme === "dark" ? "is-selected" : ""}`}
                    onClick={() => setTheme("dark")}
                    aria-pressed={theme === "dark"}
                  >
                    <Moon size={14} aria-hidden="true" />
                    Dark
                  </button>
                </div>
              </div>

              <div className="qc-settings-divider" />

              <div className="qc-settings-row qc-settings-row--stack">
                <div className="qc-settings-row__copy">
                  <p className="qc-settings-row__title">Accent colour</p>
                  <p className="qc-settings-row__hint">Used for actions, charts, and highlights.</p>
                </div>
                <div className="qc-swatch-grid" role="group" aria-label="Accent colour">
                  {Object.entries(accents).map(([key, item]) => (
                    <button
                      type="button"
                      key={key}
                      className={`qc-swatch ${accent === key ? "is-selected" : ""}`}
                      onClick={() => setAccent(key)}
                      aria-pressed={accent === key}
                      title={item.name}
                    >
                      <span
                        className="qc-swatch__tone"
                        style={{ background: theme === "dark" ? item.valueDark : item.value }}
                      />
                      <span className="qc-swatch__label">{item.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {activeTab === "notifications" && (
            <section className="qc-card qc-settings-card">
              <button
                type="button"
                role="switch"
                aria-checked={notificationsEnabled}
                aria-label="In-app notification centre"
                onClick={toggleNotifications}
                className="qc-settings-row qc-settings-row--button"
              >
                <div className="qc-settings-row__copy">
                  <p className="qc-settings-row__title">
                    <Bell size={14} aria-hidden="true" />
                    In-app notification centre
                  </p>
                  <p className="qc-settings-row__hint">
                    {notificationsEnabled
                      ? "On — open the bell in the top bar to review alerts."
                      : "Off — history is kept and returns when you enable this again."}
                  </p>
                </div>
                <span className={`toggle ${notificationsEnabled ? "on" : ""}`} aria-hidden="true" />
              </button>
            </section>
          )}

          {activeTab === "account" && (
            <>
              <section className="qc-card qc-settings-card">
                <div className="qc-settings-row qc-settings-row--stack">
                  <div className="qc-settings-row__copy">
                    <p className="qc-settings-row__title">Password</p>
                    <p className="qc-settings-row__hint">
                      Reset via email using the existing recovery flow. Profile data stays in your account when the database is connected.
                    </p>
                  </div>
                  <Link to="/forgot-password" className="qc-btn qc-btn-secondary inline-flex self-start">
                    <KeyRound size={15} aria-hidden="true" />
                    Change or reset password
                  </Link>
                </div>
              </section>

              {canLinkGoogle && (
                <section
                  className="qc-card qc-settings-card qc-settings-login-methods"
                  aria-labelledby="qc-login-methods-title"
                >
                  <div className="qc-settings-row qc-settings-row--stack">
                    <div className="qc-settings-row__copy">
                      <p className="qc-settings-row__title" id="qc-login-methods-title">
                        <ShieldCheck size={14} aria-hidden="true" />
                        Login Methods
                      </p>
                      <p className="qc-settings-row__hint">
                        Use email & password and an optional linked Google identity for the same approved account. Linking never changes your registered QuickCheck email.
                      </p>
                    </div>
                  </div>

                  {linkMsg && (
                    <p className="qc-settings-login-methods__flash is-success" role="status">
                      {linkMsg}
                    </p>
                  )}
                  {linkErr && (
                    <p className="qc-settings-login-methods__flash is-error" role="alert">
                      {linkErr}
                    </p>
                  )}

                  <div className="qc-settings-divider" />

                  <div className="qc-login-method">
                    <div className="qc-login-method__copy">
                      <p className="qc-login-method__name">Email & Password</p>
                      <p className="qc-login-method__meta">
                        {linkStatus?.registeredEmail
                          ? linkStatus.registeredEmail
                          : "Your registered QuickCheck email"}
                      </p>
                    </div>
                    <span className="qc-login-method__badge is-active">Active</span>
                  </div>

                  <div className="qc-settings-divider" />

                  <div className="qc-login-method">
                    <div className="qc-login-method__copy">
                      <p className="qc-login-method__name">Google Account</p>
                      <p className="qc-login-method__meta">
                        {linkLoading
                          ? "Checking link status…"
                          : linked
                            ? linkStatus?.googleEmail
                              ? `Connected as ${linkStatus.googleEmail}`
                              : "Connected"
                            : "Not linked"}
                      </p>
                    </div>
                    <span
                      className={`qc-login-method__badge ${linked ? "is-connected" : "is-idle"}`}
                    >
                      {linked ? "Connected" : "Not linked"}
                    </span>
                  </div>

                  {!linked && !linkLoading && (
                    <div className="qc-login-method__actions">
                      {!showStepUp ? (
                        <button
                          type="button"
                          className="qc-btn qc-btn-primary inline-flex self-start"
                          onClick={() => {
                            setShowStepUp(true);
                            setLinkErr("");
                            setLinkMsg("");
                          }}
                        >
                          <Link2 size={15} aria-hidden="true" />
                          Link Google Account
                        </button>
                      ) : (
                        <form
                          className="qc-login-method__stepup"
                          onSubmit={startGoogleLink}
                        >
                          <p className="qc-settings-row__hint">
                            Confirm your QuickCheck password, then continue with Google. Your registered email will not change.
                          </p>
                          <label className="qc-login-method__label" htmlFor="google-link-password">
                            Account password
                          </label>
                          <div className="relative">
                            <input
                              id="google-link-password"
                              type={showLinkPassword ? "text" : "password"}
                              className="qc-field"
                              style={{ paddingRight: "4.25rem", marginBottom: 0 }}
                              autoComplete="current-password"
                              value={stepUpPassword}
                              onChange={(e) => setStepUpPassword(e.target.value)}
                              disabled={linkBusy}
                              placeholder="Enter your password"
                            />
                            <button
                              type="button"
                              onClick={() => setShowLinkPassword((value) => !value)}
                              className="absolute right-3 top-2.5 accent-text text-[10px] font-bold uppercase inline-flex items-center gap-1"
                              aria-label={
                                showLinkPassword ? "Hide password" : "Show password"
                              }
                              disabled={linkBusy}
                            >
                              {showLinkPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                              {showLinkPassword ? "Hide" : "Show"}
                            </button>
                          </div>
                          <div className="qc-login-method__stepup-actions">
                            <button
                              type="submit"
                              className="qc-btn qc-btn-primary"
                              disabled={linkBusy}
                            >
                              {linkBusy ? "Starting…" : "Confirm & continue with Google"}
                            </button>
                            <button
                              type="button"
                              className="qc-btn qc-btn-secondary"
                              disabled={linkBusy}
                              onClick={() => {
                                setShowStepUp(false);
                                setStepUpPassword("");
                                setShowLinkPassword(false);
                                setLinkErr("");
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
