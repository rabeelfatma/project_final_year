import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Download,
  Plus,
  Printer,
  Save,
  Share2,
  Trash2,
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
  COMSATS_VEHARI_UNIVERSITY,
  UNIVERSITY_OPTIONS,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  hydrateRegistrationOptions,
} from "../../utils/registrationCatalog";
import {
  COURSE_TYPES,
  SEMESTER_OPTIONS,
  emptyTeachingEntry,
  deriveBatchFromAcademicSession,
  normalizeCourseTypeSelection,
  validateStudentProfileFields,
  validateTeacherProfileFields,
  buildStudentPayload,
  buildTeacherPayload,
} from "../../utils/registrationProfile";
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

function teachingEntryFromStored(entry, universityOption) {
  const hydrated = hydrateRegistrationOptions({
    campus: universityOption || COMSATS_VEHARI_UNIVERSITY,
    department: entry?.department,
    degreeProgram: entry?.degreeProgram,
  });
  return {
    departmentOption: hydrated.departmentOption || entry?.department || "",
    degreeProgramOption: hydrated.degreeProgramOption || entry?.degreeProgram || "",
    semester: entry?.semester != null ? String(entry.semester) : "",
    subjectName: entry?.subjectName || "",
    courseCode: entry?.courseCode || "",
    creditHours: entry?.creditHours != null ? String(entry.creditHours) : "",
    courseType: normalizeCourseTypeSelection(entry?.courseType),
    section: entry?.section || "",
    academicYear: entry?.academicYear || "",
  };
}

function applyShareResultMessage(result, setMessage) {
  if (!result || result.mode === "cancelled" || result.toast === "none") return;
  if (result.mode === "shared") {
    setMessage("Share completed.");
    return;
  }
  if (result.message) setMessage(result.message);
}

/**
 * Shared My Profile for Admin / Teacher / Student.
 * - Admin: name, email, picture
 * - Student/Teacher: registration fields + Print / PDF / Share
 * Password changes stay in Settings only.
 */
