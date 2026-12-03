/**
 * Messaging eligibility — aligned with approvedUserQuery / login policy.
 * Legacy users without approvalStatus are treated as approved.
 * Admins are always eligible for dashboard messaging.
 * Pending / rejected Teacher and Student accounts cannot send or receive.
 */

function normalizeApprovalStatus(user) {
  if (!user) return "rejected";
  if (String(user.role || "").toLowerCase() === "admin") return "approved";
  const raw = user.approvalStatus;
  if (raw == null || raw === "") return "approved";
  return String(raw).trim().toLowerCase();
}

function isMessagingEligibleUser(user) {
  if (!user) return false;
  const status = normalizeApprovalStatus(user);
  return status !== "pending" && status !== "rejected";
}

/** Mongo filter: everyone except `excludeId`, excluding pending/rejected non-admins. */
function messagingDirectoryFilter(excludeId) {
  const filter = {
    $or: [
      { role: "admin" },
      { approvalStatus: { $nin: ["pending", "rejected"] } },
    ],
  };
  if (excludeId) {
    filter._id = { $ne: excludeId };
  }
  return filter;
}

function messagingForbiddenPayload(kind = "participant") {
  if (kind === "sender") {
    return {
      message:
        "Messaging is available only after your account is approved by an administrator.",
      code: "MESSAGING_SENDER_FORBIDDEN",
    };
  }
  return {
    message:
      "You can only message Admin-approved accounts. Pending or rejected accounts are not available.",
    code: "MESSAGING_RECIPIENT_FORBIDDEN",
  };
}

module.exports = {
  normalizeApprovalStatus,
  isMessagingEligibleUser,
  messagingDirectoryFilter,
  messagingForbiddenPayload,
};
