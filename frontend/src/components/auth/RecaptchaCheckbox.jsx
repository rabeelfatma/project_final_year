import React, { useEffect, useId, useRef, useState } from "react";

const SITE_KEY = String(import.meta.env.VITE_RECAPTCHA_SITE_KEY || "").trim();
const SCRIPT_ID = "qc-recaptcha-v2-script";
const SCRIPT_SRC = "https://www.google.com/recaptcha/api.js?render=explicit";

let scriptPromise = null;

function waitForGrecaptcha(timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (window.grecaptcha?.ready && window.grecaptcha?.render) {
        window.grecaptcha.ready(() => resolve(window.grecaptcha));
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error("reCAPTCHA API timed out"));
        return;
      }
      window.setTimeout(tick, 40);
    };
    tick();
  });
}

function loadRecaptchaScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("window unavailable"));
  }
  if (window.grecaptcha?.render) {
    return waitForGrecaptcha();
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      waitForGrecaptcha().then(resolve).catch(reject);
      return;
    }
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      waitForGrecaptcha().then(resolve).catch(reject);
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Failed to load reCAPTCHA script"));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function isRecaptchaSiteKeyConfigured() {
  return Boolean(SITE_KEY);
}

const DOMAIN_HINT =
  "CAPTCHA could not load. Confirm VITE_RECAPTCHA_SITE_KEY is valid and that this host (localhost / 127.0.0.1) is allowed in the Google reCAPTCHA admin console.";

/**
 * Google reCAPTCHA v2 checkbox. Renders only when VITE_RECAPTCHA_SITE_KEY is set.
 */
export default function RecaptchaCheckbox({ onChange, onError, resetSignal = 0 }) {
  const hostId = useId().replace(/:/g, "");
  const hostRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const onErrorRef = useRef(onError);
  const [status, setStatus] = useState(SITE_KEY ? "loading" : "unconfigured");
  const [errorDetail, setErrorDetail] = useState("");

  useEffect(() => {
    onChangeRef.current = onChange;
    onErrorRef.current = onError;
  }, [onChange, onError]);

  useEffect(() => {
    if (!SITE_KEY) {
      onChangeRef.current?.("");
      return undefined;
    }

    let cancelled = false;

    loadRecaptchaScript()
      .then((grecaptcha) => {
        if (cancelled || !grecaptcha) return;
        const host = hostRef.current;
        if (!host) return;
        if (widgetIdRef.current != null) return;

        try {
          widgetIdRef.current = grecaptcha.render(host, {
            sitekey: SITE_KEY,
            theme: "dark",
            callback: (token) => {
              setStatus("ready");
              setErrorDetail("");
              onChangeRef.current?.(String(token || ""));
            },
            "expired-callback": () => {
              setStatus("expired");
              onChangeRef.current?.("");
            },
            "error-callback": () => {
              setStatus("error");
              setErrorDetail(DOMAIN_HINT);
              onChangeRef.current?.("");
              onErrorRef.current?.(DOMAIN_HINT);
            },
          });
          setStatus("ready");
          setErrorDetail("");
        } catch (err) {
          setStatus("error");
          const message = `${DOMAIN_HINT}${
            err?.message ? ` (${err.message})` : ""
          }`;
          setErrorDetail(message);
          onChangeRef.current?.("");
          onErrorRef.current?.(message);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStatus("error");
        setErrorDetail(DOMAIN_HINT);
        onChangeRef.current?.("");
        onErrorRef.current?.(DOMAIN_HINT);
      });

    return () => {
      cancelled = true;
    };
  }, [hostId]);

  useEffect(() => {
    if (!SITE_KEY || widgetIdRef.current == null || !window.grecaptcha) return;
    if (!resetSignal) return;
    try {
      window.grecaptcha.reset(widgetIdRef.current);
      onChangeRef.current?.("");
      setStatus("ready");
      setErrorDetail("");
    } catch {
      /* ignore */
    }
  }, [resetSignal]);

  if (!SITE_KEY) return null;

  return (
    <div className="qc-auth-recaptcha">
      {status === "loading" && (
        <p className="qc-auth-recaptcha__hint">Loading CAPTCHA…</p>
      )}
      {status === "error" && (
        <p className="qc-auth-recaptcha__hint qc-auth-recaptcha__hint--error">
          {errorDetail || DOMAIN_HINT}
        </p>
      )}
      {status === "expired" && (
        <p className="qc-auth-recaptcha__hint qc-auth-recaptcha__hint--error">
          CAPTCHA expired. Please verify again.
        </p>
      )}
      <div
        ref={hostRef}
        id={`qc-recaptcha-${hostId}`}
        className="qc-auth-recaptcha__widget"
      />
    </div>
  );
}
