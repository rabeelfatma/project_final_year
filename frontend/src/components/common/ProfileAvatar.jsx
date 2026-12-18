import React, { useEffect, useState } from "react";
import { profileInitials, profilePictureUrl } from "../../utils/profilePictureUrl";

/**
 * Shows the user's saved profile picture, or a stable initials fallback.
 * Never invents URLs; never falls back to another user's image.
 */
export default function ProfileAvatar({
  profilePicture = "",
  name = "",
  className = "",
  size = "md",
  alt = "",
}) {
  const src = profilePictureUrl(profilePicture);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClass =
    size === "lg" ? "qc-avatar--lg" : size === "sm" ? "qc-avatar--sm" : "";
  const classes = ["qc-avatar", sizeClass, className].filter(Boolean).join(" ");

  if (src && !failed) {
    return (
      <span className={classes} aria-hidden={alt ? undefined : true}>
        <img
          src={src}
          alt={alt || ""}
          className="qc-avatar__img"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  return (
    <span className={classes} aria-hidden={alt ? undefined : true} title={name || undefined}>
      {profileInitials(name)}
    </span>
  );
}
