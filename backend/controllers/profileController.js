const User = require("../models/User");
const storedFiles = require("../utils/storedFiles");
const {
  validateProfilePictureUpload,
} = require("../utils/profilePictureValidation");

exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: "Unable to load profile", error: error.message });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const update = {
      name: String(req.body.name || "").trim(),
      email: String(req.body.email || "").trim().toLowerCase(),
    };
    if (!update.name || !update.email) return res.status(400).json({ message: "Name and email are required." });

    const emailOwner = await User.findOne({ email: update.email, _id: { $ne: req.user._id } });
    if (emailOwner) return res.status(409).json({ message: "This email is already used by another account." });

    const currentUser = await User.findById(req.user._id).select("profilePicture");
    if (req.file) {
      const picture = await validateProfilePictureUpload(req.file);
      if (!picture.ok) {
        try {
          if (req.file.path) await storedFiles.remove(`uploads/profilePictures/${req.file.filename}`);
        } catch (_) {
          /* ignore cleanup failures */
        }
        return res.status(400).json({
          message: picture.message,
          code: picture.code,
        });
      }
      update.profilePicture = `uploads/profilePictures/${req.file.filename}`;
      if (currentUser?.profilePicture) {
        try {
          await storedFiles.remove(currentUser.profilePicture);
        } catch (_) {
          /* ignore unsafe/missing prior avatar path */
        }
      }
    }
    const user = await User.findByIdAndUpdate(req.user._id, { $set: update }, { new: true, runValidators: true }).select("-password");
    res.json({ ...user.toObject(), regNo: user.registrationNumber || "N/A" });
  } catch (error) {
    if (error.code === "R2_NOT_CONFIGURED") {
      return res.status(503).json({ message: error.message });
    }
    res.status(500).json({ message: "Profile update failed", error: error.message });
  }
};
