import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link, useLocation, useSearchParams } from "react-router-dom";
import { BookOpen, GraduationCap, Eye, EyeOff, ArrowLeft } from "lucide-react";
import InputField from "../../components/ui/InputField";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import AuthSplitLayout from "../../components/auth/AuthSplitLayout";
import AuthSocialButtons from "../../components/auth/AuthSocialButtons";
import RecaptchaCheckbox, {
  isRecaptchaSiteKeyConfigured,
} from "../../components/auth/RecaptchaCheckbox";
import { emailValidationMessage } from "../../utils/validators";
import { getApiBaseUrl } from "../../utils/apiBase";
import { setAuthToken, setAuthSessionProfile } from "../../utils/authToken";
import api from "../../utils/api";
import { flushDeferredProfilePicture } from "../../utils/deferredProfilePicture";
import {
  readGoogleRegistrationPrefill,
  readGoogleRegistrationTicket,
} from "../../utils/googleRegistrationTicket";
import "../../styles/borderOnlyHover.css";

const RECAPTCHA_REQUIRED = isRecaptchaSiteKeyConfigured();

const ROLES = [
  {
    id: "teacher",
    title: "Teacher",
    description: "Manage assignments and grading",
    Icon: BookOpen,
  },
  {
    id: "student",
    title: "Student",
    description: "Submit and track assignments",
    Icon: GraduationCap,
  },
];

/** Remember Me stores email preference only — never the password. */
const REMEMBER_FLAG_KEY = "qc_remember_login";
const REMEMBER_EMAIL_KEY = "qc_remember_email";

function normalizeRole(value) {
  const role = String(value || "").trim().toLowerCase();
  if (role === "admin") return "admin";
  return ROLES.some((item) => item.id === role) ? role : "";
}

