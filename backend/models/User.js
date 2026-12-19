const mongoose = require("mongoose");

/** Teacher registration teaching entries (system-managed academicYear). */
const teachingInformationSchema = new mongoose.Schema(
  {
    department: { type: String, required: true, trim: true },
    degreeProgram: { type: String, required: true, trim: true },
    semester: { type: Number, required: true, min: 1, max: 8 },
    subjectName: { type: String, required: true, trim: true },
    courseCode: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 0.5, max: 6 },
    // Array of Theory/Lab. Registration validation normalizes legacy strings
    // ("Theory"/"Lab") to single-element arrays before save.
    courseType: {
      type: [String],
      required: true,
      validate: {
        validator(value) {
          if (!Array.isArray(value) || value.length < 1 || value.length > 2) {
            return false;
          }
          const allowed = new Set(["Theory", "Lab"]);
          const seen = new Set();
          for (const item of value) {
            if (!allowed.has(item) || seen.has(item)) return false;
            seen.add(item);
          }
          return true;
        },
        message: "Course Type must include Theory and/or Lab without duplicates.",
      },
    },
    section: { type: String, required: true, trim: true },
    // Provisional: UTC calendar year at submission until an academic calendar is defined.
    academicYear: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    password: {
      type: String,
      required: false 
    },

    // Stable Google OIDC subject (sub). Sparse unique — local-only users omit it.
    googleSub: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      default: null,
    },

    // Google email at link/signup time — display / audit only. Never replaces User.email.
    googleEmail: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },

    googleLinkedAt: {
      type: Date,
      default: null,
    },

    // Used to invalidate JWTs issued before a password change/reset.
    passwordChangedAt: {
      type: Date,
      default: null,
    },

    // Server-validated session generation. Incremented on password reset.
    // Existing JWTs without `tv` are treated as version 0 (compatible).
    tokenVersion: {
      type: Number,
      default: 0,
    },

    role: {
      type: String,
      enum: ["student", "teacher", "admin"],
      default: "student"
    },

    // Free-form department string validated against campus catalog on public signup.
    // No default — public registration must not auto-assign CS.
    department: {
      type: String,
      trim: true,
      default: null,
    },

    campus: {
      type: String,
      trim: true,
      default: null,
    },

    program: { type: String },
    degreeProgram: { type: String, trim: true, default: null },

    // Manually entered university Registration/Roll Number (students). Never auto-generated.
    registrationNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      uppercase: true,
    },

    academicSession: { type: String, trim: true, default: null },
    // Derived server-side from Academic Session start year.
    batch: { type: String, trim: true, default: null },
    currentSemester: { type: Number, min: 1, max: 8, default: null },
    section: { type: String, trim: true, default: null },

    // Teacher identity / employment
    facultyEmployeeId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      uppercase: true,
    },
    designation: { type: String, trim: true, default: null },
    contactNumber: { type: String, trim: true, default: null },
    teachingInformation: {
      type: [teachingInformationSchema],
      default: [],
    },

    isAllowedLogin: { type: Boolean, default: true },

    // Public Teacher/Student signup approval (QC-17A).
    // Legacy users without this field are treated as approved when login is allowed.
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "approved",
    },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    rejectedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    // QC-23 — public-safe rejection reason for the current decision (not Admin-only notes).
    rejectionReason: {
      type: String,
      default: null,
      maxlength: 500,
    },
    // When true, applicant cannot resubmit. Existing rejected users without this field may reapply.
    reapplicationDisabled: {
      type: Boolean,
      default: false,
    },
    // Current application attempt (1 = first signup). Legacy rows without this field are treated as 1.
    applicationAttempt: {
      type: Number,
      default: 1,
      min: 1,
    },
    // Timestamp of the latest registration / reapplication submission.
    lastSubmittedAt: {
      type: Date,
      default: null,
    },
    // Completed decisions only. Empty/missing for legacy users — reapply still works.
    // Snapshots never include password or password hashes.
    applicationHistory: [
      {
        attempt: { type: Number, min: 1 },
        submittedAt: { type: Date, default: null },
        decidedAt: { type: Date, default: null },
        decision: {
          type: String,
          enum: ["approved", "rejected"],
        },
        rejectionReason: { type: String, default: null, maxlength: 500 },
        decidedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          default: null,
        },
        name: { type: String, default: null },
        email: { type: String, default: null },
        role: { type: String, default: null },
        previousName: { type: String, default: null },
        previousEmail: { type: String, default: null },
        previousRole: { type: String, default: null },
      },
    ],

    // Snapshot of profile immediately before the latest reapplication (Admin review).
    previousName: { type: String, default: null },
    previousEmail: { type: String, default: null },
    previousRole: { type: String, default: null },

    // QC-18A email ownership verification (public signup dual-gate).
    // Login: missing/undefined treated as verified for legacy/Admin-created accounts.
    // Admin Registration UI: only emailVerified===true is shown as Verified.
    // Public signup sets emailVerified=false until the applicant confirms.
    emailVerified: { type: Boolean },
    emailVerifiedAt: { type: Date, default: null },
    // Requested email change during reapplication — applied only after verification succeeds.
    // Until then the unique `email` field remains the prior address (not treated as verified).
    pendingEmail: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },
    // Idempotent Admin notify-after-verify marker (email + dashboard notification).
    adminNotifiedAt: { type: Date, default: null },

    subject: { type: String },
    profilePicture: { type: String, default: "" },
    notificationPreferences: {
      browser: { type: Boolean, default: false },
      sound: { type: Boolean, default: true }
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);