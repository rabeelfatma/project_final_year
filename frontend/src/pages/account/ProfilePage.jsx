import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Download,
  Printer,
  Save,
  Share2,
  UserCircle,
} from "lucide-react";
import api from "../../utils/api";
import { getApiOrigin } from "../../utils/apiBase";
import {
  PROFILE_PICTURE_ACCEPT,
  validateProfilePictureFile,
  validateProfilePictureFileDeep,
} from "../../utils/deferredProfilePicture";
import {
  downloadStudentRegistrationProfile,
  printStudentRegistrationProfile,
  shareOrDownloadStudentRegistrationProfile,
} from "../../utils/studentRegistrationProfile";
import {
  downloadTeacherRegistrationProfile,
  printTeacherRegistrationProfile,
  shareOrDownloadTeacherRegistrationProfile,
} from "../../utils/teacherRegistrationProfile";

const API_ORIGIN = getApiOrigin();

function displayOrNA(value) {
  if (value == null) return "N/A";
  const text = String(value).trim();
  return text ? text : "N/A";
}

function formatCourseType(value) {
  if (Array.isArray(value)) {
    const joined = value
      .map((v) => String(v || "").trim())
      .filter(Boolean)
      .join(", ");
    return joined || "N/A";
  }
  return displayOrNA(value);
}

function applyShareResultMessage(result, setMessage) {
  if (!result || result.mode === "cancelled" || result.toast === "none") return;
  if (result.mode === "shared") {
    setMessage("Share completed.");
    return;
  }
  if (result.message) setMessage(result.message);
}

function DetailSection({ title, children }) {
  return (
    <section className="qc-detail-section mb-5">
      <h3 className="qc-personal-details__section-title">{title}</h3>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">{children}</dl>
    </section>
  );
}

function DetailField({ label, value, emphasize = false, wide = false }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="qc-stat-label">{label}</dt>
      <dd className={emphasize ? "font-semibold break-words" : "break-words"}>
        {value}
      </dd>
    </div>
  );
}

/**
 * Personal Details for Admin / Teacher / Student.
 * Student & Teacher: read-only registration fields; profile picture only editable.
 * Admin: name, email, and profile picture editable.
 * Password changes stay in Settings only.
 */
