const User = require("../models/User");
const generateToken = require("../utils/tokenUtils");
const {
  ALLOWED_ROLES,
  normalizeRole,
  validatePasswordInput,
  validatePasswordConfirmation,
  validateLoginPasswordInput,
  hashPassword,
  passwordsMatch,
  toPublicUser,
  isPublicAdminBootstrapAllowed,
  getLoginDenialReason,
} = require("../utils/authPassword");
const { validateEmailInput } = require("../utils/emailValidation");
const AuthRateLimit = require("../models/AuthRateLimit");
const { assertWithinRateLimit, DEFAULT_WINDOW_MS } = require("../services/authRateLimit");
const {
  toPublicReapplicationInfo,
} = require("../utils/registrationApplication");
const {
  validateRegistrationProfile,
  applyRegistrationProfile,
} = require("../utils/registrationProfileValidation");
const { verifyRecaptchaToken } = require("../utils/recaptchaVerify");

function clientIp(req) {
  const resolved = req.ip || req.socket?.remoteAddress || "unknown";
  return String(resolved).replace(/^::ffff:/i, "");
}

async function assertUniqueRegistrationIdentifiers({
  role,
  profile,
  excludeUserId = null,
}) {
  if (role === "student" && profile.registrationNumber) {
    // Duplicate check scoped to the same university/campus.
    const query = {
      registrationNumber: profile.registrationNumber,
      campus: profile.campus,
    };
    if (excludeUserId) query._id = { $ne: excludeUserId };
    // Avoid .select() chaining so isolated mocks (plain async findOne) keep working.
    const clash = await User.findOne(query);
    if (clash) {
      return {
        ok: false,
        status: 409,
        message: "This Registration Number is already registered.",
        code: "REGISTRATION_NUMBER_IN_USE",
      };
    }
  }
  if (role === "teacher" && profile.facultyEmployeeId) {
    const query = {
      facultyEmployeeId: profile.facultyEmployeeId,
      campus: profile.campus,
    };
    if (excludeUserId) query._id = { $ne: excludeUserId };
    const clash = await User.findOne(query);
    if (clash) {
      return {
        ok: false,
        status: 409,
        message: "This Faculty/Employee ID is already registered.",
        code: "FACULTY_ID_IN_USE",
      };
    }
  }
  return { ok: true };
}

function duplicateKeyMessage(error) {
  const key = error?.keyPattern ? Object.keys(error.keyPattern)[0] : "";
  if (key === "registrationNumber") {
    return {
      message: "This Registration Number is already registered.",
      code: "REGISTRATION_NUMBER_IN_USE",
    };
  }
  if (key === "facultyEmployeeId") {
    return {
      message: "This Faculty/Employee ID is already registered.",
      code: "FACULTY_ID_IN_USE",
    };
  }
  if (key === "googleSub") {
    return {
      message:
        "This Google account is already linked to a registration. Sign in with Google instead.",
      code: "GOOGLE_ALREADY_LINKED",
    };
  }
  return {
    message: "Unable to create registration request for this email.",
    code: "EMAIL_IN_USE",
  };
}

