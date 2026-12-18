const {
  getEmailConfig,
  buildAdminRegistrationsLink,
  templateAdminNewRegistration,
  templateApplicantApproved,
  templateApplicantRejected,
  sendTransactionalEmail,
} = require("./transactionalEmail");

const ADMIN_NOTIFY_EMAIL =
  String(process.env.ADMIN_NOTIFY_EMAIL || "rabeelramzan50@gmail.com")
    .trim()
    .toLowerCase() || "rabeelramzan50@gmail.com";

function createDefaultDeps() {
  return {
    User: require("../models/User"),
    Notification: require("../models/Notification"),
    createNotification: require("../controllers/notificationController").create,
    sendTransactionalEmail,
    getEmailConfig,
    env: process.env,
    now: () => new Date(),
    fetchImpl: globalThis.fetch,
  };
}

function roleLabel(role) {
  return String(role || "").toLowerCase() === "teacher" ? "Teacher" : "Student";
}

async function listActiveAdmins(deps) {
  return deps.User.find({ role: "admin", isAllowedLogin: { $ne: false } })
    .select("_id email name")
    .lean();
}

async function createAdminInAppNotification(deps, adminId, payload) {
  if (typeof deps.createNotification === "function") {
    return deps.createNotification({
      recipient: adminId,
      ...payload,
      url: payload.url || "/dashboard/admin",
    });
  }
  return deps.Notification.create({
    recipient: adminId,
    title: payload.title,
    message: payload.message,
    type: payload.type,
    meta: payload.meta || {},
  });
}

/**
 * After a new public signup / reapply is saved: notify every admin once per attempt.
 * Does not change registration or email-verification behaviour.
 */
async function notifyAdminsOfRegistrationRequest(user, deps = createDefaultDeps()) {
  if (!user?._id) return { notified: false, reason: "missing_user" };

  const attempt = Number(user.applicationAttempt) >= 1
    ? Math.floor(Number(user.applicationAttempt))
    : 1;
  const name = String(user.name || "Applicant").trim() || "Applicant";
  const title = "New registration request";
  const message = `${name} (${roleLabel(user.role)}) has requested to register.`;
  const meta = {
    userId: String(user._id),
    email: user.email,
    role: user.role,
    applicationAttempt: attempt,
    kind: "submitted",
    tab: "Registration Requests",
  };

  const admins = await listActiveAdmins(deps);
  let created = 0;

  for (const admin of admins) {
    try {
      const existing =
        typeof deps.Notification?.findOne === "function"
          ? await deps.Notification.findOne({
              recipient: admin._id,
              type: "registration_request",
              "meta.userId": String(user._id),
              "meta.applicationAttempt": attempt,
              "meta.kind": "submitted",
            })
          : null;
      if (existing) continue;

      await createAdminInAppNotification(deps, admin._id, {
        title,
        message,
        type: "registration_request",
        meta,
        url: "/dashboard/admin",
      });
      created += 1;
    } catch (_) {
      /* keep going for other admins */
    }
  }

  return { notified: created > 0, adminCount: admins.length, created };
}

/**
 * Idempotent: after email verification, notify Admins once (dashboard + email).
 */
async function notifyAdminsOfVerifiedRegistration(user, deps = createDefaultDeps()) {
  if (!user?._id) return { notified: false, reason: "missing_user" };

  const claimed = await deps.User.findOneAndUpdate(
    {
      _id: user._id,
      emailVerified: true,
      approvalStatus: "pending",
      $or: [{ adminNotifiedAt: null }, { adminNotifiedAt: { $exists: false } }],
    },
    { $set: { adminNotifiedAt: deps.now() } },
    { new: true }
  ).select("name email role createdAt adminNotifiedAt");

  if (!claimed) {
    return { notified: false, reason: "already_notified_or_not_pending" };
  }

  const admins = await listActiveAdmins(deps);

  // Use only the configured public frontend origin — never invent a host or
  // fall back to a different deployment's domain (e.g. Hostinger vs Vercel).
  const publicAppUrl = deps.getEmailConfig(deps.env).publicAppUrl || "";
  const adminLink = publicAppUrl
    ? buildAdminRegistrationsLink(publicAppUrl)
    : "";

  const title = "New registration request";
  const message = `${claimed.name} verified their email and is ready for approval.`;

  for (const admin of admins) {
    try {
      await createAdminInAppNotification(deps, admin._id, {
        title,
        message,
        type: "registration_request",
        meta: {
          userId: String(claimed._id),
          email: claimed.email,
          role: claimed.role,
          kind: "verified",
          tab: "Registration Requests",
        },
        url: "/dashboard/admin",
      });
    } catch (_) {
      /* keep going — email still attempted */
    }
  }

  const config = deps.getEmailConfig(deps.env);
  let emailResult = { ok: false, code: "EMAIL_NOT_CONFIGURED" };
  if (config.configured) {
    const content = templateAdminNewRegistration({
      applicantName: claimed.name,
      applicantEmail: claimed.email,
      role: claimed.role,
      registeredAt: claimed.createdAt,
      adminLink,
    });
    emailResult = await deps.sendTransactionalEmail(
      {
        to: ADMIN_NOTIFY_EMAIL,
        subject: content.subject,
        text: content.text,
        html: content.html,
      },
      { env: deps.env, fetchImpl: deps.fetchImpl }
    );
  }

  return {
    notified: true,
    adminCount: admins.length,
    email: emailResult,
  };
}

async function sendApplicantDecisionEmail(user, decision, deps = createDefaultDeps()) {
  const config = deps.getEmailConfig(deps.env);
  if (!config.configured || !user?.email) {
    return { ok: false, code: "EMAIL_NOT_CONFIGURED" };
  }

  if (decision === "approved") {
    const loginLink = `${config.publicAppUrl}/login?role=${encodeURIComponent(user.role || "student")}`;
    const content = templateApplicantApproved({
      name: user.name || "Applicant",
      loginLink,
    });
    return deps.sendTransactionalEmail(
      {
        to: user.email,
        subject: content.subject,
        text: content.text,
        html: content.html,
      },
      { env: deps.env, fetchImpl: deps.fetchImpl }
    );
  }

  if (decision === "rejected") {
    const content = templateApplicantRejected({
      name: user.name || "Applicant",
    });
    return deps.sendTransactionalEmail(
      {
        to: user.email,
        subject: content.subject,
        text: content.text,
        html: content.html,
      },
      { env: deps.env, fetchImpl: deps.fetchImpl }
    );
  }

  return { ok: false, code: "INVALID_DECISION" };
}

module.exports = {
  ADMIN_NOTIFY_EMAIL,
  notifyAdminsOfRegistrationRequest,
  notifyAdminsOfVerifiedRegistration,
  sendApplicantDecisionEmail,
  createDefaultDeps,
};
