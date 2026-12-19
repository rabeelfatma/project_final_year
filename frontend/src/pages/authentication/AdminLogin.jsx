import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Shield } from "lucide-react";
import InputField from "../../components/ui/InputField";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import AuthSplitLayout from "../../components/auth/AuthSplitLayout";
import RecaptchaCheckbox, {
  isRecaptchaSiteKeyConfigured,
} from "../../components/auth/RecaptchaCheckbox";
import { emailValidationMessage } from "../../utils/validators";
import { getApiBaseUrl } from "../../utils/apiBase";
import {
  getAuthToken,
  getAuthSessionItem,
  setAuthToken,
  setAuthSessionProfile,
} from "../../utils/authToken";
import "../../styles/borderOnlyHover.css";

const RECAPTCHA_REQUIRED = isRecaptchaSiteKeyConfigured();

/** Admin Remember Me stores email preference only — never the password. */
const REMEMBER_FLAG_KEY = "qc_remember_admin_login";
const REMEMBER_EMAIL_KEY = "qc_remember_admin_email";

function readRememberedEmail() {
  try {
    if (localStorage.getItem(REMEMBER_FLAG_KEY) !== "1") return "";
    return String(localStorage.getItem(REMEMBER_EMAIL_KEY) || "").trim();
  } catch {
    return "";
  }
}

function persistRememberedEmail(email) {
  try {
    localStorage.setItem(REMEMBER_FLAG_KEY, "1");
    localStorage.setItem(REMEMBER_EMAIL_KEY, String(email || "").trim());
  } catch {
    /* ignore */
  }
}

function clearRememberedEmail() {
  try {
    localStorage.removeItem(REMEMBER_FLAG_KEY);
    localStorage.removeItem(REMEMBER_EMAIL_KEY);
  } catch {
    /* ignore */
  }
}

export default function AdminLogin() {
  const navigate = useNavigate();
  const rememberedEmail = useMemo(() => readRememberedEmail(), []);
  const [form, setForm] = useState({
    email: rememberedEmail,
    password: "",
  });
  const [rememberMe, setRememberMe] = useState(Boolean(rememberedEmail));
  const [msg, setMsg] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  useEffect(() => {
    const token = getAuthToken();
    const role = String(getAuthSessionItem("role") || "").toLowerCase();
    if (token && role === "admin") {
      navigate("/dashboard/admin", { replace: true });
    }
  }, [navigate]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setMsg("");

    const emailEmpty = !String(form.email || "").trim();
    const passwordEmpty = !form.password || !String(form.password).trim();
    if (emailEmpty && passwordEmpty) return setMsg("Complete all required fields.");
    const emailMessage = emailValidationMessage(form.email);
    if (emailMessage) return setMsg(emailMessage);
    if (passwordEmpty) return setMsg("Password is required.");
    if (RECAPTCHA_REQUIRED && !String(captchaToken || "").trim()) {
      return setMsg("Please complete the CAPTCHA verification.");
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email.trim(),
          password: form.password,
          role: "admin",
          ...(captchaToken ? { captchaToken } : {}),
        }),
      });

      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }

      if (!res.ok) {
        setCaptchaToken("");
        setCaptchaReset((n) => n + 1);
        if (res.status >= 500) {
          return setMsg("Something went wrong. Please try again.");
        }
        return setMsg(data.message || "Invalid email or password.");
      }

      const authenticatedRole = String(data.role || "").toLowerCase();
      if (authenticatedRole !== "admin") {
        localStorage.clear();
        sessionStorage.clear();
        return setMsg("Admin access denied for this account.");
      }

      try {
        setAuthToken(data.token, { persist: rememberMe });
      } catch {
        localStorage.clear();
        sessionStorage.clear();
        return setMsg("Login succeeded but the session token was invalid. Please try again.");
      }

      const loginPicture =
        data.user?.profilePicture || data.profilePicture || "";
      setAuthSessionProfile(
        {
          role: "admin",
          userName: data.name || data.user?.name || "",
          userRegNo: data.regNo || data.user?.registrationNumber || "",
          userProfilePicture: loginPicture || "",
          userEmail: String(form.email || "").trim(),
        },
        { persist: rememberMe }
      );

      if (rememberMe) {
        persistRememberedEmail(form.email);
      } else {
        clearRememberedEmail();
      }

      navigate("/dashboard/admin", { replace: true });
    } catch {
      setMsg("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      mediaTitle="QuickCheck Hub"
      mediaSubtitle="Administration portal — secure access for system administrators."
    >
      <div className="qc-auth-header">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-qc accent-soft accent-text mb-3">
          <Shield size={22} aria-hidden="true" />
        </span>
        <p className="qc-auth-brand">Administration Portal</p>
        <h1 className="qc-auth-title">Welcome Back</h1>
        <p className="qc-auth-subtitle">
          Sign in with your administrator credentials
        </p>
      </div>

      {msg && <Alert message={msg} />}

      <form onSubmit={handleSubmit} noValidate className="qc-auth-form--login">
        <div>
          <label className="sr-only" htmlFor="admin-email">
            Email Address
          </label>
          <InputField
            id="admin-email"
            name="email"
            type="email"
            placeholder="EMAIL ADDRESS"
            value={form.email}
            onChange={handleChange}
            className="auth-field"
            autoComplete="username"
          />
        </div>

        <div className="relative">
          <label className="sr-only" htmlFor="admin-password">
            Password
          </label>
          <InputField
            id="admin-password"
            name="password"
            type={showPass ? "text" : "password"}
            placeholder="PASSWORD"
            value={form.password}
            onChange={handleChange}
            className="auth-field"
            autoComplete="current-password"
          />
          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            className="absolute right-3 top-2.5 accent-text text-[10px] font-bold uppercase inline-flex items-center gap-1"
            aria-label={showPass ? "Hide password" : "Show password"}
          >
            {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
            {showPass ? "Hide" : "Show"}
          </button>
        </div>

        <div className="qc-auth-actions-row">
          <label className="qc-auth-remember">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            Remember Me
          </label>
          <Link
            to="/forgot-password"
            className="accent-text text-[11px] font-bold hover:underline opacity-90"
          >
            Forgot Password?
          </Link>
        </div>

        <RecaptchaCheckbox
          resetSignal={captchaReset}
          onChange={setCaptchaToken}
        />

        <Button
          text={submitting ? "Signing in…" : "Sign In as Admin"}
          type="submit"
          disabled={submitting}
          className="auth-field"
        />
      </form>
    </AuthSplitLayout>
  );
}