// ==========================================
// REGISTER USER (Admin, Teacher, or Student)
// ==========================================
exports.registerUser = async (req, res) => {
  try {
    const { name, email, password, role, department, program, subject } = req.body;

    if (!name) {
      return res.status(400).json({
        message: "Name and email are required"
      });
    }

    const emailCheck = validateEmailInput(email);
    if (!emailCheck.ok) {
      return res.status(400).json({ message: emailCheck.message });
    }

    const userRole = normalizeRole(role);

    if (!ALLOWED_ROLES.includes(userRole)) {
      return res.status(400).json({ message: "Invalid role selected" });
    }

    // Student/teacher/admin creation via this endpoint requires an authenticated admin.
    // Public first-admin bootstrap is disabled (see isPublicAdminBootstrapAllowed).
    if (userRole === "student" || userRole === "teacher") {
      if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({
          message: "Only an authenticated admin can create student or teacher accounts"
        });
      }
    }

    if (userRole === "admin") {
      const isAuthedAdmin = req.user && req.user.role === "admin";
      if (!isAuthedAdmin && !isPublicAdminBootstrapAllowed()) {
        return res.status(403).json({
          message:
            "Public administrator registration is disabled. An authenticated administrator must create admin accounts, or use an approved setup process for the first admin."
        });
      }
    }

    const passwordCheck = validatePasswordInput(password);
    if (!passwordCheck.ok) {
      return res.status(400).json({ message: passwordCheck.message });
    }

    const normalizedEmail = emailCheck.email;

    const userExists = await User.findOne({ email: normalizedEmail });
    if (userExists) {
      return res.status(400).json({ message: "Email already registered." });
    }

    const hashedPassword = await hashPassword(passwordCheck.password);

    const newUserPayload = {
      name: name.trim().slice(0, 120),
      email: normalizedEmail,
      password: hashedPassword,
      role: userRole,
      program: program || null,
      subject: subject || null,
      // Admin-created accounts are immediately eligible to log in.
      approvalStatus: "approved",
      isAllowedLogin: true,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      approvedAt: new Date(),
      approvedBy: req.user?._id || null,
    };

    // Department is optional here; never force CS/SE. Phase 2 will collect campus-scoped departments.
    if (typeof department === "string" && department.trim()) {
      newUserPayload.department = department.trim();
    }

    // Do not auto-generate university Roll Numbers (registrationNumber).
    // Preserve any explicitly supplied value from admin tooling only.
    if (
      userRole === "student" &&
      typeof req.body?.registrationNumber === "string" &&
      req.body.registrationNumber.trim()
    ) {
      newUserPayload.registrationNumber = req.body.registrationNumber.trim();
    }

    const user = await User.create(newUserPayload);
    const publicUser = toPublicUser(user);

    return res.status(201).json({
      message:
        userRole === "student"
          ? "Student Registered Successfully ✅"
          : userRole === "teacher"
          ? "Teacher Added Successfully ✅"
          : "User Registered Successfully",
      regNo: user.registrationNumber || "N/A",
      token: generateToken(user._id, user.role, user.tokenVersion || 0),
      role: user.role,
      user: publicUser
    });

  } catch (error) {
    console.error("SERVER ERROR DURING SIGNUP:", error.message);

    if (error.code === 11000) {
      return res.status(400).json({
        message: "Conflict: This email or registration number is already in use. ❌"
      });
    }

    return res.status(500).json({
      message: "Database or server error",
      error: error.message
    });
  }
};

// ==========================================
// LOGIN USER
// ==========================================
exports.loginUser = async (req, res) => {
  try {
    const { email, password, role, captchaToken, recaptchaToken } = req.body;
    const emailEmpty =
      email == null || (typeof email === "string" && email.trim() === "");
    const passwordEmpty =
      password == null ||
      typeof password !== "string" ||
      password.length === 0 ||
      password.trim() === "";
    if (emailEmpty && passwordEmpty) {
      return res.status(400).json({ message: "Complete all required fields." });
    }

    const emailCheck = validateEmailInput(email);
    if (!emailCheck.ok) {
      return res.status(400).json({ message: emailCheck.message });
    }

    const passwordCheck = validateLoginPasswordInput(password);
    if (!passwordCheck.ok) {
      return res.status(400).json({ message: passwordCheck.message });
    }

    const normalizedEmail = emailCheck.email;
    const ip = clientIp(req);

    // When RECAPTCHA_SECRET_KEY is set, require a valid Google reCAPTCHA v2 token.
    const captcha = await verifyRecaptchaToken(
      captchaToken || recaptchaToken || req.body["g-recaptcha-response"],
      ip
    );
    if (!captcha.ok) {
      return res.status(400).json({
        message: captcha.message || "CAPTCHA verification failed.",
        code: "RECAPTCHA_FAILED",
      });
    }
    const noteFailure = async () => {
      const ipLimit = await assertWithinRateLimit(
        AuthRateLimit,
        `login:fail:ip:${ip}`,
        20,
        DEFAULT_WINDOW_MS
      );
      const emailLimit = await assertWithinRateLimit(
        AuthRateLimit,
        `login:fail:email:${normalizedEmail}`,
        10,
        DEFAULT_WINDOW_MS
      );
      return ipLimit.ok && emailLimit.ok;
    };

    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      if (!(await noteFailure())) {
        return res.status(429).json({
          message: "Too many requests. Please try again later.",
        });
      }
      return res.status(400).json({ message: "Invalid email or password." });
    }

    // Authorization role always comes from the stored user record.
    // A client-supplied role is only a portal hint and must match the account.
    if (role) {
      const requestedRole = normalizeRole(role);
      if (requestedRole !== user.role) {
        if (!(await noteFailure())) {
          return res.status(429).json({
            message: "Too many requests. Please try again later.",
          });
        }
        return res.status(400).json({ message: "Invalid email or password." });
      }
    }

    // Login is email + password only. Profile names stay on the user record
    // and are returned after successful authentication (never used as a factor).

    const denial = getLoginDenialReason(user);
    if (denial) {
      const status = user.approvalStatus === "pending" || user.approvalStatus === "rejected" ? 403 : 403;
      return res.status(status).json({ message: denial });
    }

    if (!user.password) {
      return res.status(400).json({
        message: "This account has no password set. Contact an administrator to reset access."
      });
    }

    const isMatch = await passwordsMatch(passwordCheck.password, user.password);
    if (!isMatch) {
      if (!(await noteFailure())) {
        return res.status(429).json({
          message: "Too many requests. Please try again later.",
        });
      }
      return res.status(400).json({ message: "Invalid email or password." });
    }

    return res.json({
      message: "Login successful.",
      token: generateToken(user._id, user.role, user.tokenVersion || 0),
      role: user.role,
      name: user.name,
      regNo: user.registrationNumber || "N/A",
      user: toPublicUser(user)
    });

  } catch (error) {
    console.error("SERVER ERROR DURING LOGIN:", error.message);
    return res.status(500).json({
      message: "Something went wrong. Please try again.",
    });
  }
};