function roleLabel(role) {
  const found = ROLES.find((item) => item.id === role);
  return found ? found.title : "User";
}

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
    /* ignore quota / private mode */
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

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const initialRole = useMemo(() => {
    return (
      normalizeRole(location.state?.role) ||
      normalizeRole(searchParams.get("role")) ||
      ""
    );
  }, [location.state, searchParams]);

  // Legacy Admin login hints move to dedicated /admin portal.
  useEffect(() => {
    if (initialRole === "admin") {
      navigate("/admin", { replace: true });
    }
  }, [initialRole, navigate]);

  const rememberedEmail = useMemo(() => readRememberedEmail(), []);

  const [selectedRole, setSelectedRole] = useState(
    initialRole === "admin" ? "" : initialRole
  );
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

  const showForm = Boolean(selectedRole);
  const googleRegisterPending =
    searchParams.get("google") === "register" &&
    Boolean(readGoogleRegistrationTicket());

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const selectRole = (roleId) => {
    // After Google signup without a portal role, role pick continues to registration.
    if (googleRegisterPending && (roleId === "student" || roleId === "teacher")) {
      const prefill =
        location.state?.googlePrefill || readGoogleRegistrationPrefill();
      navigate(`/signup?role=${encodeURIComponent(roleId)}`, {
        replace: true,
        state: {
          role: roleId,
          googlePrefill: {
            name: prefill?.name || "",
            email: prefill?.email || "",
          },
        },
      });
      return;
    }
    setSelectedRole(roleId);
    setMsg("");
    setForm({ email: rememberMe ? form.email || rememberedEmail : "", password: "" });
    setShowPass(false);
    setCaptchaToken("");
    setCaptchaReset((n) => n + 1);
  };

  const backToRoles = () => {
    setSelectedRole("");
    setMsg("");
    setForm({
      email: rememberMe ? form.email || rememberedEmail : "",
      password: "",
    });
    setShowPass(false);
    setCaptchaToken("");
    setCaptchaReset((n) => n + 1);
    if (searchParams.get("role")) {
      navigate("/login", { replace: true });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setMsg("");

    if (!selectedRole || selectedRole === "admin") {
      return setMsg("Select Teacher or Student to continue.");
    }
    const emailEmpty = !String(form.email || "").trim();
    const passwordEmpty = !form.password || !String(form.password).trim();
    if (emailEmpty && passwordEmpty) {
      return setMsg("Complete all required fields.");
    }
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
          email: form.email,
          password: form.password,
          role: selectedRole,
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
      if (authenticatedRole !== "teacher" && authenticatedRole !== "student") {
        localStorage.clear();
        sessionStorage.clear();
        return setMsg("Use the Administration Portal for administrator access.");
      }

      try {
        // Remember Me: localStorage persists across restarts; unchecked uses sessionStorage.
        // Password is never written to any web storage.
        setAuthToken(data.token, { persist: rememberMe });
      } catch {
        localStorage.clear();
        sessionStorage.clear();
        return setMsg("Login succeeded but the session token was invalid. Please try again.");
      }

      // Login payload nests the public user under `user` (profilePicture is not top-level).
      const loginPicture =
        data.user?.profilePicture || data.profilePicture || "";
      setAuthSessionProfile(
        {
          role: authenticatedRole,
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

      // Upload any image selected during signup (deferred until approved login).
      await flushDeferredProfilePicture({
        email: form.email,
        name: data.name || form.email,
        api,
      });

      setMsg("Login successful.");
      navigate(`/dashboard/${authenticatedRole}`);
    } catch {
      setMsg("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      mediaTitle="QuickCheck Hub"
      mediaSubtitle={
        showForm
          ? `${roleLabel(selectedRole)} access — secure email and password sign-in.`
          : "Choose your role to continue to a secure Teacher or Student sign-in."
      }
    >
      <div className="qc-auth-header">
        <p className="qc-auth-brand">QuickCheck Hub</p>
        <h1 className="qc-auth-title">
          {showForm ? "Welcome Back" : "Welcome"}
        </h1>
        <p className="qc-auth-subtitle">
          {showForm
            ? `Sign in to your ${roleLabel(selectedRole)} account`
            : googleRegisterPending
              ? "Choose Student or Teacher to finish Google registration"
              : "Select your role to continue to the portal"}
        </p>
      </div>

      {msg && <Alert message={msg} />}

      {!showForm && (
        <>
          <div className="qc-auth-role-list" role="listbox" aria-label="Select login role">
            {ROLES.map(({ id, title, description, Icon }) => (
              <button
                key={id}
                type="button"
                role="option"
                aria-selected={selectedRole === id}
                onClick={() => selectRole(id)}
                className={`qc-selectable-card qc-auth-role-card${selectedRole === id ? " is-selected" : ""}`}
              >
                <div className="flex items-start gap-3.5">
                  <span className="qc-selectable-card__icon mt-0.5" aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <span>
                    <span className="qc-selectable-card__title">{title}</span>
                    <span className="qc-selectable-card__desc">{description}</span>
                  </span>
                </div>
              </button>
            ))}
          </div>
          <p className="qc-auth-footer-note">
            {googleRegisterPending
              ? "Your Google identity is verified. Select a role to open the university registration form."
              : "Don't have an account? Select Teacher or Student above, then use Sign Up on the next screen."}
          </p>
        </>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} noValidate className="qc-auth-form--login">
          <div>
            <label className="sr-only" htmlFor="login-email">
              Email Address
            </label>
            <InputField
              id="login-email"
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
            <label className="sr-only" htmlFor="login-password">
              Password
            </label>
            <InputField
              id="login-password"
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
              onClick={() => setShowPass((value) => !value)}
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
              className="accent-text hover:underline text-[11px] font-bold opacity-90"
            >
              Forgot Password?
            </Link>
          </div>

          <RecaptchaCheckbox
            resetSignal={captchaReset}
            onChange={setCaptchaToken}
          />

          <Button
            text={
              submitting
                ? "Signing in…"
                : `Sign in as ${roleLabel(selectedRole)}`
            }
            type="submit"
            disabled={submitting}
            className="auth-field"
          />

          <AuthSocialButtons
            role={selectedRole}
            onError={setMsg}
            disabled={submitting}
          />

          <p className="qc-auth-signup-line">
            Don&apos;t have an account?{" "}
            <Link
              to={`/signup?role=${encodeURIComponent(selectedRole)}`}
              state={{ role: selectedRole }}
              className="accent-text hover:underline"
            >
              Sign Up as {roleLabel(selectedRole)}
            </Link>
          </p>

          <button
            type="button"
            onClick={backToRoles}
            className="qc-auth-change-role"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Change Role
          </button>
        </form>
      )}
    </AuthSplitLayout>
  );
}
