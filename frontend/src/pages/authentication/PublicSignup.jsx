import { Children, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Camera, ChevronDown, Eye, EyeOff, Plus, Trash2, UserCircle } from "lucide-react";
import InputField from "../../components/ui/InputField";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import {
  emailValidationMessage,
  passwordValidationMessage,
  confirmPasswordMessage,
  PASSWORD_HINT,
} from "../../utils/validators";
import { getApiBaseUrl } from "../../utils/apiBase";
import {
  COMSATS_VEHARI_UNIVERSITY,
  COURSE_TYPES,
  OTHER_DEPARTMENT,
  OTHER_DEGREE_PROGRAM,
  OTHER_UNIVERSITY,
  SEMESTER_OPTIONS,
  UNIVERSITY_OPTIONS,
  buildStudentPayload,
  buildTeacherPayload,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  deriveBatchFromAcademicSession,
  emptyTeachingEntry,
  emptyUniversityFields,
  hydrateRegistrationOptions,
  validateStudentProfileFields,
  validateTeacherProfileFields,
} from "../../utils/registrationProfile";
import {
  PROFILE_PICTURE_ACCEPT,
  stashDeferredProfilePicture,
  validateProfilePictureFile,
} from "../../utils/deferredProfilePicture";

function normalizeSignupRole(value) {
  const role = String(value || "").trim().toLowerCase();
  return role === "teacher" || role === "student" ? role : "";
}

/** Conflict codes that replace the registration form with a status panel. */
const BLOCKING_STATUS_CODES = new Set([
  "PENDING_VERIFICATION",
  "PENDING_APPROVAL",
  "ALREADY_REGISTERED",
  "REGISTRATION_PERMANENTLY_REJECTED",
]);

const EMPTY_STUDENT_FIELDS = {
  registrationNumber: "",
  ...emptyUniversityFields(),
  academicSession: "",
  currentSemester: "",
  section: "",
};

const EMPTY_TEACHER_FIELDS = {
  facultyEmployeeId: "",
  ...emptyUniversityFields(),
  designation: "",
  contactNumber: "",
  teachingInformation: [emptyTeachingEntry()],
};

function buildInitialForm(role) {
  const base = {
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    role,
  };
  if (role === "teacher") {
    return {
      ...base,
      ...EMPTY_STUDENT_FIELDS,
      ...EMPTY_TEACHER_FIELDS,
      ...emptyUniversityFields(),
      teachingInformation: [emptyTeachingEntry()],
    };
  }
  return {
    ...base,
    ...EMPTY_TEACHER_FIELDS,
    ...EMPTY_STUDENT_FIELDS,
    ...emptyUniversityFields(),
    teachingInformation: [emptyTeachingEntry()],
  };
}

function resetDependentUniversityFields() {
  return {
    universityName: "",
    departmentOption: "",
    departmentName: "",
    degreeProgramOption: "",
    degreeProgramName: "",
  };
}

function resetDependentDepartmentFields() {
  return {
    departmentName: "",
    degreeProgramOption: "",
    degreeProgramName: "",
  };
}

function resetDependentDegreeFields() {
  return {
    degreeProgramName: "",
  };
}

function messageForSignupConflict(data) {
  const code = data?.code;
  if (code === "EMAIL_NOT_CONFIGURED" || code === "EMAIL_UNAVAILABLE") {
    return (
      data.message ||
      "Registration email verification is temporarily unavailable. Please try again later."
    );
  }
  if (code === "VERIFICATION_EMAIL_FAILED" || code === "EMAIL_PROVIDER_ERROR") {
    return (
      data.message ||
      "Your registration was saved, but the verification email could not be sent. Use Resend verification later or contact an administrator."
    );
  }
  if (code === "PENDING_VERIFICATION") {
    return (
      data.message ||
      "A registration with this email is awaiting email verification. Use Resend Verification Email if you did not receive the link."
    );
  }
  if (code === "PENDING_APPROVAL") {
    return (
      data.message ||
      "A registration with this email is awaiting administrator approval."
    );
  }
  if (code === "ALREADY_REGISTERED") {
    return data.message || "Email already registered.";
  }
  if (code === "REGISTRATION_PERMANENTLY_REJECTED") {
    return (
      data.message ||
      "Reapplication is unavailable for this registration. Contact an administrator if you need help."
    );
  }
  if (code === "EMAIL_IN_USE") {
    return data.message || "Email already registered.";
  }
  if (
    code === "REGISTRATION_NUMBER_IN_USE" ||
    code === "FACULTY_ID_IN_USE" ||
    code === "DEPARTMENT_CAMPUS_MISMATCH" ||
    code === "TEACHING_REQUIRED" ||
    code === "TEACHING_DUPLICATE" ||
    code === "PROFILE_INVALID" ||
    code === "ROLE_FIELD_MISMATCH"
  ) {
    return data.message || "Please correct the registration details and try again.";
  }
  if (code === "PASSWORD_MISMATCH" || code === "PASSWORD_CONFIRM_REQUIRED") {
    return data.message || "Passwords do not match.";
  }
  if (code === "ADMIN_ROLE_FORBIDDEN" || code === "INVALID_ROLE") {
    return (
      data.message ||
      "Only Teacher or Student registration requests are accepted."
    );
  }
  if (code === "ACCOUNT_EMAIL_REQUIRED" || code === "NOT_FOUND") {
    return (
      data.message ||
      "Could not locate your declined registration. Start again using your original registered email, then resubmit."
    );
  }
  return data?.message || "Unable to submit registration request.";
}

function fieldErrorClass(hasError) {
  return hasError ? "qc-field-error" : "";
}

function StatusPanel({ title, children, tone = "info" }) {
  const toneClass =
    tone === "danger"
      ? "border-rose-500/30 bg-rose-500/10"
      : tone === "warning"
        ? "border-amber-500/30 bg-amber-500/10"
        : "border-sky-500/30 bg-sky-500/10";
  const titleClass =
    tone === "danger"
      ? "text-rose-300"
      : tone === "warning"
        ? "text-amber-300"
        : "text-sky-300";

  return (
    <div
      className={`rounded-xl border px-4 py-3 space-y-2 ${toneClass}`}
      role="status"
      aria-label={title}
    >
      <p className={`text-sm font-bold tracking-wide uppercase ${titleClass}`}>
        {title}
      </p>
      {children}
    </div>
  );
}

function FieldLabel({ htmlFor, children, required = false }) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-1"
    >
      {children}
      {required ? " *" : ""}
    </label>
  );
}

function parseSelectOptions(children) {
  return Children.toArray(children)
    .filter((child) => child && typeof child === "object" && "props" in child)
    .map((child) => ({
      value: child.props.value == null ? "" : String(child.props.value),
      label: child.props.children,
      disabled: Boolean(child.props.disabled),
    }));
}