// ==========================================
// PUBLIC TEACHER/STUDENT REGISTRATION REQUEST
// Creates pending accounts only — never issues a session/JWT.
// QC-18A: sends email verification; Admin approval is a separate gate.
// ==========================================
exports.requestPublicSignup = async (req, res) => {
  try {
    const { name, email, password, confirmPassword, role, googleRegistrationTicket } =
      req.body || {};
    const {
      getEmailConfig,
    } = require("../services/transactionalEmail");
    const {
      issueEmailVerificationToken,
      sendSignupVerificationEmail,
    } = require("../services/emailVerificationService");
    const { verifyRegistrationTicket } = require("../utils/googleOAuth");

    // Google registration ticket proves identity server-side (sub + verified email).
    // Browser-submitted email/name are never trusted as identity proof.
    let googleIdentity = null;
    if (
      googleRegistrationTicket != null &&
      String(googleRegistrationTicket).trim() !== ""
    ) {
      const ticketCheck = verifyRegistrationTicket(
        String(googleRegistrationTicket).trim()
      );
      if (!ticketCheck.ok) {
        return res.status(400).json({
          message: ticketCheck.message,
          code: ticketCheck.code || "INVALID_GOOGLE_TICKET",
        });
      }
      googleIdentity = ticketCheck.identity;

      const existingGoogle = await User.findOne({
        googleSub: googleIdentity.googleSub,
      });
      if (existingGoogle) {
        return res.status(409).json({
          message:
            "This Google account is already linked to a registration. Sign in with Google instead.",
          code: "GOOGLE_ALREADY_LINKED",
        });
      }
    }

    const emailConfig = getEmailConfig();
    // Password signups require transactional email for ownership verification.
    // Google path already proved email via verified ID token — skip delivery gate.
    if (!googleIdentity && !emailConfig.configured) {
      // Fail closed before creating an account when delivery cannot run.
      // Operator must set RESEND_API_KEY, PASSWORD_RESET_FROM_EMAIL, and PUBLIC_APP_URL
      // (FRONTEND_URL / CLIENT_ORIGIN accepted as public URL fallback). Never log secrets.
      console.error("PUBLIC SIGNUP BLOCKED: EMAIL_NOT_CONFIGURED");
      return res.status(503).json({
        message:
          "Registration email verification is temporarily unavailable. Please try again later.",
        code: "EMAIL_NOT_CONFIGURED",
      });
    }

    // Prefer server-verified Google name; fall back to form only when no ticket.
    const trimmedName = googleIdentity
      ? String(googleIdentity.name || "").trim().slice(0, 120)
      : typeof name === "string"
        ? name.trim().slice(0, 120)
        : "";
    if (!trimmedName || trimmedName.length < 2) {
      return res.status(400).json({ message: "Full name is required" });
    }

    const emailCheck = validateEmailInput(
      googleIdentity ? googleIdentity.email : email
    );
    if (!emailCheck.ok) {
      return res.status(400).json({ message: emailCheck.message });
    }

    // Reject client attempts to swap email when a Google ticket is present.
    if (googleIdentity) {
      const clientEmail = validateEmailInput(email);
      if (
        clientEmail.ok &&
        clientEmail.email !== googleIdentity.email
      ) {
        return res.status(400).json({
          message:
            "Email must match the verified Google account used for this registration.",
          code: "GOOGLE_EMAIL_MISMATCH",
        });
      }
    }

    const userRole = normalizeRole(role);
    if (userRole !== "teacher" && userRole !== "student") {
      return res.status(400).json({
        message: "Only Teacher or Student registration requests are accepted",
      });
    }

    let hashedPassword = null;
    if (googleIdentity) {
      // Password optional for Google-linked registration (sign-in via Google).
      const hasPassword =
        password != null && String(password).trim() !== "";
      if (hasPassword) {
        const passwordCheck = validatePasswordInput(password);
        if (!passwordCheck.ok) {
          return res.status(400).json({ message: passwordCheck.message });
        }
        const confirmCheck = validatePasswordConfirmation(
          passwordCheck.password,
          confirmPassword
        );
        if (!confirmCheck.ok) {
          return res.status(400).json({
            message: confirmCheck.message,
            code: confirmCheck.code,
          });
        }
        hashedPassword = await hashPassword(passwordCheck.password);
      }
    } else {
      const passwordCheck = validatePasswordInput(password);
      if (!passwordCheck.ok) {
        return res.status(400).json({ message: passwordCheck.message });
      }
      const confirmCheck = validatePasswordConfirmation(
        passwordCheck.password,
        confirmPassword
      );
      if (!confirmCheck.ok) {
        return res.status(400).json({
          message: confirmCheck.message,
          code: confirmCheck.code,
        });
      }
      hashedPassword = await hashPassword(passwordCheck.password);
    }

    const profileCheck = validateRegistrationProfile(userRole, req.body || {});
    if (!profileCheck.ok) {
      return res.status(400).json({
        message: profileCheck.message,
        code: profileCheck.code || "PROFILE_INVALID",
      });
    }

    const ip = clientIp(req);
    const ipLimit = await assertWithinRateLimit(
      AuthRateLimit,
      `signup:ip:${ip}`,
      8,
      DEFAULT_WINDOW_MS
    );
    if (!ipLimit.ok) {
      return res.status(429).json({
        message: "Too many registration attempts. Please try again later.",
      });
    }

    const normalizedEmail = emailCheck.email;

    const emailLimit = await assertWithinRateLimit(
      AuthRateLimit,
      `signup:email:${normalizedEmail}`,
      3,
      DEFAULT_WINDOW_MS
    );
    if (!emailLimit.ok) {
      return res.status(429).json({
        message: "Too many registration attempts for this email. Please try again later.",
      });
    }

    const userExists = await User.findOne({ email: normalizedEmail });
    if (userExists) {
      // Never overwrite password/role/identity. Guide by state without enabling
      // silent reactivation. Admin emails stay opaque.
      if (userExists.role === "admin") {
        return res.status(400).json({
          message: "Unable to create registration request for this email.",
          code: "EMAIL_UNAVAILABLE",
        });
      }

      const approval = userExists.approvalStatus || "approved";
      if (approval === "rejected") {
        if (userExists.reapplicationDisabled === true) {
          return res.status(409).json({
            message:
              "Reapplication is unavailable for this registration. Contact an administrator if you need help.",
            code: "REGISTRATION_PERMANENTLY_REJECTED",
          });
        }
        // Do not create a duplicate account and do not silently reactivate.
        // Applicant may correct permitted fields via POST /auth/reapply.
        return res.status(409).json({
          message:
            "Your previous application was declined. You can review your information, make the necessary corrections, and submit a new request for approval.",
          code: "REAPPLICATION_AVAILABLE",
          reapplication: toPublicReapplicationInfo(userExists),
        });
      }
      if (approval === "pending" && userExists.emailVerified !== true) {
        return res.status(409).json({
          message:
            "A registration with this email is awaiting email verification. Use Resend Verification Email if you did not receive the link.",
          code: "PENDING_VERIFICATION",
        });
      }
      if (approval === "pending" && userExists.emailVerified === true) {
        return res.status(409).json({
          message:
            "A registration with this email is awaiting administrator approval. You will be notified when a decision is made.",
          code: "PENDING_APPROVAL",
        });
      }
      return res.status(409).json({
        message:
          "Email already registered.",
        code: "ALREADY_REGISTERED",
      });
    }

    const uniqueCheck = await assertUniqueRegistrationIdentifiers({
      role: userRole,
      profile: profileCheck.profile,
    });
    if (!uniqueCheck.ok) {
      return res.status(uniqueCheck.status).json({
        message: uniqueCheck.message,
        code: uniqueCheck.code,
      });
    }

    const submittedAt = new Date();
    const googleVerified = Boolean(googleIdentity);
    // Public registration: no department default and no auto-generated Roll Number.
    // Google path: emailVerified from Google claim; still pending Admin approval — no JWT.
    const newUserPayload = {
      name: trimmedName,
      email: normalizedEmail,
      password: hashedPassword,
      role: userRole,
      approvalStatus: "pending",
      isAllowedLogin: false,
      emailVerified: googleVerified,
      emailVerifiedAt: googleVerified ? submittedAt : null,
      adminNotifiedAt: null,
      approvedAt: null,
      approvedBy: null,
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      reapplicationDisabled: false,
      applicationAttempt: 1,
      lastSubmittedAt: submittedAt,
      applicationHistory: [],
      profilePicture: "",
      ...(googleIdentity
        ? { googleSub: googleIdentity.googleSub }
        : {}),
    };

    applyRegistrationProfile(newUserPayload, profileCheck.profile, userRole);

    const created = await User.create(newUserPayload);

    try {
      const {
        notifyAdminsOfRegistrationRequest,
        notifyAdminsOfVerifiedRegistration,
      } = require("../services/registrationNotificationService");
      await notifyAdminsOfRegistrationRequest(created);
      if (googleVerified) {
        await notifyAdminsOfVerifiedRegistration(created);
      }
    } catch (notifyErr) {
      console.error(
        "PUBLIC SIGNUP ADMIN NOTIFY FAILED:",
        notifyErr?.message || notifyErr
      );
    }

    if (googleVerified) {
      // Ownership proven by Google verified-email claim. Admin approval still required.
      // Never issue a session JWT from registration.
      return res.status(201).json({
        message:
          "Account created successfully. Your email was verified with Google. Wait for Admin approval before signing in.",
        status: "pending_approval",
        verificationEmailSent: false,
        emailVerified: true,
        code: "GOOGLE_REGISTRATION_PENDING_APPROVAL",
      });
    }

    const issued = await issueEmailVerificationToken(created);
    const sent = await sendSignupVerificationEmail(created, issued.rawToken);
    if (!sent.ok) {
      // Account stays pending/unverified; applicant can use resend later when email recovers.
      console.error(
        "PUBLIC SIGNUP EMAIL DELIVERY FAILED:",
        JSON.stringify({
          code: sent.code || "EMAIL_PROVIDER_ERROR",
          category: sent.category || "unknown",
          providerStatus:
            Number.isFinite(Number(sent.providerStatus)) &&
            Number(sent.providerStatus) > 0
              ? Number(sent.providerStatus)
              : null,
        })
      );
      return res.status(201).json({
        message:
          "Your registration was saved, but the verification email could not be sent. Use Resend verification later or contact an administrator.",
        status: "pending_verification",
        verificationEmailSent: false,
        code: "VERIFICATION_EMAIL_FAILED",
      });
    }

    return res.status(201).json({
      message: "Account created successfully.",
      status: "pending_verification",
      verificationEmailSent: true,
    });
  } catch (error) {
    if (error.code === 11000) {
      const dup = duplicateKeyMessage(error);
      return res.status(409).json(dup);
    }
    console.error("SERVER ERROR DURING PUBLIC SIGNUP:", error.message);
    return res.status(500).json({ message: "Database or server error" });
  }
};