export default function ProfilePage({ onBack }) {
  const [role, setRole] = useState("");
  const [profile, setProfile] = useState({
    name: "",
    email: "",
    profilePicture: "",
  });
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [pictureError, setPictureError] = useState("");
  const [exportBusy, setExportBusy] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get("/user/profile")
      .then(({ data }) => {
        if (!alive) return;
        const nextRole = String(data?.role || "").toLowerCase();
        setRole(nextRole);
        const next = {
          name: data?.name || "",
          email: data?.email || "",
          profilePicture: data?.profilePicture || "",
          updatedAt: data?.updatedAt,
          registrationNumber: data?.registrationNumber || "",
          facultyEmployeeId: data?.facultyEmployeeId || "",
          campus: data?.campus || "",
          department: data?.department || "",
          program: data?.program || "",
          degreeProgram: data?.degreeProgram || "",
          academicSession: data?.academicSession || "",
          batch: data?.batch || "",
          currentSemester: data?.currentSemester ?? "",
          section: data?.section || "",
          designation: data?.designation || "",
          contactNumber: data?.contactNumber || "",
          teachingInformation: Array.isArray(data?.teachingInformation)
            ? data.teachingInformation
            : [],
        };
        setProfile(next);
        setAdminName(next.name);
        setAdminEmail(next.email);
      })
      .catch(() => {
        if (!alive) return;
        setMessage(
          "Profile could not be loaded. Check your connection and try again."
        );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const picture = useMemo(() => {
    if (preview) return preview;
    if (!profile.profilePicture) return "";
    return `${API_ORIGIN}/${String(profile.profilePicture).replace(/^\/+/, "")}?v=${encodeURIComponent(profile.updatedAt || "1")}`;
  }, [preview, profile.profilePicture, profile.updatedAt]);

  const exportPictureUrl = useMemo(() => {
    if (!profile.profilePicture) return "";
    return `${API_ORIGIN}/${String(profile.profilePicture).replace(/^\/+/, "")}`;
  }, [profile.profilePicture]);

  const teaching = Array.isArray(profile.teachingInformation)
    ? profile.teachingInformation
    : [];

  const onPictureSelected = async (event) => {
    const next = event.target.files?.[0] || null;
    event.target.value = "";
    setPictureError("");
    setMessage("");
    if (!next) {
      setFile(null);
      return;
    }
    const sync = validateProfilePictureFile(next);
    if (!sync.ok) {
      setFile(null);
      setPictureError(
        sync.message || "Only JPG, JPEG, PNG and WEBP files are allowed."
      );
      return;
    }
    const deep = await validateProfilePictureFileDeep(next);
    if (!deep.ok) {
      setFile(null);
      setPictureError(
        deep.message || "The uploaded image is invalid or corrupted."
      );
      return;
    }
    setFile(deep.file);
  };

  const save = async (event) => {
    event.preventDefault();
    const isAdmin = role === "admin";
    const name = isAdmin ? adminName.trim() : String(profile.name || "").trim();
    const email = isAdmin
      ? adminEmail.trim()
      : String(profile.email || "").trim();

    if (isAdmin && (!name || !email)) return;
    if (!isAdmin && !file) {
      setMessage("Choose a new profile picture to save.");
      return;
    }

    try {
      setSaving(true);
      setMessage("");
      setPictureError("");

      if (file) {
        const deep = await validateProfilePictureFileDeep(file);
        if (!deep.ok) {
          setPictureError(
            deep.message || "The uploaded image is invalid or corrupted."
          );
          return;
        }
      }

      const form = new FormData();
      form.append("name", name);
      form.append("email", email);
      if (file) form.append("profilePicture", file);

      const { data } = await api.put("/user/profile", form);
      localStorage.setItem("userName", data.name || name);
      localStorage.setItem("userEmail", data.email || email);
      if (data.profilePicture) {
        localStorage.setItem("userProfilePicture", data.profilePicture);
      }

      setProfile((prev) => ({
        ...prev,
        name: data.name || prev.name,
        email: data.email || prev.email,
        profilePicture: data.profilePicture || prev.profilePicture,
        updatedAt: data.updatedAt || Date.now(),
      }));
      setAdminName(data.name || name);
      setAdminEmail(data.email || email);
      setFile(null);
      window.dispatchEvent(
        new CustomEvent("quickcheck:profile-saved", { detail: data })
      );
      setMessage(
        isAdmin
          ? "Profile saved successfully."
          : "Profile picture updated successfully."
      );
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Profile could not be saved."
      );
    } finally {
      setSaving(false);
    }
  };

  const runExport = async (action) => {
    if (role !== "student" && role !== "teacher") return;
    setMessage("");
    setExportBusy(action);
    try {
      const options = { pictureUrl: exportPictureUrl };
      if (role === "student") {
        if (action === "print") {
          printStudentRegistrationProfile(profile, options);
          return;
        }
        if (action === "download") {
          const result = await downloadStudentRegistrationProfile(
            profile,
            options
          );
          applyShareResultMessage(result, setMessage);
          return;
        }
        const result = await shareOrDownloadStudentRegistrationProfile(
          profile,
          options
        );
        applyShareResultMessage(result, setMessage);
        return;
      }

      if (action === "print") {
        printTeacherRegistrationProfile(profile, options);
        return;
      }
      if (action === "download") {
        const result = await downloadTeacherRegistrationProfile(
          profile,
          options
        );
        applyShareResultMessage(result, setMessage);
        return;
      }
      const result = await shareOrDownloadTeacherRegistrationProfile(
        profile,
        options
      );
      applyShareResultMessage(result, setMessage);
    } catch (err) {
      setMessage(err?.message || "Unable to prepare profile document.");
    } finally {
      setExportBusy("");
    }
  };

  const subtitle =
    role === "student"
      ? "View your student registration details. Only the profile picture can be changed."
      : role === "teacher"
        ? "View your teacher registration details. Only the profile picture can be changed."
        : "Update your profile picture, full name, and email address.";

  return (
    <div className="max-w-3xl qc-personal-details">
      <div className="qc-page-header">
        <div>
          <h2 className="qc-page-title">Personal Details</h2>
          <p className="qc-page-subtitle">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(role === "student" || role === "teacher") && !loading ? (
            <>
              <button
                type="button"
                className="qc-btn qc-btn-secondary"
                disabled={Boolean(exportBusy)}
                onClick={() => runExport("print")}
              >
                <Printer size={16} aria-hidden="true" />
                Print
              </button>
              <button
                type="button"
                className="qc-btn qc-btn-secondary"
                disabled={Boolean(exportBusy)}
                onClick={() => runExport("download")}
              >
                <Download size={16} aria-hidden="true" />
                {exportBusy === "download" ? "Preparing…" : "Download PDF"}
              </button>
              <button
                type="button"
                className="qc-btn qc-btn-secondary"
                disabled={Boolean(exportBusy)}
                onClick={() => runExport("share")}
              >
                <Share2 size={16} aria-hidden="true" />
                {exportBusy === "share" ? "Sharing…" : "Share"}
              </button>
            </>
          ) : null}
          {typeof onBack === "function" && (
            <button
              type="button"
              onClick={onBack}
              className="qc-btn qc-btn-secondary"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back
            </button>
          )}
        </div>
      </div>

      <div className="qc-card qc-personal-details__card">
        {loading ? (
          <p className="theme-muted text-sm py-10 text-center">
            Loading profile…
          </p>
        ) : (
          <form onSubmit={save} className="space-y-2">
            <DetailSection title="Personal Information">
              <div className="sm:col-span-2">
                <dt className="qc-stat-label mb-2">Profile picture</dt>
                <dd className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div
                    className="w-24 h-24 rounded-qc-xl overflow-hidden border flex items-center justify-center accent-soft shrink-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {picture ? (
                      <img
                        src={picture}
                        alt="Profile"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserCircle size={52} className="accent-text" />
                    )}
                  </div>
                  <div>
                    <label className="qc-btn qc-btn-secondary cursor-pointer inline-flex">
                      <Camera size={16} aria-hidden="true" />
                      Change picture
                      <input
                        type="file"
                        hidden
                        accept={PROFILE_PICTURE_ACCEPT}
                        onChange={onPictureSelected}
                      />
                    </label>
                    <p className="theme-muted text-xs mt-2">
                      JPG, JPEG, PNG, or WEBP (max 5 MB).
                    </p>
                    {pictureError ? (
                      <p
                        className="text-sm font-medium text-[var(--danger)] mt-2"
                        role="alert"
                      >
                        {pictureError}
                      </p>
                    ) : null}
                  </div>
                </dd>
              </div>

              {role === "admin" ? (
                <>
                  <label className="block">
                    <span className="qc-label">Full name</span>
                    <input
                      className="qc-input"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      required
                      autoComplete="name"
                    />
                  </label>
                  <label className="block">
                    <span className="qc-label">Email address</span>
                    <input
                      className="qc-input"
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      required
                      autoComplete="email"
                    />
                  </label>
                </>
              ) : (
                <>
                  <DetailField
                    label="Full Name"
                    value={displayOrNA(profile.name)}
                    emphasize
                  />
                  <DetailField
                    label="Email"
                    value={
                      <span className="break-all">
                        {displayOrNA(profile.email)}
                      </span>
                    }
                  />
                  {role === "teacher" ? (
                    <DetailField
                      label="Contact Number"
                      value={displayOrNA(profile.contactNumber)}
                      wide
                    />
                  ) : null}
                </>
              )}
            </DetailSection>

            {role === "student" ? (
              <>
                <DetailSection title="Registration Information">
                  <DetailField
                    label="Registration Number"
                    value={displayOrNA(profile.registrationNumber)}
                    emphasize
                  />
                  <DetailField
                    label="Campus"
                    value={displayOrNA(profile.campus)}
                  />
                  <DetailField
                    label="Department"
                    value={displayOrNA(profile.department)}
                    wide
                  />
                </DetailSection>
                <DetailSection title="Academic Information">
                  <DetailField
                    label="Program"
                    value={displayOrNA(
                      profile.program || profile.degreeProgram
                    )}
                  />
                  <DetailField
                    label="Degree Program"
                    value={displayOrNA(
                      profile.degreeProgram || profile.program
                    )}
                  />
                  <DetailField
                    label="Academic Session"
                    value={displayOrNA(profile.academicSession)}
                  />
                  <DetailField
                    label="Batch"
                    value={displayOrNA(profile.batch)}
                  />
                  <DetailField
                    label="Current Semester"
                    value={displayOrNA(profile.currentSemester)}
                  />
                  <DetailField
                    label="Section"
                    value={displayOrNA(profile.section)}
                  />
                </DetailSection>
              </>
            ) : null}

            {role === "teacher" ? (
              <>
                <DetailSection title="Employment Information">
                  <DetailField
                    label="Faculty / Employee ID"
                    value={displayOrNA(profile.facultyEmployeeId)}
                    emphasize
                  />
                  <DetailField
                    label="Campus"
                    value={displayOrNA(profile.campus)}
                  />
                  <DetailField
                    label="Department"
                    value={displayOrNA(profile.department)}
                  />
                  <DetailField
                    label="Designation"
                    value={displayOrNA(profile.designation)}
                  />
                </DetailSection>
                <DetailSection title="Teaching Information">
                  <div className="sm:col-span-2">
                    {teaching.length > 0 ? (
                      <ul className="space-y-3">
                        {teaching.map((entry, idx) => {
                          const courseCode =
                            entry.courseCode ||
                            entry.code ||
                            entry.course_code ||
                            "";
                          return (
                            <li
                              key={`${courseCode || "course"}-${entry.section || "sec"}-${idx}`}
                              className="qc-personal-details__teaching-entry"
                            >
                              <p className="font-semibold mb-2 text-sm">
                                Entry {idx + 1}
                              </p>
                              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                <div>
                                  <dt className="qc-stat-label">Department</dt>
                                  <dd>{displayOrNA(entry.department)}</dd>
                                </div>
                                <div>
                                  <dt className="qc-stat-label">
                                    Degree Program
                                  </dt>
                                  <dd>{displayOrNA(entry.degreeProgram)}</dd>
                                </div>
                                <div>
                                  <dt className="qc-stat-label">Semester</dt>
                                  <dd>{displayOrNA(entry.semester)}</dd>
                                </div>
                                <div>
                                  <dt className="qc-stat-label">Subject Name</dt>
                                  <dd className="font-semibold">
                                    {displayOrNA(entry.subjectName)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="qc-stat-label">Course Code</dt>
                                  <dd className="font-semibold">
                                    {displayOrNA(courseCode)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="qc-stat-label">Credit Hours</dt>
                                  <dd>{displayOrNA(entry.creditHours)}</dd>
                                </div>
                                <div>
                                  <dt className="qc-stat-label">Course Type</dt>
                                  <dd>
                                    {formatCourseType(
                                      entry.courseTypeLabel || entry.courseType
                                    )}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="qc-stat-label">Section</dt>
                                  <dd>{displayOrNA(entry.section)}</dd>
                                </div>
                                <div className="sm:col-span-2">
                                  <dt className="qc-stat-label">
                                    Academic Year
                                  </dt>
                                  <dd>{displayOrNA(entry.academicYear)}</dd>
                                </div>
                              </dl>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-sm theme-muted">
                        No teaching entries recorded.
                      </p>
                    )}
                  </div>
                </DetailSection>
              </>
            ) : null}

            {message ? (
              <p
                className={`text-sm font-medium pt-2 ${
                  /successfully|Share completed/i.test(message)
                    ? "text-[var(--success)]"
                    : /PDF downloaded/i.test(message)
                      ? "theme-muted"
                      : "text-[var(--danger)]"
                }`}
                role="status"
              >
                {message}
              </p>
            ) : null}

            {(role === "admin" || file) && (
              <div className="pt-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="qc-btn qc-btn-primary"
                >
                  {saving ? (
                    "Saving…"
                  ) : (
                    <>
                      <Save size={16} aria-hidden="true" />
                      {role === "admin" ? "Save Profile" : "Save Picture"}
                    </>
                  )}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