/** Custom select: always opens downward with a visible chevron; not clipped by the card. */
function SelectField({
  id,
  name,
  value,
  onChange,
  children,
  disabled = false,
  hasError = false,
  selectKey,
}) {
  const options = useMemo(() => parseSelectOptions(children), [children]);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const listId = `${id || name || "select"}-listbox`;
  const selected =
    options.find((opt) => opt.value === String(value ?? "")) || options[0] || null;

  useEffect(() => {
    setOpen(false);
  }, [selectKey, disabled]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const emitChange = (nextValue) => {
    if (disabled) return;
    onChange?.({
      target: { name, value: nextValue },
      currentTarget: { name, value: nextValue },
    });
    setOpen(false);
  };

  return (
    <div
      key={selectKey}
      className={`qc-select ${open ? "is-open" : ""} ${disabled ? "is-disabled" : ""}`}
      ref={rootRef}
    >
      <button
        type="button"
        id={id || name}
        name={name}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={`qc-field qc-field-select qc-select-trigger ${hasError ? "qc-field--invalid" : ""}`}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
      >
        <span className={`qc-select-value ${selected?.value ? "" : "is-placeholder"}`}>
          {selected?.label || "Select"}
        </span>
        <ChevronDown size={16} className="qc-select-chevron" aria-hidden="true" />
      </button>
      {open && !disabled ? (
        <ul
          id={listId}
          className="qc-select-menu"
          role="listbox"
          aria-labelledby={id || name}
        >
          {options.map((opt) => (
            <li key={`${name}-${opt.value || "empty"}`}>
              <button
                type="button"
                role="option"
                aria-selected={String(value ?? "") === opt.value}
                disabled={opt.disabled}
                className={`qc-select-option ${
                  String(value ?? "") === opt.value ? "is-selected" : ""
                }`}
                onClick={() => emitChange(opt.value)}
              >
                {opt.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {/* Keep native select for progressive enhancement / form semantics without UI */}
      <select
        name={name}
        value={value}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="qc-select-native-mirror"
        onChange={onChange}
      >
        {children}
      </select>
    </div>
  );
}

function FormField({ className = "", children }) {
  return <div className={`qc-auth-field ${className}`.trim()}>{children}</div>;
}

function ProfilePicturePicker({
  previewUrl,
  fileName,
  error,
  onSelect,
  onClear,
}) {
  return (
    <div className={`qc-profile-picture-corner ${fieldErrorClass(Boolean(error))}`}>
      <div className="qc-profile-picture-preview qc-profile-picture-preview--circle">
        {previewUrl ? (
          <img src={previewUrl} alt="Selected profile preview" />
        ) : (
          <UserCircle size={28} className="text-sky-400" aria-hidden="true" />
        )}
      </div>
      <div className="qc-profile-picture-actions">
        <p className="qc-profile-picture-title">Profile Picture</p>
        <div className="qc-profile-picture-buttons">
          <label className="qc-profile-picture-choose">
            <Camera size={14} />
            {fileName ? "Change Image" : "Choose Image"}
            <input
              id="profilePicture"
              name="profilePicture"
              type="file"
              accept={PROFILE_PICTURE_ACCEPT}
              hidden
              onChange={(e) => onSelect(e.target.files?.[0] || null)}
            />
          </label>
          {fileName ? (
            <button type="button" className="qc-profile-picture-clear" onClick={onClear}>
              Remove
            </button>
          ) : null}
        </div>
        {error ? (
          <p className="qc-field-error-text" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function teachingEntryFromStored(entry, universityOption) {
  const hydrated = hydrateRegistrationOptions({
    campus:
      universityOption === OTHER_UNIVERSITY
        ? "Other"
        : universityOption || entry?.campus || "",
    department: entry?.department || "",
    degreeProgram: entry?.degreeProgram || "",
  });
  // For COMSATS, hydrate from department/program only.
  const fromDept = hydrateRegistrationOptions({
    campus: universityOption || COMSATS_VEHARI_UNIVERSITY,
    department: entry?.department || "",
    degreeProgram: entry?.degreeProgram || "",
  });
  const options =
    universityOption === OTHER_UNIVERSITY
      ? {
          departmentOption: OTHER_DEPARTMENT,
          departmentName: entry?.department || "",
          degreeProgramOption: OTHER_DEGREE_PROGRAM,
          degreeProgramName: entry?.degreeProgram || "",
        }
      : {
          departmentOption: fromDept.departmentOption,
          departmentName: fromDept.departmentName,
          degreeProgramOption: fromDept.degreeProgramOption,
          degreeProgramName: fromDept.degreeProgramName,
        };
  void hydrated;
  return {
    ...emptyTeachingEntry(),
    ...options,
    semester: entry?.semester != null ? String(entry.semester) : "",
    subjectName: entry?.subjectName || "",
    courseCode: entry?.courseCode || "",
    creditHours: entry?.creditHours != null ? String(entry.creditHours) : "",
    courseType: entry?.courseType || "",
    section: entry?.section || "",
  };
}

function profileFromReapplication(info, role) {
  const uni = hydrateRegistrationOptions({
    campus: info?.campus || "",
    department: info?.department || "",
    degreeProgram: info?.degreeProgram || info?.program || "",
  });

  const teaching = Array.isArray(info?.teachingInformation)
    ? info.teachingInformation.map((entry) =>
        teachingEntryFromStored(entry, uni.universityOption)
      )
    : [emptyTeachingEntry()];

  if (role === "teacher") {
    return {
      ...EMPTY_STUDENT_FIELDS,
      facultyEmployeeId: info?.facultyEmployeeId || "",
      universityOption: uni.universityOption,
      universityName: uni.universityName,
      departmentOption: uni.departmentOption,
      departmentName: uni.departmentName,
      degreeProgramOption: "",
      degreeProgramName: "",
      designation: info?.designation || "",
      contactNumber: info?.contactNumber || "",
      teachingInformation: teaching.length ? teaching : [emptyTeachingEntry()],
    };
  }

  return {
    ...EMPTY_TEACHER_FIELDS,
    registrationNumber: info?.registrationNumber || "",
    universityOption: uni.universityOption,
    universityName: uni.universityName,
    departmentOption: uni.departmentOption,
    departmentName: uni.departmentName,
    degreeProgramOption: uni.degreeProgramOption,
    degreeProgramName: uni.degreeProgramName,
    academicSession: info?.academicSession || "",
    currentSemester:
      info?.currentSemester != null && info.currentSemester !== ""
        ? String(info.currentSemester)
        : "",
    section: info?.section || "",
    teachingInformation: [emptyTeachingEntry()],
  };
}

export default function PublicSignup() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const submitLock = useRef(false);

  const routeRole = useMemo(() => {
    return (
      normalizeSignupRole(searchParams.get("role")) ||
      normalizeSignupRole(location.state?.role) ||
      ""
    );
  }, [searchParams, location.state]);

  const [form, setForm] = useState(() => buildInitialForm(routeRole));
  const [fieldErrors, setFieldErrors] = useState({});
  const [msg, setMsg] = useState("");
  const [success, setSuccess] = useState(false);
  const [emailSent, setEmailSent] = useState(true);
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [conflictCode, setConflictCode] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reapplication, setReapplication] = useState(null);
  const [reapplyMode, setReapplyMode] = useState(false);
  const [resubmitted, setResubmitted] = useState(false);
  const [showReapplyForm, setShowReapplyForm] = useState(false);
  const [lockedAccountEmail, setLockedAccountEmail] = useState("");
  const [lockedAccountId, setLockedAccountId] = useState("");
  const [profilePictureFile, setProfilePictureFile] = useState(null);
  const [profilePicturePreview, setProfilePicturePreview] = useState("");
  const [profilePictureError, setProfilePictureError] = useState("");

  useEffect(() => {
    if (!profilePictureFile) {
      setProfilePicturePreview("");
      return undefined;
    }
    const url = URL.createObjectURL(profilePictureFile);
    setProfilePicturePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [profilePictureFile]);

  const handleProfilePictureSelect = (file) => {
    if (!file) {
      setProfilePictureFile(null);
      setProfilePictureError("");
      return;
    }
    const check = validateProfilePictureFile(file);
    if (!check.ok) {
      setProfilePictureFile(null);
      setProfilePictureError(check.message);
      return;
    }
    setProfilePictureError("");
    setProfilePictureFile(check.file);
  };

  // Keep form role locked to the route role for fresh signup (no on-form role toggle).
  useEffect(() => {
    if (reapplyMode || success || resubmitted) return;
    if (!routeRole) return;
    setForm((prev) => {
      if (prev.role === routeRole) return prev;
      setProfilePictureFile(null);
      setProfilePictureError("");
      return {
        ...buildInitialForm(routeRole),
        name: prev.name,
        email: prev.email,
        password: prev.password,
        confirmPassword: prev.confirmPassword,
      };
    });
  }, [routeRole, reapplyMode, success, resubmitted]);

  const departmentOptions = useMemo(
    () => departmentsForUniversityOption(form.universityOption),
    [form.universityOption]
  );
  const degreeProgramOptions = useMemo(
    () =>
      degreeProgramsForDepartment(
        form.universityOption,
        form.departmentOption
      ),
    [form.universityOption, form.departmentOption]
  );
  const derivedBatch = deriveBatchFromAcademicSession(form.academicSession);
  const activeRole = normalizeSignupRole(form.role);
  const roleTitle =
    activeRole === "teacher" ? "Teacher Registration" : "Student Registration";

  const clearBlockingStatus = () => {
    if (BLOCKING_STATUS_CODES.has(conflictCode)) {
      setConflictCode("");
      setMsg("");
    }
  };

  const clearFieldError = (name) => {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;

    if (name === "universityOption") {
      setForm((prev) => ({
        ...prev,
        universityOption: value,
        ...resetDependentUniversityFields(),
        teachingInformation: (prev.teachingInformation || []).map(() =>
          emptyTeachingEntry()
        ),
      }));
      clearFieldError("universityOption");
      clearFieldError("universityName");
      clearFieldError("departmentOption");
      clearFieldError("departmentName");
      clearFieldError("degreeProgramOption");
      clearFieldError("degreeProgramName");
      clearBlockingStatus();
      return;
    }

    if (name === "departmentOption") {
      setForm((prev) => ({
        ...prev,
        departmentOption: value,
        ...resetDependentDepartmentFields(),
        departmentName:
          value === OTHER_DEPARTMENT ? prev.departmentName : "",
      }));
      clearFieldError("departmentOption");
      clearFieldError("departmentName");
      clearFieldError("degreeProgramOption");
      clearFieldError("degreeProgramName");
      return;
    }

    if (name === "degreeProgramOption") {
      setForm((prev) => ({
        ...prev,
        degreeProgramOption: value,
        ...resetDependentDegreeFields(),
        degreeProgramName:
          value === OTHER_DEGREE_PROGRAM ? prev.degreeProgramName : "",
      }));
      clearFieldError("degreeProgramOption");
      clearFieldError("degreeProgramName");
      return;
    }

    setForm((prev) => ({ ...prev, [name]: value }));
    clearFieldError(name);
    if (name === "email" || name === "name") {
      clearBlockingStatus();
    }
  };

  const handleTeachingChange = (index, field, value) => {
    setForm((prev) => {
      const next = [...(prev.teachingInformation || [])];
      const current = { ...next[index] };
      if (field === "departmentOption") {
        next[index] = {
          ...current,
          departmentOption: value,
          departmentName:
            value === OTHER_DEPARTMENT ? current.departmentName : "",
          degreeProgramOption: "",
          degreeProgramName: "",
        };
      } else if (field === "degreeProgramOption") {
        next[index] = {
          ...current,
          degreeProgramOption: value,
          degreeProgramName:
            value === OTHER_DEGREE_PROGRAM ? current.degreeProgramName : "",
        };
      } else {
        next[index] = { ...current, [field]: value };
      }
      return { ...prev, teachingInformation: next };
    });
    clearFieldError(`teaching_${index}_${field}`);
    clearFieldError(`teaching_${index}_departmentName`);
    clearFieldError(`teaching_${index}_degreeProgramName`);
    clearFieldError(`teaching_${index}_duplicate`);
    clearFieldError("teachingInformation");
  };

  const addTeachingEntry = () => {
    setForm((prev) => ({
      ...prev,
      teachingInformation: [
        ...(prev.teachingInformation || []),
        emptyTeachingEntry(),
      ],
    }));
  };

  const removeTeachingEntry = (index) => {
    setForm((prev) => {
      const current = prev.teachingInformation || [];
      if (current.length <= 1) return prev;
      return {
        ...prev,
        teachingInformation: current.filter((_, i) => i !== index),
      };
    });
  };

  const validateFields = () => {
    const next = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      next.name = "Full name is required (at least 2 characters).";
    }
    const emailMessage = emailValidationMessage(form.email);
    if (emailMessage) next.email = emailMessage;
    const passwordMessage = passwordValidationMessage(form.password);
    if (passwordMessage) next.password = passwordMessage;
    const confirmMessage = confirmPasswordMessage(
      form.password,
      form.confirmPassword
    );
    if (confirmMessage) next.confirmPassword = confirmMessage;
    if (activeRole !== "teacher" && activeRole !== "student") {
      next.role = "Select Teacher or Student from the login screen.";
    }

    if (activeRole === "student") {
      Object.assign(next, validateStudentProfileFields(form));
    } else if (activeRole === "teacher") {
      Object.assign(next, validateTeacherProfileFields(form));
    }

    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const enterReapplyMode = (info) => {
    const originalEmail = typeof info?.email === "string" ? info.email.trim() : "";
    const originalId =
      info?.accountId != null && String(info.accountId).trim() !== ""
        ? String(info.accountId).trim()
        : "";
    const role =
      info?.role === "teacher" || info?.role === "student" ? info.role : "student";
    setReapplication(info);
    setLockedAccountEmail(originalEmail);
    setLockedAccountId(originalId);
    setReapplyMode(true);
    setShowReapplyForm(false);
    setForm((prev) => ({
      ...prev,
      name: info?.name || prev.name,
      email: originalEmail || prev.email,
      role,
      password: "",
      confirmPassword: "",
      ...profileFromReapplication(info, role),
    }));
    setMsg("");
    setConflictCode("REAPPLICATION_AVAILABLE");
    setFieldErrors({});
  };

  const resetToFreshSignup = () => {
    setConflictCode("");
    setMsg("");
    setReapplyMode(false);
    setReapplication(null);
    setLockedAccountEmail("");
    setLockedAccountId("");
    setShowReapplyForm(false);
    setFieldErrors({});
    submitLock.current = false;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLock.current || submitting || success || resubmitted) return;
    if (BLOCKING_STATUS_CODES.has(conflictCode)) return;
    setMsg("");
    setConflictCode("");

    if (!validateFields()) return;

    submitLock.current = true;
    setSubmitting(true);
    let created = false;
    try {
      const endpoint = reapplyMode ? "/auth/reapply" : "/auth/register-request";
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
        role: activeRole,
        ...(activeRole === "student"
          ? buildStudentPayload(form)
          : buildTeacherPayload(form)),
      };
      if (reapplyMode) {
        payload.accountEmail =
          lockedAccountEmail || reapplication?.email || "";
        if (lockedAccountId || reapplication?.accountId) {
          payload.accountId = lockedAccountId || reapplication.accountId;
        }
      }

      const res = await fetch(`${getApiBaseUrl()}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }

      if (!res.ok) {
        if (data.code === "REAPPLICATION_AVAILABLE" && data.reapplication) {
          enterReapplyMode(data.reapplication);
          return;
        }
        setConflictCode(data.code || "");
        return setMsg(messageForSignupConflict(data));
      }

      created = true;
      const submitted = form.email.trim();
      setSubmittedEmail(submitted);
      setEmailSent(data.verificationEmailSent !== false);
      setMsg("");
      if (profilePictureFile) {
        await stashDeferredProfilePicture(submitted, profilePictureFile);
      }

      if (reapplyMode) {
        setResubmitted(true);
        setSuccess(false);
      } else {
        setSuccess(true);
      }
    } catch {
      setMsg("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
      if (!created) submitLock.current = false;
    }
  };

  const showDeclinePanel =
    reapplyMode && reapplication && !showReapplyForm && !success && !resubmitted;
  const showBlockingStatusPanel =
    !success &&
    !resubmitted &&
    !reapplyMode &&
    BLOCKING_STATUS_CODES.has(conflictCode);
  const statusEmail = form.email.trim() || submittedEmail;

  // Role must come from login role selection (query/state) unless already in reapply/status UI.
  const roleGateAllows =
    Boolean(routeRole) ||
    reapplyMode ||
    success ||
    resubmitted ||
    showBlockingStatusPanel ||
    conflictCode === "REAPPLICATION_AVAILABLE";

  if (!roleGateAllows) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="qc-auth-shell qc-auth-shell--signup">
      <div className="qc-auth-card qc-auth-card--signup-wide">
        <div className="text-center mb-3">
          <p className="qc-auth-brand">QuickCheck Hub</p>
          <h1 className="qc-auth-title">
            {reapplyMode
              ? "Resubmit Registration"
              : showBlockingStatusPanel
                ? "Registration Status"
                : roleTitle}
          </h1>
          <p className="qc-auth-subtitle">
            {reapplyMode
              ? "Correct your information and request approval again"
              : showBlockingStatusPanel
                ? "Review your registration status"
                : "Verify your email, then wait for Admin approval"}
          </p>
        </div>

        {msg && !showBlockingStatusPanel && <Alert message={msg} />}

        {resubmitted ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--text)] text-center font-semibold">
              Your application has been resubmitted successfully. It is now
              pending administrator review.
            </p>
            {emailSent ? (
              <p className="text-sm text-[var(--text-faint)] text-center">
                A verification link was sent to{" "}
                <span className="text-sky-400 break-words">{submittedEmail}</span>.
                Verify your email, then wait for Admin approval before signing
                in.
              </p>
            ) : (
              <p className="text-sm text-[var(--text-faint)] text-center">
                Your resubmission for{" "}
                <span className="text-sky-400 break-words">{submittedEmail}</span>{" "}
                was saved, but the verification email could not be sent. Use
                Resend Verification Email when email delivery is available.
              </p>
            )}
            <Button
              text="Resend Verification Email"
              type="button"
              onClick={() =>
                navigate(
                  `/verify-email?email=${encodeURIComponent(submittedEmail)}`
                )
              }
              aria-label="Resend verification email"
            />
            <Button
              text="Back to Login"
              type="button"
              onClick={() => navigate("/login")}
            />
          </div>
        ) : success ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--text)] text-center font-semibold">
              Account created successfully.
            </p>
            {emailSent ? (
              <p className="text-sm text-[var(--text-faint)] text-center">
                Verify your email at{" "}
                <span className="text-sky-400 break-words">{submittedEmail}</span>
                , then wait for Admin approval.
              </p>
            ) : (
              <p className="text-sm text-[var(--text-faint)] text-center">
                Your registration for{" "}
                <span className="text-sky-400 break-words">{submittedEmail}</span>{" "}
                was saved, but the verification email could not be sent. Use
                Resend Verification Email when email delivery is available, or
                contact an administrator.
              </p>
            )}
            <Button
              text="Resend Verification Email"
              type="button"
              onClick={() =>
                navigate(
                  `/verify-email?email=${encodeURIComponent(submittedEmail)}`
                )
              }
              aria-label="Resend verification email"
            />
            <Button
              text="Back to Login"
              type="button"
              onClick={() => navigate("/login")}
            />
          </div>
        ) : showDeclinePanel ? (
          <div className="space-y-4">
            <StatusPanel title="Registration Request Declined" tone="danger">
              <p className="text-sm text-[var(--text-faint)]">
                Your previous application was declined. You can review your
                information, make the necessary corrections, and submit a new
                request for approval.
              </p>
              {reapplication.rejectionReason ? (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-1">
                    Previous rejection reason
                  </p>
                  <p className="text-sm text-[var(--text)] whitespace-pre-wrap">
                    {reapplication.rejectionReason}
                  </p>
                </div>
              ) : null}
              <dl className="grid grid-cols-1 gap-1.5 text-sm">
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                    Registered email
                  </dt>
                  <dd className="text-sky-400 break-words">
                    {lockedAccountEmail || reapplication.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                    Requested role
                  </dt>
                  <dd className="uppercase tracking-wide text-[var(--text)] font-semibold">
                    {reapplication.role}
                  </dd>
                </div>
              </dl>
            </StatusPanel>

            <Button
              text="Resubmit Registration Request"
              type="button"
              onClick={() => setShowReapplyForm(true)}
              aria-label="Resubmit registration request"
            />
            <Button
              text="Back to Login"
              type="button"
              onClick={() => navigate("/login")}
            />
          </div>
        ) : showBlockingStatusPanel ? (
          <div className="space-y-4" data-signup-status={conflictCode}>
            {conflictCode === "PENDING_VERIFICATION" && (
              <StatusPanel title="Email Verification Required" tone="warning">
                <p className="text-sm text-[var(--text-faint)]">
                  A registration with this email is awaiting email verification.
                  Use Resend Verification Email if you did not receive the link.
                  You cannot submit another registration request for this email.
                </p>
                {statusEmail ? (
                  <p className="text-sm">
                    <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500 block mb-1">
                      Registered email
                    </span>
                    <span className="text-sky-400 break-words">{statusEmail}</span>
                  </p>
                ) : null}
              </StatusPanel>
            )}

            {conflictCode === "PENDING_APPROVAL" && (
              <StatusPanel title="Awaiting Administrator Approval" tone="info">
                <p className="text-sm text-[var(--text-faint)]">
                  A registration with this email is awaiting administrator
                  approval. You will be notified when a decision is made. Do not
                  submit another registration request.
                </p>
                {statusEmail ? (
                  <p className="text-sm">
                    <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500 block mb-1">
                      Registered email
                    </span>
                    <span className="text-sky-400 break-words">{statusEmail}</span>
                  </p>
                ) : null}
              </StatusPanel>
            )}

            {conflictCode === "ALREADY_REGISTERED" && (
              <StatusPanel title="Account Already Exists" tone="info">
                <p className="text-sm text-[var(--text-faint)]">
                  Email already registered.
                </p>
              </StatusPanel>
            )}

            {conflictCode === "REGISTRATION_PERMANENTLY_REJECTED" && (
              <StatusPanel title="Reapplication Unavailable" tone="danger">
                <p className="text-sm text-[var(--text-faint)]">
                  Reapplication is unavailable for this registration. Contact an
                  administrator if you need help.
                </p>
              </StatusPanel>
            )}

            {conflictCode === "PENDING_VERIFICATION" && (
              <Button
                text="Resend Verification Email"
                type="button"
                onClick={() =>
                  navigate(
                    `/verify-email?email=${encodeURIComponent(statusEmail)}`
                  )
                }
                aria-label="Resend verification email"
              />
            )}

            {(conflictCode === "ALREADY_REGISTERED" ||
              conflictCode === "PENDING_APPROVAL" ||
              conflictCode === "REGISTRATION_PERMANENTLY_REJECTED" ||
              conflictCode === "PENDING_VERIFICATION") && (
              <Button
                text="Back to Login"
                type="button"
                onClick={() => navigate("/login")}
              />
            )}

            <button
              type="button"
              className="w-full text-center text-[11px] font-bold uppercase tracking-[0.2em] text-sky-400 hover:underline"
              onClick={resetToFreshSignup}
            >
              Try a different email
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="qc-auth-form qc-auth-form--signup"
          >
            {reapplyMode && reapplication?.rejectionReason && (
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/8 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">
                  Previous rejection reason
                </p>
                <p className="text-sm text-[var(--text)] whitespace-pre-wrap">
                  {reapplication.rejectionReason}
                </p>
              </div>
            )}

            <section className="qc-auth-section qc-auth-section--first" aria-label="Account details">
              <div className="qc-auth-account-header">
                <div className="qc-auth-account-header__text">
                  <p className="qc-auth-section-title">Account Details</p>
                  <p className="text-[11px] text-[var(--text-faint)]">
                    Registering as{" "}
                    <span className="text-sky-400 font-semibold uppercase tracking-wide">
                      {activeRole}
                    </span>
                    {" · "}
                    <button
                      type="button"
                      className="text-sky-400 hover:underline font-bold uppercase tracking-wider"
                      onClick={() => navigate("/login")}
                    >
                      Change role
                    </button>
                  </p>
                </div>
                <ProfilePicturePicker
                  previewUrl={profilePicturePreview}
                  fileName={profilePictureFile?.name || ""}
                  error={profilePictureError}
                  onSelect={handleProfilePictureSelect}
                  onClear={() => handleProfilePictureSelect(null)}
                />
              </div>
              {fieldErrors.role && (
                <p className="qc-field-error-text" role="alert">
                  {fieldErrors.role}
                </p>
              )}
              <div className="qc-auth-grid">
                <FormField className={fieldErrorClass(Boolean(fieldErrors.name))}>
                  <FieldLabel htmlFor="name" required>
                    Full Name
                  </FieldLabel>
                  <InputField
                    name="name"
                    type="text"
                    placeholder="FULL NAME *"
                    value={form.name}
                    onChange={handleChange}
                    autoComplete="name"
                  />
                  {fieldErrors.name && (
                    <p className="qc-field-error-text" role="alert">
                      {fieldErrors.name}
                    </p>
                  )}
                </FormField>

                <FormField className={fieldErrorClass(Boolean(fieldErrors.email))}>
                  <FieldLabel htmlFor="email" required>
                    Email Address
                  </FieldLabel>
                  <InputField
                    name="email"
                    type="email"
                    placeholder="EMAIL ADDRESS *"
                    value={form.email}
                    onChange={handleChange}
                    autoComplete="email"
                  />
                  {fieldErrors.email && (
                    <p className="qc-field-error-text" role="alert">
                      {fieldErrors.email}
                    </p>
                  )}
                </FormField>

                <FormField className={`relative ${fieldErrorClass(Boolean(fieldErrors.password))}`}>
                  <FieldLabel htmlFor="password" required>
                    Password
                  </FieldLabel>
                  <InputField
                    name="password"
                    type={showPass ? "text" : "password"}
                    placeholder="PASSWORD *"
                    value={form.password}
                    onChange={handleChange}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-8 text-sky-400 hover:text-sky-300 text-[10px] font-bold uppercase inline-flex items-center gap-1"
                    aria-label={showPass ? "Hide password" : "Show password"}
                  >
                    {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                    {showPass ? "Hide" : "Show"}
                  </button>
                  {fieldErrors.password && (
                    <p className="qc-field-error-text" role="alert">
                      {fieldErrors.password}
                    </p>
                  )}
                  <p className="qc-auth-password-hint" aria-label="Password requirements">
                    {PASSWORD_HINT}
                  </p>
                </FormField>

                <FormField className={fieldErrorClass(Boolean(fieldErrors.confirmPassword))}>
                  <FieldLabel htmlFor="confirmPassword" required>
                    Confirm Password
                  </FieldLabel>
                  <InputField
                    name="confirmPassword"
                    type={showPass ? "text" : "password"}
                    placeholder="CONFIRM PASSWORD *"
                    value={form.confirmPassword}
                    onChange={handleChange}
                    autoComplete="new-password"
                  />
                  {fieldErrors.confirmPassword && (
                    <p className="qc-field-error-text" role="alert">
                      {fieldErrors.confirmPassword}
                    </p>
                  )}
                </FormField>
              </div>
              {reapplyMode && (
                <p className="text-[11px] text-[var(--text-faint)] leading-snug">
                  Your original account (
                  <span className="text-sky-400 break-words">
                    {lockedAccountEmail || reapplication?.email}
                  </span>
                  ) will be updated. A changed email stays pending until verified.
                </p>
              )}
            </section>

            {activeRole === "student" && (
              <section className="qc-auth-section" aria-label="Student registration details">
                <p className="qc-auth-section-title">Student Details</p>
                <div className="qc-auth-grid">
                  <FormField className={fieldErrorClass(Boolean(fieldErrors.registrationNumber))}>
                    <FieldLabel htmlFor="registrationNumber" required>
                      Registration Number
                    </FieldLabel>
                    <InputField
                      name="registrationNumber"
                      type="text"
                      placeholder="e.g. FA22-BSE-001 *"
                      value={form.registrationNumber}
                      onChange={handleChange}
                      autoComplete="off"
                    />
                    {fieldErrors.registrationNumber && (
                      <p className="qc-field-error-text" role="alert">
                        {fieldErrors.registrationNumber}
                      </p>
                    )}
                  </FormField>

                  <FormField className={fieldErrorClass(Boolean(fieldErrors.universityOption))}>
                    <FieldLabel htmlFor="universityOption" required>
                      University
                    </FieldLabel>
                    <SelectField
                      name="universityOption"
                      value={form.universityOption}
                      onChange={handleChange}
                      hasError={Boolean(fieldErrors.universityOption)}
                    >
                      <option value="" disabled>
                        Select University
                      </option>
                      {UNIVERSITY_OPTIONS.map((university) => (
                        <option key={university} value={university}>
                          {university}
                        </option>
                      ))}
                    </SelectField>
                    {fieldErrors.universityOption && (
                      <p className="qc-field-error-text" role="alert">
                        {fieldErrors.universityOption}
                      </p>
                    )}
                  </FormField>

                  {form.universityOption === OTHER_UNIVERSITY ? (
                    <FormField className={fieldErrorClass(Boolean(fieldErrors.universityName))}>
                      <FieldLabel htmlFor="universityName" required>
                        Enter University Name
                      </FieldLabel>
                      <InputField
                        name="universityName"
                        type="text"
                        placeholder="e.g. University of Lahore *"
                        value={form.universityName}
                        onChange={handleChange}
                      />
                      {fieldErrors.universityName && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.universityName}
                        </p>
                      )}
                    </FormField>
                  ) : null}

                  <FormField className={fieldErrorClass(Boolean(fieldErrors.departmentOption))}>
                    <FieldLabel htmlFor="departmentOption" required>
                      Department
                    </FieldLabel>
                    <SelectField
                      name="departmentOption"
                      value={form.departmentOption}
                      onChange={handleChange}
                      disabled={!form.universityOption}
                      hasError={Boolean(fieldErrors.departmentOption)}
                      selectKey={`student-dept-${form.universityOption || "none"}`}
                    >
                      <option value="" disabled>
                        {form.universityOption
                          ? "Select Department"
                          : "Select University first"}
                      </option>
                      {departmentOptions.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </SelectField>
                    {fieldErrors.departmentOption && (
                      <p className="qc-field-error-text" role="alert">
                        {fieldErrors.departmentOption}
                      </p>
                    )}
                  </FormField>

                  {form.departmentOption === OTHER_DEPARTMENT ? (
                    <FormField className={fieldErrorClass(Boolean(fieldErrors.departmentName))}>
                      <FieldLabel htmlFor="departmentName" required>
                        Enter Department Name
                      </FieldLabel>
                      <InputField
                        name="departmentName"
                        type="text"
                        placeholder="e.g. Department of Computer Science *"
                        value={form.departmentName}
                        onChange={handleChange}
                      />
                      {fieldErrors.departmentName && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.departmentName}
                        </p>
                      )}
                    </FormField>
                  ) : null}

                  <FormField className={fieldErrorClass(Boolean(fieldErrors.degreeProgramOption))}>
                    <FieldLabel htmlFor="degreeProgramOption" required>
                      Degree Program
                    </FieldLabel>
                    <SelectField
                      name="degreeProgramOption"
                      value={form.degreeProgramOption}
                      onChange={handleChange}
                      disabled={!form.departmentOption}
                      hasError={Boolean(fieldErrors.degreeProgramOption)}
                      selectKey={`student-prog-${form.universityOption || "none"}-${form.departmentOption || "none"}`}
                    >
                      <option value="" disabled>
                        {form.departmentOption
                          ? "Select Degree Program"
                          : "Select Department first"}
                      </option>
                      {degreeProgramOptions.map((program) => (
                        <option key={program} value={program}>
                          {program}
                        </option>
                      ))}
                    </SelectField>
                    {fieldErrors.degreeProgramOption && (
                      <p className="qc-field-error-text" role="alert">
                        {fieldErrors.degreeProgramOption}
                      </p>
                    )}
                  </FormField>

                  {form.degreeProgramOption === OTHER_DEGREE_PROGRAM ? (
                    <FormField className={fieldErrorClass(Boolean(fieldErrors.degreeProgramName))}>
                      <FieldLabel htmlFor="degreeProgramName" required>
                        Enter Degree Program Name
                      </FieldLabel>
                      <InputField
                        name="degreeProgramName"
                        type="text"
                        placeholder="e.g. BS Artificial Intelligence *"
                        value={form.degreeProgramName}
                        onChange={handleChange}
                      />
                      {fieldErrors.degreeProgramName && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.degreeProgramName}
                        </p>
                      )}
                    </FormField>
                  ) : null}

                  <FormField className={fieldErrorClass(Boolean(fieldErrors.academicSession))}>
                    <FieldLabel htmlFor="academicSession" required>
                      Academic Session
                    </FieldLabel>
                    <InputField
                      name="academicSession"
                      type="text"
                      placeholder="e.g. 2022-2026 *"
                      value={form.academicSession}
                      onChange={handleChange}
                    />
                    {fieldErrors.academicSession && (
                      <p className="qc-field-error-text" role="alert">
                        {fieldErrors.academicSession}
                      </p>
                    )}
                  </FormField>

                  <FormField>
                    <FieldLabel htmlFor="batchDerived">Batch</FieldLabel>
                    <input
                      id="batchDerived"
                      type="text"
                      className="qc-field"
                      value={derivedBatch}
                      readOnly
                      placeholder="Derived from Academic Session"
                      aria-readonly="true"
                    />
                    <p className="text-[11px] text-[var(--text-faint)] mt-1">
                      Batch is set automatically from the session start year.
                    </p>
                  </FormField>

                  <FormField className={fieldErrorClass(Boolean(fieldErrors.currentSemester))}>
                    <FieldLabel htmlFor="currentSemester" required>
                      Current Semester
                    </FieldLabel>
                    <SelectField
                      name="currentSemester"
                      value={form.currentSemester}
                      onChange={handleChange}
                      hasError={Boolean(fieldErrors.currentSemester)}
                    >
                      <option value="">Select Semester</option>
                      {SEMESTER_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          Semester {n}
                        </option>
                      ))}
                    </SelectField>
                    {fieldErrors.currentSemester && (
                      <p className="qc-field-error-text" role="alert">
                        {fieldErrors.currentSemester}
                      </p>
                    )}
                  </FormField>

                  <FormField className={fieldErrorClass(Boolean(fieldErrors.section))}>
                    <FieldLabel htmlFor="section" required>
                      Section
                    </FieldLabel>
                    <InputField
                      name="section"
                      type="text"
                      placeholder="e.g. A *"
                      value={form.section}
                      onChange={handleChange}
                    />
                    {fieldErrors.section && (
                      <p className="qc-field-error-text" role="alert">
                        {fieldErrors.section}
                      </p>
                    )}
                  </FormField>
                </div>
              </section>
            )}

            {activeRole === "teacher" && (
              <>
                <section className="qc-auth-section" aria-label="Teacher registration details">
                  <p className="qc-auth-section-title">Teacher Details</p>
                  <div className="qc-auth-grid">
                    <FormField className={fieldErrorClass(Boolean(fieldErrors.facultyEmployeeId))}>
                      <FieldLabel htmlFor="facultyEmployeeId" required>
                        Faculty / Employee ID
                      </FieldLabel>
                      <InputField
                        name="facultyEmployeeId"
                        type="text"
                        placeholder="FACULTY / EMPLOYEE ID *"
                        value={form.facultyEmployeeId}
                        onChange={handleChange}
                        autoComplete="off"
                      />
                      {fieldErrors.facultyEmployeeId && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.facultyEmployeeId}
                        </p>
                      )}
                    </FormField>

                    <FormField className={fieldErrorClass(Boolean(fieldErrors.universityOption))}>
                      <FieldLabel htmlFor="universityOption" required>
                        University
                      </FieldLabel>
                      <SelectField
                        name="universityOption"
                        value={form.universityOption}
                        onChange={handleChange}
                        hasError={Boolean(fieldErrors.universityOption)}
                      >
                        <option value="" disabled>
                          Select University
                        </option>
                        {UNIVERSITY_OPTIONS.map((university) => (
                          <option key={university} value={university}>
                            {university}
                          </option>
                        ))}
                      </SelectField>
                      {fieldErrors.universityOption && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.universityOption}
                        </p>
                      )}
                    </FormField>

                    {form.universityOption === OTHER_UNIVERSITY ? (
                      <FormField className={fieldErrorClass(Boolean(fieldErrors.universityName))}>
                        <FieldLabel htmlFor="universityName" required>
                          Enter University Name
                        </FieldLabel>
                        <InputField
                          name="universityName"
                          type="text"
                          placeholder="e.g. University of Lahore *"
                          value={form.universityName}
                          onChange={handleChange}
                        />
                        {fieldErrors.universityName && (
                          <p className="qc-field-error-text" role="alert">
                            {fieldErrors.universityName}
                          </p>
                        )}
                      </FormField>
                    ) : null}

                    <FormField className={fieldErrorClass(Boolean(fieldErrors.departmentOption))}>
                      <FieldLabel htmlFor="departmentOption" required>
                        Primary Department
                      </FieldLabel>
                      <SelectField
                        name="departmentOption"
                        value={form.departmentOption}
                        onChange={handleChange}
                        disabled={!form.universityOption}
                        hasError={Boolean(fieldErrors.departmentOption)}
                        selectKey={`teacher-dept-${form.universityOption || "none"}`}
                      >
                        <option value="" disabled>
                          {form.universityOption
                            ? "Select Department"
                            : "Select University first"}
                        </option>
                        {departmentOptions.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </SelectField>
                      {fieldErrors.departmentOption && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.departmentOption}
                        </p>
                      )}
                    </FormField>

                    {form.departmentOption === OTHER_DEPARTMENT ? (
                      <FormField className={fieldErrorClass(Boolean(fieldErrors.departmentName))}>
                        <FieldLabel htmlFor="departmentName" required>
                          Enter Department Name
                        </FieldLabel>
                        <InputField
                          name="departmentName"
                          type="text"
                          placeholder="e.g. Department of Computer Science *"
                          value={form.departmentName}
                          onChange={handleChange}
                        />
                        {fieldErrors.departmentName && (
                          <p className="qc-field-error-text" role="alert">
                            {fieldErrors.departmentName}
                          </p>
                        )}
                      </FormField>
                    ) : null}

                    <FormField className={fieldErrorClass(Boolean(fieldErrors.designation))}>
                      <FieldLabel htmlFor="designation" required>
                        Designation
                      </FieldLabel>
                      <InputField
                        name="designation"
                        type="text"
                        placeholder="e.g. Lecturer *"
                        value={form.designation}
                        onChange={handleChange}
                      />
                      {fieldErrors.designation && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.designation}
                        </p>
                      )}
                    </FormField>

                    <FormField className={`qc-auth-field--full ${fieldErrorClass(Boolean(fieldErrors.contactNumber))}`}>
                      <FieldLabel htmlFor="contactNumber" required>
                        Contact Number
                      </FieldLabel>
                      <InputField
                        name="contactNumber"
                        type="tel"
                        placeholder="e.g. 03XX-XXXXXXX *"
                        value={form.contactNumber}
                        onChange={handleChange}
                        autoComplete="tel"
                      />
                        {fieldErrors.contactNumber && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors.contactNumber}
                        </p>
                      )}
                    </FormField>
                  </div>
                </section>

                <section className="qc-auth-section" aria-label="Teaching information">
                  <p className="qc-auth-section-title">Teaching Information</p>
                  <p className="text-[11px] text-[var(--text-faint)] mb-2">
                    Add every course you teach, including courses for other
                    departments at the same university. Your Primary Department stays
                    separate. Academic Year is set automatically by the system.
                  </p>
                  {fieldErrors.teachingInformation && (
                    <p className="qc-field-error-text" role="alert">
                      {fieldErrors.teachingInformation}
                    </p>
                  )}

                  {(form.teachingInformation || []).map((entry, index) => (
                    <div key={`teaching-${index}`} className="qc-teaching-entry">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <p className="text-[11px] font-bold uppercase tracking-widest text-sky-400">
                          Entry {index + 1}
                        </p>
                        {form.teachingInformation.length > 1 ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-rose-300 hover:text-rose-200"
                            onClick={() => removeTeachingEntry(index)}
                            aria-label={`Remove teaching entry ${index + 1}`}
                          >
                            <Trash2 size={12} /> Remove
                          </button>
                        ) : null}
                      </div>

                      <div className="qc-auth-grid">
                        <FormField>
                          <FieldLabel required>Department</FieldLabel>
                          <SelectField
                            name={`teaching_${index}_departmentOption`}
                            value={entry.departmentOption}
                            onChange={(e) =>
                              handleTeachingChange(
                                index,
                                "departmentOption",
                                e.target.value
                              )
                            }
                            disabled={!form.universityOption}
                            hasError={Boolean(
                              fieldErrors[`teaching_${index}_departmentOption`]
                            )}
                            selectKey={`teach-dept-${index}-${form.universityOption || "none"}`}
                          >
                            <option value="" disabled>
                              {form.universityOption
                                ? "Select Department"
                                : "Select University first"}
                            </option>
                            {departmentOptions.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </SelectField>
                          {fieldErrors[`teaching_${index}_departmentOption`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_departmentOption`]}
                            </p>
                          )}
                        </FormField>

                        {entry.departmentOption === OTHER_DEPARTMENT ? (
                          <FormField>
                            <FieldLabel required>Enter Department Name</FieldLabel>
                            <InputField
                              name={`teaching_${index}_departmentName`}
                              type="text"
                              placeholder="Department Name *"
                              value={entry.departmentName}
                              onChange={(e) =>
                                handleTeachingChange(
                                  index,
                                  "departmentName",
                                  e.target.value
                                )
                              }
                            />
                            {fieldErrors[`teaching_${index}_departmentName`] && (
                              <p className="qc-field-error-text" role="alert">
                                {fieldErrors[`teaching_${index}_departmentName`]}
                              </p>
                            )}
                          </FormField>
                        ) : null}

                        <FormField>
                          <FieldLabel required>Degree Program</FieldLabel>
                          <SelectField
                            name={`teaching_${index}_degreeProgramOption`}
                            value={entry.degreeProgramOption}
                            onChange={(e) =>
                              handleTeachingChange(
                                index,
                                "degreeProgramOption",
                                e.target.value
                              )
                            }
                            disabled={!entry.departmentOption}
                            hasError={Boolean(
                              fieldErrors[`teaching_${index}_degreeProgramOption`]
                            )}
                            selectKey={`teach-prog-${index}-${form.universityOption || "none"}-${entry.departmentOption || "none"}`}
                          >
                            <option value="" disabled>
                              {entry.departmentOption
                                ? "Select Degree Program"
                                : "Select Department first"}
                            </option>
                            {degreeProgramsForDepartment(
                              form.universityOption,
                              entry.departmentOption
                            ).map((program) => (
                              <option key={program} value={program}>
                                {program}
                              </option>
                            ))}
                          </SelectField>
                          {fieldErrors[`teaching_${index}_degreeProgramOption`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_degreeProgramOption`]}
                            </p>
                          )}
                        </FormField>

                        {entry.degreeProgramOption === OTHER_DEGREE_PROGRAM ? (
                          <FormField>
                            <FieldLabel required>Enter Degree Program Name</FieldLabel>
                            <InputField
                              name={`teaching_${index}_degreeProgramName`}
                              type="text"
                              placeholder="Degree Program Name *"
                              value={entry.degreeProgramName}
                              onChange={(e) =>
                                handleTeachingChange(
                                  index,
                                  "degreeProgramName",
                                  e.target.value
                                )
                              }
                            />
                            {fieldErrors[`teaching_${index}_degreeProgramName`] && (
                              <p className="qc-field-error-text" role="alert">
                                {fieldErrors[`teaching_${index}_degreeProgramName`]}
                              </p>
                            )}
                          </FormField>
                        ) : null}

                        <FormField>
                          <FieldLabel required>Semester</FieldLabel>
                          <SelectField
                            name={`teaching_${index}_semester`}
                            value={entry.semester}
                            onChange={(e) =>
                              handleTeachingChange(index, "semester", e.target.value)
                            }
                            hasError={Boolean(fieldErrors[`teaching_${index}_semester`])}
                          >
                            <option value="">Select Semester</option>
                            {SEMESTER_OPTIONS.map((n) => (
                              <option key={n} value={n}>
                                Semester {n}
                              </option>
                            ))}
                          </SelectField>
                          {fieldErrors[`teaching_${index}_semester`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_semester`]}
                            </p>
                          )}
                        </FormField>

                        <FormField>
                          <FieldLabel required>Subject Name</FieldLabel>
                          <InputField
                            name={`teaching_${index}_subjectName`}
                            type="text"
                            placeholder="Subject Name *"
                            value={entry.subjectName}
                            onChange={(e) =>
                              handleTeachingChange(index, "subjectName", e.target.value)
                            }
                          />
                          {fieldErrors[`teaching_${index}_subjectName`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_subjectName`]}
                            </p>
                          )}
                        </FormField>

                        <FormField>
                          <FieldLabel required>Course Code</FieldLabel>
                          <InputField
                            name={`teaching_${index}_courseCode`}
                            type="text"
                            placeholder="Course Code *"
                            value={entry.courseCode}
                            onChange={(e) =>
                              handleTeachingChange(index, "courseCode", e.target.value)
                            }
                          />
                          {fieldErrors[`teaching_${index}_courseCode`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_courseCode`]}
                            </p>
                          )}
                        </FormField>

                        <FormField>
                          <FieldLabel required>Credit Hours</FieldLabel>
                          <InputField
                            name={`teaching_${index}_creditHours`}
                            type="number"
                            placeholder="Credit Hours *"
                            value={entry.creditHours}
                            onChange={(e) =>
                              handleTeachingChange(index, "creditHours", e.target.value)
                            }
                          />
                          {fieldErrors[`teaching_${index}_creditHours`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_creditHours`]}
                            </p>
                          )}
                        </FormField>

                        <FormField>
                          <FieldLabel required>Course Type</FieldLabel>
                          <SelectField
                            name={`teaching_${index}_courseType`}
                            value={entry.courseType}
                            onChange={(e) =>
                              handleTeachingChange(index, "courseType", e.target.value)
                            }
                            hasError={Boolean(fieldErrors[`teaching_${index}_courseType`])}
                          >
                            <option value="">Select Course Type</option>
                            {COURSE_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {type}
                              </option>
                            ))}
                          </SelectField>
                          {fieldErrors[`teaching_${index}_courseType`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_courseType`]}
                            </p>
                          )}
                        </FormField>

                        <FormField>
                          <FieldLabel required>Section</FieldLabel>
                          <InputField
                            name={`teaching_${index}_section`}
                            type="text"
                            placeholder="Section *"
                            value={entry.section}
                            onChange={(e) =>
                              handleTeachingChange(index, "section", e.target.value)
                            }
                          />
                          {fieldErrors[`teaching_${index}_section`] && (
                            <p className="qc-field-error-text" role="alert">
                              {fieldErrors[`teaching_${index}_section`]}
                            </p>
                          )}
                        </FormField>
                      </div>
                      {fieldErrors[`teaching_${index}_duplicate`] && (
                        <p className="qc-field-error-text" role="alert">
                          {fieldErrors[`teaching_${index}_duplicate`]}
                        </p>
                      )}
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={addTeachingEntry}
                    className="qc-auth-add-entry"
                  >
                    <Plus size={14} /> Add Another Teaching Entry
                  </button>
                </section>
              </>
            )}

            <div className="qc-auth-submit">
              <Button
                text={
                  submitting
                    ? reapplyMode
                      ? "Resubmitting…"
                      : "Submitting…"
                    : reapplyMode
                      ? "Resubmit Registration Request"
                      : "Submit Registration Request"
                }
                type="submit"
                disabled={submitting}
                aria-label={
                  reapplyMode
                    ? "Resubmit registration request"
                    : "Submit registration request"
                }
              />
            </div>

            {(conflictCode === "EMAIL_NOT_CONFIGURED" ||
              conflictCode === "EMAIL_UNAVAILABLE" ||
              conflictCode === "EMAIL_PROVIDER_ERROR") && (
              <p className="text-xs text-[var(--text-faint)] text-center">
                Email verification is temporarily unavailable. Try again later.
              </p>
            )}

            <p className="qc-auth-footer-link text-center text-[var(--text-faint)] text-[11px] font-bold uppercase tracking-[0.2em]">
              Already have an account?{" "}
              <Link
                to={activeRole ? `/login?role=${encodeURIComponent(activeRole)}` : "/login"}
                state={activeRole ? { role: activeRole } : undefined}
                className="text-sky-400 hover:underline"
              >
                Log In
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