// ==========================================
// REAPPLY AFTER REJECTION (same User document)
// Name, email, password, and Teacher/Student role may be corrected.
// Never auto-approves; email changes stay pending until verified.
// ==========================================
exports.reapplyPublicSignup = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      confirmPassword,
      role,
      accountEmail,
      accountId,
    } = req.body || {};
    const {
      getEmailConfig,
    } = require("../services/transactionalEmail");
    const {
      issueEmailVerificationToken,
      sendSignupVerificationEmail,
    } = require("../services/emailVerificationService");

    const emailConfig = getEmailConfig();
    if (!emailConfig.configured) {
      console.error("PUBLIC REAPPLY BLOCKED: EMAIL_NOT_CONFIGURED");
      return res.status(503).json({
        message:
          "Registration email verification is temporarily unavailable. Please try again later.",
        code: "EMAIL_NOT_CONFIGURED",
      });
    }

    const trimmedName = typeof name === "string" ? name.trim().slice(0, 120) : "";
    if (!trimmedName || trimmedName.length < 2) {
      return res.status(400).json({ message: "Full name is required" });
    }

    const desiredEmailCheck = validateEmailInput(email);
    if (!desiredEmailCheck.ok) {
      return res.status(400).json({ message: desiredEmailCheck.message });
    }

    // Account identity MUST come from the original rejected registration email.
    // Never fall back to the editable "email" field — that breaks email-change reapply.
    if (accountEmail == null || String(accountEmail).trim() === "") {
      return res.status(400).json({
        message:
          "Original registered email is required to resubmit. Start again from your declined registration email.",
        code: "ACCOUNT_EMAIL_REQUIRED",
      });
    }
    const accountEmailCheck = validateEmailInput(accountEmail);
    if (!accountEmailCheck.ok) {
      return res.status(400).json({ message: accountEmailCheck.message });
    }

    const passwordCheck = validatePasswordInput(password);
    if (!passwordCheck.ok) {
      return res.status(400).json({ message: passwordCheck.message });
    }

    if (
      confirmPassword == null ||
      typeof confirmPassword !== "string" ||
      confirmPassword.length === 0
    ) {
      return res.status(400).json({
        message: "Confirm your password.",
        code: "PASSWORD_CONFIRM_REQUIRED",
      });
    }
    if (confirmPassword !== passwordCheck.password) {
      return res.status(400).json({
        message: "Passwords do not match.",
        code: "PASSWORD_MISMATCH",
      });
    }

    const requestedRole = normalizeRole(role);
    if (requestedRole === "admin") {
      return res.status(400).json({
        message: "Administrator role cannot be selected for registration.",
        code: "ADMIN_ROLE_FORBIDDEN",
      });
    }
    if (requestedRole !== "teacher" && requestedRole !== "student") {
      return res.status(400).json({
        message: "Only Teacher or Student registration requests are accepted",
        code: "INVALID_ROLE",
      });
    }

    const profileCheck = validateRegistrationProfile(requestedRole, req.body || {});
    if (!profileCheck.ok) {
      return res.status(400).json({
        message: profileCheck.message,
        code: profileCheck.code || "PROFILE_INVALID",
      });
    }

    const ip = clientIp(req);
    const ipLimit = await assertWithinRateLimit(
      AuthRateLimit,
      `signup:ip:${ip}`,
      8,
      DEFAULT_WINDOW_MS
    );
    if (!ipLimit.ok) {
      return res.status(429).json({
        message: "Too many registration attempts. Please try again later.",
      });
    }

    const accountEmailNormalized = accountEmailCheck.email;
    const desiredEmail = desiredEmailCheck.email;
    const emailLimit = await assertWithinRateLimit(
      AuthRateLimit,
      `signup:email:${desiredEmail}`,
      3,
      DEFAULT_WINDOW_MS
    );
    if (!emailLimit.ok) {
      return res.status(429).json({
        message: "Too many registration attempts for this email. Please try again later.",
      });
    }

    // Locate the existing rejected account by stable identity (id and/or original email).
    // Do not look up by the editable desired email — that account does not exist yet.
    let user = null;
    const requestedAccountId =
      accountId != null && String(accountId).trim() !== ""
        ? String(accountId).trim()
        : null;

    if (requestedAccountId) {
      user = await User.findById(requestedAccountId);
      if (
        user &&
        String(user.email || "")
          .trim()
          .toLowerCase() !== accountEmailNormalized
      ) {
        // Identity mismatch — refuse before any mutation.
        return res.status(404).json({
          message: "No declined registration was found for this email.",
          code: "NOT_FOUND",
        });
      }
    }
    if (!user) {
      user = await User.findOne({ email: accountEmailNormalized });
    }
    if (!user) {
      return res.status(404).json({
        message: "No declined registration was found for this email.",
        code: "NOT_FOUND",
      });
    }

    if (user.role === "admin") {
      return res.status(400).json({
        message: "Unable to resubmit registration for this email.",
        code: "EMAIL_UNAVAILABLE",
      });
    }

    if (!["teacher", "student"].includes(user.role)) {
      return res.status(400).json({
        message: "Unable to resubmit registration for this email.",
        code: "EMAIL_UNAVAILABLE",
      });
    }

    const approval = user.approvalStatus || "approved";
    if (approval === "approved") {
      return res.status(409).json({
        message:
          "Email already registered.",
        code: "ALREADY_REGISTERED",
      });
    }
    if (approval === "pending") {
      if (user.emailVerified !== true) {
        return res.status(409).json({
          message:
            "A registration with this email is awaiting email verification. Use Resend Verification Email if you did not receive the link.",
          code: "PENDING_VERIFICATION",
        });
      }
      return res.status(409).json({
        message:
          "A registration with this email is awaiting administrator approval. You will be notified when a decision is made.",
        code: "PENDING_APPROVAL",
      });
    }
    if (approval !== "rejected") {
      return res.status(409).json({
        message: "This registration cannot be resubmitted.",
        code: "REAPPLICATION_UNAVAILABLE",
      });
    }

    if (user.reapplicationDisabled === true) {
      return res.status(409).json({
        message:
          "Reapplication is unavailable for this registration. Contact an administrator if you need help.",
        code: "REGISTRATION_PERMANENTLY_REJECTED",
      });
    }

    // Desired email must not belong to another account (email or pendingEmail).
    if (desiredEmail !== user.email) {
      const emailConflict = await User.findOne({
        $or: [{ email: desiredEmail }, { pendingEmail: desiredEmail }],
        _id: { $ne: user._id },
      });
      if (emailConflict) {
        return res.status(409).json({
          message:
            "Email already registered.",
          code: "EMAIL_IN_USE",
        });
      }
    }

    const uniqueCheck = await assertUniqueRegistrationIdentifiers({
      role: requestedRole,
      profile: profileCheck.profile,
      excludeUserId: user._id,
    });
    if (!uniqueCheck.ok) {
      return res.status(uniqueCheck.status).json({
        message: uniqueCheck.message,
        code: uniqueCheck.code,
      });
    }

    // Ownership of the (possibly new) inbox is proven by verification email.
    // Never accept client-supplied approval, verification, or permanent-reject flags.
    const previousAttempt = Number(user.applicationAttempt) >= 1
      ? Math.floor(Number(user.applicationAttempt))
      : 1;
    const hashedPassword = await hashPassword(passwordCheck.password);
    const submittedAt = new Date();
    const userId = user._id;

    const previousName = user.name;
    const previousEmail = user.email;
    const previousRole = user.role;

    user.previousName = previousName;
    user.previousEmail = previousEmail;
    user.previousRole = previousRole;
    user.name = trimmedName;
    user.role = requestedRole;
    user.password = hashedPassword;
    user.approvalStatus = "pending";
    user.isAllowedLogin = false;
    user.emailVerified = false;
    user.emailVerifiedAt = null;
    user.adminNotifiedAt = null;
    user.approvedAt = null;
    user.approvedBy = null;
    user.rejectedAt = null;
    user.rejectedBy = null;
    user.rejectionReason = null;
    user.applicationAttempt = previousAttempt + 1;
    user.lastSubmittedAt = submittedAt;

    if (desiredEmail !== user.email) {
      // Keep unique `email` until the new address is verified.
      user.pendingEmail = desiredEmail;
    } else {
      user.pendingEmail = null;
    }

    // Persist corrected role-specific registration profile (no auto Roll Numbers).
    applyRegistrationProfile(user, profileCheck.profile, requestedRole);

    // Preserve reapplicationDisabled (false here) and full applicationHistory.
    try {
      await user.save();
    } catch (err) {
      if (err && err.code === 11000) {
        const dup = duplicateKeyMessage(err);
        return res.status(409).json(dup);
      }
      throw err;
    }

    if (String(user._id) !== String(userId)) {
      console.error("PUBLIC REAPPLY SAFETY: user id changed unexpectedly");
      return res.status(500).json({ message: "Database or server error" });
    }

    try {
      const {
        notifyAdminsOfRegistrationRequest,
      } = require("../services/registrationNotificationService");
      await notifyAdminsOfRegistrationRequest(user);
    } catch (notifyErr) {
      console.error(
        "PUBLIC REAPPLY ADMIN NOTIFY FAILED:",
        notifyErr?.message || notifyErr
      );
    }

    const verifyTarget = user.pendingEmail || user.email;
    const issued = await issueEmailVerificationToken(user, undefined, verifyTarget);
    const sent = await sendSignupVerificationEmail(
      user,
      issued.rawToken,
      undefined,
      verifyTarget
    );
    if (!sent.ok) {
      console.error(
        "PUBLIC REAPPLY EMAIL DELIVERY FAILED:",
        JSON.stringify({
          code: sent.code || "EMAIL_PROVIDER_ERROR",
          category: sent.category || "unknown",
          providerStatus:
            Number.isFinite(Number(sent.providerStatus)) &&
            Number(sent.providerStatus) > 0
              ? Number(sent.providerStatus)
              : null,
        })
      );
      return res.status(200).json({
        message:
          "Your application has been resubmitted successfully, but the verification email could not be sent. Use Resend verification later or contact an administrator.",
        status: "pending_verification",
        verificationEmailSent: false,
        code: "VERIFICATION_EMAIL_FAILED",
        applicationAttempt: user.applicationAttempt,
      });
    }

    return res.status(200).json({
      message:
        "Your application has been resubmitted successfully. It is now pending administrator review.",
      status: "pending_verification",
      verificationEmailSent: true,
      applicationAttempt: user.applicationAttempt,
      emailChanged: Boolean(user.pendingEmail),
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        message:
          "Email already registered.",
        code: "EMAIL_IN_USE",
      });
    }
    console.error("SERVER ERROR DURING PUBLIC REAPPLY:", error.message);
    return res.status(500).json({ message: "Database or server error" });
  }
};

