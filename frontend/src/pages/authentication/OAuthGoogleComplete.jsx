import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Alert from "../../components/ui/Alert";
import Button from "../../components/ui/Button";
import AuthSplitLayout from "../../components/auth/AuthSplitLayout";
import { getApiBaseUrl } from "../../utils/apiBase";
import { setAuthToken, setAuthSessionProfile } from "../../utils/authToken";
import { storeGoogleRegistrationSession } from "../../utils/googleRegistrationTicket";
import { storeGoogleLinkResult } from "../../utils/googleLinkResult";
import { flushDeferredProfilePicture } from "../../utils/deferredProfilePicture";
import { getAuthToken } from "../../utils/authToken";
import api from "../../utils/api";
import "../../styles/borderOnlyHover.css";

/**
 * Receives Google OAuth handoff from the backend callback redirect.
 * Never trusts browser-supplied identity — only the signed handoff.
 */
export default function OAuthGoogleComplete() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      const error = String(searchParams.get("error") || "").trim();
      const errorMessage = String(searchParams.get("message") || "").trim();
      const handoff = String(searchParams.get("handoff") || "").trim();

      if (error && !handoff) {
        if (!cancelled) {
          const linkRelated =
            /LINK|GOOGLE_ALREADY|GOOGLE_REPLACE|GOOGLE_SUB|STEP_UP/i.test(error);
          if (linkRelated) {
            storeGoogleLinkResult({
              ok: false,
              message: errorMessage || "Google account linking failed.",
              code: error,
            });
          }
          setBusy(false);
          setMsg(errorMessage || "Google sign-in failed. Please try again.");
        }
        return;
      }

      if (!handoff) {
        if (!cancelled) {
          setBusy(false);
          setMsg("Missing Google sign-in response. Please try again from Login.");
        }
        return;
      }

      try {
        const res = await fetch(`${getApiBaseUrl()}/auth/oauth/google/handoff`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ handoff }),
        });

        let data = {};
        try {
          data = await res.json();
        } catch {
          data = {};
        }

        if (cancelled) return;

        if (!res.ok) {
          const deniedLink =
            data.code === "GOOGLE_REPLACE_DENIED" ||
            data.code === "GOOGLE_SUB_IN_USE" ||
            data.code === "GOOGLE_ALREADY_LINKED" ||
            data.code === "GOOGLE_LINK_ROLE_DENIED" ||
            /link/i.test(String(data.message || ""));
          if (deniedLink) {
            storeGoogleLinkResult({
              ok: false,
              message: data.message || "Google account linking failed.",
              code: data.code || "",
            });
          }
          setBusy(false);
          setMsg(data.message || "Google sign-in was denied.");
          return;
        }

        if (data.outcome === "login" && data.token) {
          const authenticatedRole = String(data.role || "").toLowerCase();
          if (authenticatedRole !== "teacher" && authenticatedRole !== "student") {
            setBusy(false);
            setMsg("Use the Administration Portal for administrator access.");
            return;
          }

          try {
            setAuthToken(data.token, { persist: false });
          } catch {
            setBusy(false);
            setMsg("Login succeeded but the session token was invalid. Please try again.");
            return;
          }

          const loginPicture =
            data.user?.profilePicture || data.profilePicture || "";
          setAuthSessionProfile(
            {
              role: authenticatedRole,
              userName: data.name || data.user?.name || "",
              userRegNo: data.regNo || data.user?.registrationNumber || "",
              userProfilePicture: loginPicture || "",
              userEmail: String(data.email || data.user?.email || "").trim(),
            },
            { persist: false }
          );

          try {
            await flushDeferredProfilePicture({
              email: String(data.email || data.user?.email || "").trim(),
              name: data.name || data.user?.name || "",
              api,
            });
          } catch {
            /* non-fatal */
          }

          navigate(`/dashboard/${authenticatedRole}`, { replace: true });
          return;
        }

        if (data.outcome === "register" && data.ticket) {
          storeGoogleRegistrationSession({
            ticket: data.ticket,
            email: data.email,
            name: data.name,
          });
          const role =
            data.preferredRole === "teacher" || data.preferredRole === "student"
              ? data.preferredRole
              : "";
          const prefill = {
            name: data.name || "",
            email: data.email || "",
          };
          if (role) {
            navigate(`/signup?role=${encodeURIComponent(role)}`, {
              replace: true,
              state: { role, googlePrefill: prefill },
            });
          } else {
            // Role not chosen yet — Student/Teacher selection, then registration form.
            navigate("/login?google=register", {
              replace: true,
              state: { googlePrefill: prefill },
            });
          }
          return;
        }

        if (data.outcome === "linked") {
          storeGoogleLinkResult({
            ok: true,
            message: data.message || "Google account linked successfully.",
            code: data.code || "GOOGLE_LINKED",
            googleEmail: data.googleEmail || "",
            registeredEmail: data.registeredEmail || "",
          });
          const role =
            data.role === "teacher" || data.role === "student"
              ? data.role
              : "";
          // Session JWT should still be present after the OAuth round-trip.
          // Always return to Settings when role is known so Connected status shows.
          if (role) {
            if (!getAuthToken()) {
              setBusy(false);
              setMsg(
                `${data.message || "Google account linked."} Sign in again to open Settings and confirm Connected status.`
              );
              return;
            }
            navigate(`/dashboard/${role}?view=settings&tab=account`, {
              replace: true,
            });
            return;
          }
          setBusy(false);
          setMsg(
            data.message ||
              "Google account linked. Return to Settings to confirm the status."
          );
          return;
        }

        setBusy(false);
        setMsg(data.message || "Unexpected Google sign-in response.");
      } catch {
        if (!cancelled) {
          setBusy(false);
          setMsg("Something went wrong completing Google sign-in.");
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams]);

  return (
    <AuthSplitLayout
      mediaTitle="QuickCheck Hub"
      mediaSubtitle="Completing Google sign-in"
    >
      <div className="qc-auth-header">
        <p className="qc-auth-brand">QuickCheck Hub</p>
        <h1 className="qc-auth-title">Google Sign-In</h1>
        <p className="qc-auth-subtitle">
          {busy ? "Finishing secure sign-in…" : "Unable to complete sign-in"}
        </p>
      </div>
      {msg && <Alert message={msg} />}
      {!busy && (
        <div className="space-y-3">
          <Button
            text="Back to Login"
            type="button"
            className="auth-field"
            onClick={() => navigate("/login", { replace: true })}
          />
          <p className="qc-auth-signup-line">
            <Link to="/login" className="accent-text hover:underline">
              Return to role selection
            </Link>
          </p>
        </div>
      )}
    </AuthSplitLayout>
  );
}
