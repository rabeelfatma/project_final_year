import { getApiOrigin } from "./apiBase";

/**
 * Build a public avatar URL from the stored profilePicture path
 * (uploads/profilePictures/...), matching DashboardTopBar / Admin hosting.
 * Returns "" when missing so callers can show a fallback avatar.
 */
export function profilePictureUrl(path, cacheKey = "") {
  if (!path) return "";
  const cleaned = String(path).replace(/^\/+/, "").trim();
  if (!cleaned) return "";
  const origin = getApiOrigin();
  const version = encodeURIComponent(String(cacheKey || cleaned));
  return `${origin}/${cleaned}?v=${version}`;
}

export function profileInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "?"
  );
}