exports.verifyEmail = async (req, res) => {
  try {
    const {
      verifyEmailWithToken,
      createDefaultDeps,
    } = require("../services/emailVerificationService");
    const {
      notifyAdminsOfVerifiedRegistration,
    } = require("../services/registrationNotificationService");
    const {
      buildVerifyEmailResultRedirect,
    } = require("../utils/verifyEmailRedirect");

    const deps = createDefaultDeps();
    deps.notifyAdminsOfVerifiedRegistration = notifyAdminsOfVerifiedRegistration;

    // Prefer body for POST; query for GET email links. Do not log the raw token.
    const rawToken =
      req.method === "GET" ? req.query?.token : req.body?.token || req.query?.token;
    const result = await verifyEmailWithToken(rawToken, deps);

    // Browser email clicks use GET → allowlisted frontend redirect (no token in Location).
    if (req.method === "GET") {
      const location = buildVerifyEmailResultRedirect(result, process.env);
      if (location) {
        res.setHeader("Cache-Control", "no-store");
        return res.redirect(302, location);
      }
      // Fail closed if PUBLIC_APP_URL is missing/unsafe — never open-redirect.
      return res.status(result.status).json({
        message: result.message,
        ...(result.code ? { code: result.code } : {}),
        ...(result.user ? { user: result.user } : {}),
      });
    }

    return res.status(result.status).json({
      message: result.message,
      ...(result.code ? { code: result.code } : {}),
      ...(result.user ? { user: result.user } : {}),
    });
  } catch (error) {
    console.error("VERIFY EMAIL ERROR:", error.message);
    return res.status(500).json({ message: "Unable to verify email" });
  }
};

exports.resendVerificationEmail = async (req, res) => {
  try {
    const {
      resendVerificationEmail,
    } = require("../services/emailVerificationService");
    const result = await resendVerificationEmail({
      email: req.body?.email,
      ip: clientIp(req),
    });
    return res.status(result.status).json({
      message: result.message,
      ...(result.code ? { code: result.code } : {}),
    });
  } catch (error) {
    console.error("RESEND VERIFICATION ERROR:", error.message);
    return res.status(503).json({
      message:
        "Email verification is temporarily unavailable. Please try again later.",
      code: "EMAIL_UNAVAILABLE",
    });
  }
};
