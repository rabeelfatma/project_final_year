const User = require("../models/User");
const storedFiles = require("../utils/storedFiles");
const {
  validateProfilePictureUpload,
} = require("../utils/profilePictureValidation");
const {
  buildSelfProfileUpdate,
  applyUnsetPaths,
} = require("../utils/profileSelfUpdate");

function toPublicProfile(user) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject() : { ...user };
  delete obj.password;
  delete obj.passwordChangedAt;
  // Never expose secrets / reset material.
  delete obj.__v;
  return {
    ...obj,
    regNo: obj.registrationNumber || "N/A",
  };
}

exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password -passwordChangedAt");
    if (!user) {
      return res.status(404).json({ message: "Profile not found." });
    }
    res.json(toPublicProfile(user));
  } catch (error) {
    res.status(500).json({ message: "Unable to load profile", error: error.message });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    // Always operate on the authenticated subject — never accept a target user id.
    const currentUser = await User.findById(req.user._id);
    if (!currentUser) {
      return res.status(404).json({ message: "Profile not found." });
    }

    const built = buildSelfProfileUpdate(currentUser, req.body || {});
    if (!built.ok) {
      return res.status(400).json({
        message: built.message,
        code: built.code,
      });
    }

    const update = { ...built.update };

    // Student/Teacher Personal Details: picture-only updates.
    if (built.pictureOnly && !req.file) {
      return res.status(400).json({
        message: "Personal details are read-only. Only the profile picture can be changed.",
        code: "PROFILE_PICTURE_REQUIRED",
      });
    }

    const emailOwner = await User.findOne({
      email: update.email,
      _id: { $ne: req.user._id },
    }).select("_id");
    if (emailOwner) {
      return res.status(409).json({ message: "This email is already used by another account." });
    }

    if (req.file) {
      const picture = await validateProfilePictureUpload(req.file);
      if (!picture.ok) {
        try {
          if (req.file.path) {
            await storedFiles.remove(`uploads/profilePictures/${req.file.filename}`);
          }
        } catch (_) {
          /* ignore cleanup failures */
        }
        return res.status(400).json({
          message: picture.message,
          code: picture.code,
        });
      }
      update.profilePicture = `uploads/profilePictures/${req.file.filename}`;
      if (currentUser.profilePicture) {
        try {
          await storedFiles.remove(currentUser.profilePicture);
        } catch (_) {
          /* ignore unsafe/missing prior avatar path */
        }
      }
    }

    let mongoUpdate = { $set: update };
    mongoUpdate = applyUnsetPaths(mongoUpdate, built.unset || []);

    const user = await User.findByIdAndUpdate(req.user._id, mongoUpdate, {
      new: true,
      runValidators: true,
    }).select("-password -passwordChangedAt");

    res.json(toPublicProfile(user));
  } catch (error) {
    if (error.code === "R2_NOT_CONFIGURED") {
      return res.status(503).json({ message: error.message });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: error.message || "Profile validation failed.",
        code: "PROFILE_VALIDATION",
      });
    }
    res.status(500).json({ message: "Profile update failed", error: error.message });
  }
};
