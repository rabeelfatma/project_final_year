import { useState } from "react";
import { useNavigate } from "react-router-dom";
import InputField from "../../components/ui/InputField";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import AuthSplitLayout from "../../components/auth/AuthSplitLayout";
import { emailValidationMessage } from "../../utils/validators";
import { getApiBaseUrl } from "../../utils/apiBase";
import "../../styles/borderOnlyHover.css";

export default function ForgotPassword() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMsg("");

    const emailMessage = emailValidationMessage(email);
    if (emailMessage) return setMsg(emailMessage);

    setBusy(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/auth/password-reset/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 429) {
        return setMsg(data.message || "Too many requests. Please try again later.");
      }

      if (res.status === 503) {
        return setMsg(
          data.message ||
            "Password recovery is temporarily unavailable. Please try again later."
        );
      }

      if (!res.ok && res.status !== 200) {
        if (res.status >= 500) {
          return setMsg("Something went wrong. Please try again.");
        }
        return setMsg(data.message || "Enter a valid email.");
      }

      // Generic confirmation regardless of whether the account exists.
      setSent(true);
      setMsg(
        data.message || "If the account exists, a reset link has been sent."
      );
    } catch (_) {
      setMsg("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthSplitLayout
      mediaTitle="QuickCheck Hub"
      mediaSubtitle="Reset your password securely. We will email you a link."
    >
      <form className="qc-auth-form--login qc-auth-forgot" onSubmit={handleSubmit}>
        <div className="qc-auth-header">
          <p className="qc-auth-brand">QuickCheck Hub</p>
          <h1 className="qc-auth-title qc-auth-forgot__title">Forgot Password</h1>
          <p className="qc-auth-subtitle qc-auth-forgot__desc">
            Enter your email. If the account exists, a reset link will be sent.
          </p>
        </div>

        {msg && <Alert message={msg} />}

        {!sent && (
          <>
            <div className="qc-auth-forgot__field">
              <label className="qc-auth-forgot__label" htmlFor="forgot-email">
                Email address
              </label>
              <InputField
                id="forgot-email"
                name="email"
                type="email"
                placeholder="Enter Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                className="auth-field"
                autoComplete="email"
              />
            </div>

            <Button
              text={busy ? "Sending…" : "Send Reset Link"}
              type="submit"
              disabled={busy}
              className="auth-field qc-auth-forgot__submit"
            />
          </>
        )}

        <button
          type="button"
          onClick={() => navigate("/login")}
          className="qc-auth-forgot__back"
        >
          ← Back to login
        </button>
      </form>
    </AuthSplitLayout>
  );
}