export default function ProfilePage({ onBack }) {
  const [role, setRole] = useState("");
  const [profile, setProfile] = useState({
    name: "",
    email: "",
    profilePicture: "",
  });
  const [studentForm, setStudentForm] = useState({
    registrationNumber: "",
    universityOption: COMSATS_VEHARI_UNIVERSITY,
    departmentOption: "",
    degreeProgramOption: "",
    academicSession: "",
    currentSemester: "",
    section: "",
  });
  const [teacherForm, setTeacherForm] = useState({
    facultyEmployeeId: "",
    universityOption: COMSATS_VEHARI_UNIVERSITY,
    departmentOption: "",
    designation: "",
    contactNumber: "",
    teachingInformation: [emptyTeachingEntry()],
  });
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [pictureError, setPictureError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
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
        setProfile({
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
        });

        if (nextRole === "student") {
          const hydrated = hydrateRegistrationOptions(data || {});
          setStudentForm({
            registrationNumber: data?.registrationNumber || "",
            universityOption:
              hydrated.universityOption || COMSATS_VEHARI_UNIVERSITY,
            departmentOption: hydrated.departmentOption || "",
            degreeProgramOption: hydrated.degreeProgramOption || "",
            academicSession: data?.academicSession || "",
            currentSemester:
              data?.currentSemester != null ? String(data.currentSemester) : "",
            section: data?.section || "",
          });
        }

        if (nextRole === "teacher") {
          const hydrated = hydrateRegistrationOptions(data || {});
          const uni = hydrated.universityOption || COMSATS_VEHARI_UNIVERSITY;
          const teaching = Array.isArray(data?.teachingInformation)
            ? data.teachingInformation.map((entry) =>
                teachingEntryFromStored(entry, uni)
              )
            : [];
          setTeacherForm({
            facultyEmployeeId: data?.facultyEmployeeId || "",
            universityOption: uni,
            departmentOption: hydrated.departmentOption || "",
            designation: data?.designation || "",
            contactNumber: data?.contactNumber || "",
            teachingInformation: teaching.length
              ? teaching
              : [emptyTeachingEntry()],
          });
        }
      })
      .catch(() => {
        if (!alive) return;
        setMessage("Profile could not be loaded. Check your connection and try again.");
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

  const studentDepartments = useMemo(
    () => departmentsForUniversityOption(studentForm.universityOption),
    [studentForm.universityOption]
  );
  const studentPrograms = useMemo(
    () =>
      degreeProgramsForDepartment(
        studentForm.universityOption,
        studentForm.departmentOption
      ),
    [studentForm.universityOption, studentForm.departmentOption]
  );
  const teacherDepartments = useMemo(
    () => departmentsForUniversityOption(teacherForm.universityOption),
    [teacherForm.universityOption]
  );
  const derivedBatch = deriveBatchFromAcademicSession(studentForm.academicSession);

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
      setPictureError(sync.message || "Only JPG, JPEG, PNG and WEBP files are allowed.");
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

  const updateStudentField = (name, value) => {
    setStudentForm((prev) => {
      if (name === "universityOption") {
        return {
          ...prev,
          universityOption: value,
          departmentOption: "",
          degreeProgramOption: "",
        };
      }
      if (name === "departmentOption") {
        return {
          ...prev,
          departmentOption: value,
          degreeProgramOption: "",
        };
      }
      return { ...prev, [name]: value };
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const updateTeacherField = (name, value) => {
    setTeacherForm((prev) => {
      if (name === "universityOption") {
        return {
          ...prev,
          universityOption: value,
          departmentOption: "",
          teachingInformation: (prev.teachingInformation || []).map(() =>
            emptyTeachingEntry()
          ),
        };
      }
      if (name === "departmentOption") {
        return { ...prev, departmentOption: value };
      }
      return { ...prev, [name]: value };
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const updateTeachingEntry = (index, name, value) => {
    setTeacherForm((prev) => {
      const next = [...(prev.teachingInformation || [])];
      const current = { ...(next[index] || emptyTeachingEntry()) };
      if (name === "departmentOption") {
        current.departmentOption = value;
        current.degreeProgramOption = "";
      } else if (name === "courseType") {
        current.courseType = normalizeCourseTypeSelection(value);
      } else {
        current[name] = value;
      }
      next[index] = current;
      return { ...prev, teachingInformation: next };
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((key) => {
        if (key.startsWith(`teaching_${index}_`)) delete next[key];
      });
      delete next.teachingInformation;
      return next;
    });
  };

  const toggleCourseType = (index, type) => {
    setTeacherForm((prev) => {
      const next = [...(prev.teachingInformation || [])];
      const current = { ...(next[index] || emptyTeachingEntry()) };
      const selected = new Set(normalizeCourseTypeSelection(current.courseType));
      if (selected.has(type)) selected.delete(type);
      else selected.add(type);
      current.courseType = normalizeCourseTypeSelection([...selected]);
      next[index] = current;
      return { ...prev, teachingInformation: next };
    });
  };

  const addTeachingEntry = () => {
    setTeacherForm((prev) => ({
      ...prev,
      teachingInformation: [
        ...(prev.teachingInformation || []),
        emptyTeachingEntry(),
      ],
    }));
  };

  const removeTeachingEntry = (index) => {
    setTeacherForm((prev) => {
      const current = prev.teachingInformation || [];
      if (current.length <= 1) return prev;
      return {
        ...prev,
        teachingInformation: current.filter((_, i) => i !== index),
      };
    });
  };

  const save = async (event) => {
    event.preventDefault();
    if (!profile.name.trim() || !profile.email.trim()) return;
    try {
      setSaving(true);
      setMessage("");
      setPictureError("");
      setFieldErrors({});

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
      form.append("name", profile.name.trim());
      form.append("email", profile.email.trim());

      if (role === "student") {
        const errors = validateStudentProfileFields(studentForm);
        if (Object.keys(errors).length) {
          setFieldErrors(errors);
          setMessage("Please fix the highlighted fields.");
          return;
        }
        const payload = buildStudentPayload(studentForm);
        Object.entries(payload).forEach(([key, value]) => {
          form.append(key, value == null ? "" : String(value));
        });
      }

      if (role === "teacher") {
        const errors = validateTeacherProfileFields(teacherForm);
        if (Object.keys(errors).length) {
          setFieldErrors(errors);
          setMessage("Please fix the highlighted fields.");
          return;
        }
        const payload = buildTeacherPayload(teacherForm);
        form.append("facultyEmployeeId", payload.facultyEmployeeId);
        form.append("campus", payload.campus);
        form.append("department", payload.department);
        form.append("designation", payload.designation);
        form.append("contactNumber", payload.contactNumber);
        const teachingWithYear = payload.teachingInformation.map((entry, index) => ({
          ...entry,
          academicYear:
            teacherForm.teachingInformation?.[index]?.academicYear ||
            entry.academicYear ||
            "",
        }));
        form.append("teachingInformation", JSON.stringify(teachingWithYear));
      }

      if (file) form.append("profilePicture", file);
      const { data } = await api.put("/user/profile", form);
      localStorage.setItem("userName", data.name || profile.name);
      localStorage.setItem("userEmail", data.email || profile.email);
      if (data.profilePicture) {
        localStorage.setItem("userProfilePicture", data.profilePicture);
      }

      setProfile((prev) => ({
        ...prev,
        name: data.name || profile.name,
        email: data.email || profile.email,
        profilePicture: data.profilePicture || profile.profilePicture,
        updatedAt: data.updatedAt || Date.now(),
        registrationNumber: data.registrationNumber || prev.registrationNumber,
        facultyEmployeeId: data.facultyEmployeeId || prev.facultyEmployeeId,
        campus: data.campus || prev.campus,
        department: data.department || prev.department,
        program: data.program || prev.program,
        degreeProgram: data.degreeProgram || prev.degreeProgram,
        academicSession: data.academicSession || prev.academicSession,
        batch: data.batch || prev.batch,
        currentSemester: data.currentSemester ?? prev.currentSemester,
        section: data.section || prev.section,
        designation: data.designation || prev.designation,
        contactNumber: data.contactNumber || prev.contactNumber,
        teachingInformation: Array.isArray(data.teachingInformation)
          ? data.teachingInformation
          : prev.teachingInformation,
      }));

      if (role === "student" && data) {
        const hydrated = hydrateRegistrationOptions(data);
        setStudentForm({
          registrationNumber: data.registrationNumber || "",
          universityOption:
            hydrated.universityOption || COMSATS_VEHARI_UNIVERSITY,
          departmentOption: hydrated.departmentOption || "",
          degreeProgramOption: hydrated.degreeProgramOption || "",
          academicSession: data.academicSession || "",
          currentSemester:
            data.currentSemester != null ? String(data.currentSemester) : "",
          section: data.section || "",
        });
      }

      if (role === "teacher" && data) {
        const hydrated = hydrateRegistrationOptions(data);
        const uni = hydrated.universityOption || COMSATS_VEHARI_UNIVERSITY;
        const teaching = Array.isArray(data.teachingInformation)
          ? data.teachingInformation.map((entry) =>
              teachingEntryFromStored(entry, uni)
            )
          : [];
        setTeacherForm({
          facultyEmployeeId: data.facultyEmployeeId || "",
          universityOption: uni,
          departmentOption: hydrated.departmentOption || "",
          designation: data.designation || "",
          contactNumber: data.contactNumber || "",
          teachingInformation: teaching.length
            ? teaching
            : [emptyTeachingEntry()],
        });
      }

      setFile(null);
      window.dispatchEvent(
        new CustomEvent("quickcheck:profile-saved", { detail: data })
      );
      setMessage("Profile saved successfully.");
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Profile could not be saved."
      );
    } finally {
      setSaving(false);
    }
  };

  const exportProfile = profile;

  const runExport = async (action) => {
    if (role !== "student" && role !== "teacher") return;
    setMessage("");
    setExportBusy(action);
    try {
      const options = { pictureUrl: exportPictureUrl };
      if (role === "student") {
        if (action === "print") {
          printStudentRegistrationProfile(exportProfile, options);
          return;
        }
        if (action === "download") {
          const result = await downloadStudentRegistrationProfile(
            exportProfile,
            options
          );
          applyShareResultMessage(result, setMessage);
          return;
        }
        const result = await shareOrDownloadStudentRegistrationProfile(
          exportProfile,
          options
        );
        applyShareResultMessage(result, setMessage);
        return;
      }

      if (action === "print") {
        printTeacherRegistrationProfile(exportProfile, options);
        return;
      }
      if (action === "download") {
        const result = await downloadTeacherRegistrationProfile(
          exportProfile,
          options
        );
        applyShareResultMessage(result, setMessage);
        return;
      }
      const result = await shareOrDownloadTeacherRegistrationProfile(
        exportProfile,
        options
      );
      applyShareResultMessage(result, setMessage);
    } catch (err) {
      setMessage(err?.message || "Unable to prepare profile document.");
    } finally {
      setExportBusy("");
    }
  };

  const fieldError = (key) =>
    fieldErrors[key] ? (
      <p className="text-xs text-[var(--danger)] mt-1" role="alert">
        {fieldErrors[key]}
      </p>
    ) : null;

  return (
    <div className="max-w-3xl qc-my-profile">
      <div className="qc-page-header">
        <div>
          <h2 className="qc-page-title">My Profile</h2>
          <p className="qc-page-subtitle">
            {role === "student"
              ? "View and update your student registration profile."
              : role === "teacher"
                ? "View and update your teacher registration profile."
                : "Update your profile picture, full name, and email address."}
          </p>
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
            <button type="button" onClick={onBack} className="qc-btn qc-btn-secondary">
              <ArrowLeft size={16} aria-hidden="true" />
              Back
            </button>
          )}
        </div>
      </div>

      <div className="qc-card">
        {loading ? (
          <p className="theme-muted text-sm py-10 text-center">Loading profile…</p>
        ) : (
          <form onSubmit={save} className="space-y-6">
            <section className="qc-detail-section">
              <h3 className="qc-stat-label mb-3">Personal Information</h3>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-4">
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
                  <p className="qc-label mb-2">Profile picture</p>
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="qc-label">Full name</span>
                  <input
                    className="qc-input"
                    value={profile.name}
                    onChange={(e) =>
                      setProfile({ ...profile, name: e.target.value })
                    }
                    required
                    autoComplete="name"
                  />
                </label>
                <label className="block">
                  <span className="qc-label">Email address</span>
                  <input
                    className="qc-input"
                    type="email"
                    value={profile.email}
                    onChange={(e) =>
                      setProfile({ ...profile, email: e.target.value })
                    }
                    required
                    autoComplete="email"
                  />
                </label>
                {role === "teacher" ? (
                  <label className="block sm:col-span-2">
                    <span className="qc-label">Contact number</span>
                    <input
                      className="qc-input"
                      value={teacherForm.contactNumber}
                      onChange={(e) =>
                        updateTeacherField("contactNumber", e.target.value)
                      }
                      placeholder="03001234567"
                      autoComplete="tel"
                    />
                    {fieldError("contactNumber")}
                  </label>
                ) : null}
              </div>
            </section>

            {role === "student" ? (
              <>
                <section className="qc-detail-section">
                  <h3 className="qc-stat-label mb-3">Registration Information</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="qc-label">Registration number</span>
                      <input
                        className="qc-input"
                        value={studentForm.registrationNumber}
                        readOnly
                        aria-readonly="true"
                      />
                      <p className="theme-muted text-xs mt-1">
                        Identity field — contact an administrator to change it.
                      </p>
                    </label>
                    <label className="block">
                      <span className="qc-label">Campus</span>
                      <select
                        className="qc-input"
                        value={studentForm.universityOption}
                        onChange={(e) =>
                          updateStudentField("universityOption", e.target.value)
                        }
                      >
                        <option value="">Select campus</option>
                        {UNIVERSITY_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      {fieldError("universityOption")}
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="qc-label">Department</span>
                      <select
                        className="qc-input"
                        value={studentForm.departmentOption}
                        onChange={(e) =>
                          updateStudentField("departmentOption", e.target.value)
                        }
                        disabled={!studentForm.universityOption}
                      >
                        <option value="">Select department</option>
                        {studentDepartments.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      {fieldError("departmentOption")}
                    </label>
                  </div>
                </section>

                <section className="qc-detail-section">
                  <h3 className="qc-stat-label mb-3">Academic Information</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block sm:col-span-2">
                      <span className="qc-label">Program / Degree program</span>
                      <select
                        className="qc-input"
                        value={studentForm.degreeProgramOption}
                        onChange={(e) =>
                          updateStudentField(
                            "degreeProgramOption",
                            e.target.value
                          )
                        }
                        disabled={!studentForm.departmentOption}
                      >
                        <option value="">Select degree program</option>
                        {studentPrograms.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      {fieldError("degreeProgramOption")}
                    </label>
                    <label className="block">
                      <span className="qc-label">Academic session</span>
                      <input
                        className="qc-input"
                        value={studentForm.academicSession}
                        onChange={(e) =>
                          updateStudentField("academicSession", e.target.value)
                        }
                        placeholder="2022-2026"
                      />
                      {fieldError("academicSession")}
                    </label>
                    <label className="block">
                      <span className="qc-label">Batch</span>
                      <input
                        className="qc-input"
                        value={derivedBatch || displayOrNA(profile.batch)}
                        readOnly
                        aria-readonly="true"
                      />
                      <p className="theme-muted text-xs mt-1">
                        Derived from academic session start year.
                      </p>
                    </label>
                    <label className="block">
                      <span className="qc-label">Current semester</span>
                      <select
                        className="qc-input"
                        value={studentForm.currentSemester}
                        onChange={(e) =>
                          updateStudentField("currentSemester", e.target.value)
                        }
                      >
                        <option value="">Select semester</option>
                        {SEMESTER_OPTIONS.map((n) => (
                          <option key={n} value={String(n)}>
                            {n}
                          </option>
                        ))}
                      </select>
                      {fieldError("currentSemester")}
                    </label>
                    <label className="block">
                      <span className="qc-label">Section</span>
                      <input
                        className="qc-input"
                        value={studentForm.section}
                        onChange={(e) =>
                          updateStudentField("section", e.target.value)
                        }
                      />
                      {fieldError("section")}
                    </label>
                  </div>
                </section>
              </>
            ) : null}

            {role === "teacher" ? (
              <>
                <section className="qc-detail-section">
                  <h3 className="qc-stat-label mb-3">Employment Information</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="qc-label">Faculty / Employee ID</span>
                      <input
                        className="qc-input"
                        value={teacherForm.facultyEmployeeId}
                        readOnly
                        aria-readonly="true"
                      />
                      <p className="theme-muted text-xs mt-1">
                        Identity field — contact an administrator to change it.
                      </p>
                    </label>
                    <label className="block">
                      <span className="qc-label">Campus</span>
                      <select
                        className="qc-input"
                        value={teacherForm.universityOption}
                        onChange={(e) =>
                          updateTeacherField("universityOption", e.target.value)
                        }
                      >
                        <option value="">Select campus</option>
                        {UNIVERSITY_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      {fieldError("universityOption")}
                    </label>
                    <label className="block">
                      <span className="qc-label">Department</span>
                      <select
                        className="qc-input"
                        value={teacherForm.departmentOption}
                        onChange={(e) =>
                          updateTeacherField("departmentOption", e.target.value)
                        }
                        disabled={!teacherForm.universityOption}
                      >
                        <option value="">Select department</option>
                        {teacherDepartments.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      {fieldError("departmentOption")}
                    </label>
                    <label className="block">
                      <span className="qc-label">Designation</span>
                      <input
                        className="qc-input"
                        value={teacherForm.designation}
                        onChange={(e) =>
                          updateTeacherField("designation", e.target.value)
                        }
                      />
                      {fieldError("designation")}
                    </label>
                  </div>
                </section>

                <section className="qc-detail-section">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="qc-stat-label mb-0">Teaching Information</h3>
                    <button
                      type="button"
                      className="qc-btn qc-btn-secondary"
                      onClick={addTeachingEntry}
                    >
                      <Plus size={16} aria-hidden="true" />
                      Add entry
                    </button>
                  </div>
                  {fieldError("teachingInformation")}
                  <div className="space-y-4">
                    {(teacherForm.teachingInformation || []).map((entry, index) => {
                      const programs = degreeProgramsForDepartment(
                        teacherForm.universityOption,
                        entry.departmentOption
                      );
                      return (
                        <div
                          key={`teaching-${index}`}
                          className="rounded-lg border px-3 py-3"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <p className="font-semibold text-sm">
                              Entry {index + 1}
                            </p>
                            {(teacherForm.teachingInformation || []).length >
                            1 ? (
                              <button
                                type="button"
                                className="qc-btn qc-btn-ghost"
                                onClick={() => removeTeachingEntry(index)}
                                aria-label={`Remove teaching entry ${index + 1}`}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                                Remove
                              </button>
                            ) : null}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="block">
                              <span className="qc-label">Department</span>
                              <select
                                className="qc-input"
                                value={entry.departmentOption}
                                onChange={(e) =>
                                  updateTeachingEntry(
                                    index,
                                    "departmentOption",
                                    e.target.value
                                  )
                                }
                              >
                                <option value="">Select department</option>
                                {teacherDepartments.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                              {fieldError(`teaching_${index}_departmentOption`)}
                            </label>
                            <label className="block">
                              <span className="qc-label">Degree program</span>
                              <select
                                className="qc-input"
                                value={entry.degreeProgramOption}
                                onChange={(e) =>
                                  updateTeachingEntry(
                                    index,
                                    "degreeProgramOption",
                                    e.target.value
                                  )
                                }
                                disabled={!entry.departmentOption}
                              >
                                <option value="">Select degree program</option>
                                {programs.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                              {fieldError(
                                `teaching_${index}_degreeProgramOption`
                              )}
                            </label>
                            <label className="block">
                              <span className="qc-label">Semester</span>
                              <select
                                className="qc-input"
                                value={entry.semester}
                                onChange={(e) =>
                                  updateTeachingEntry(
                                    index,
                                    "semester",
                                    e.target.value
                                  )
                                }
                              >
                                <option value="">Select semester</option>
                                {SEMESTER_OPTIONS.map((n) => (
                                  <option key={n} value={String(n)}>
                                    {n}
                                  </option>
                                ))}
                              </select>
                              {fieldError(`teaching_${index}_semester`)}
                            </label>
                            <label className="block">
                              <span className="qc-label">Subject name</span>
                              <input
                                className="qc-input"
                                value={entry.subjectName}
                                onChange={(e) =>
                                  updateTeachingEntry(
                                    index,
                                    "subjectName",
                                    e.target.value
                                  )
                                }
                              />
                              {fieldError(`teaching_${index}_subjectName`)}
                            </label>
                            <label className="block">
                              <span className="qc-label">Course code</span>
                              <input
                                className="qc-input"
                                value={entry.courseCode}
                                onChange={(e) =>
                                  updateTeachingEntry(
                                    index,
                                    "courseCode",
                                    e.target.value
                                  )
                                }
                              />
                              {fieldError(`teaching_${index}_courseCode`)}
                            </label>
                            <label className="block">
                              <span className="qc-label">Credit hours</span>
                              <input
                                className="qc-input"
                                value={entry.creditHours}
                                onChange={(e) =>
                                  updateTeachingEntry(
                                    index,
                                    "creditHours",
                                    e.target.value
                                  )
                                }
                              />
                              {fieldError(`teaching_${index}_creditHours`)}
                            </label>
                            <div className="block sm:col-span-2">
                              <span className="qc-label">Course type</span>
                              <div className="flex flex-wrap gap-3 mt-1">
                                {COURSE_TYPES.map((type) => (
                                  <label
                                    key={type}
                                    className="inline-flex items-center gap-2 text-sm"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={normalizeCourseTypeSelection(
                                        entry.courseType
                                      ).includes(type)}
                                      onChange={() =>
                                        toggleCourseType(index, type)
                                      }
                                    />
                                    {type}
                                  </label>
                                ))}
                              </div>
                              {fieldError(`teaching_${index}_courseType`)}
                            </div>
                            <label className="block">
                              <span className="qc-label">Section</span>
                              <input
                                className="qc-input"
                                value={entry.section}
                                onChange={(e) =>
                                  updateTeachingEntry(
                                    index,
                                    "section",
                                    e.target.value
                                  )
                                }
                              />
                              {fieldError(`teaching_${index}_section`)}
                            </label>
                            <label className="block">
                              <span className="qc-label">Academic year</span>
                              <input
                                className="qc-input"
                                value={displayOrNA(entry.academicYear)}
                                readOnly
                                aria-readonly="true"
                              />
                            </label>
                          </div>
                          {fieldError(`teaching_${index}_duplicate`)}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            ) : null}

            {message && (
              <p
                className={`text-sm font-medium ${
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
            )}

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
                  Save Profile
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
