/**
 * Safe Admin Students/Teachers directory query helpers.
 * Never injects raw client strings as MongoDB operators.
 */

const { approvedRoleFilter } = require("./approvedUserQuery");

const MAX_Q = 120;
const MAX_FILTER = 80;
const DEFAULT_PAGE_SIZE = 8;
const MAX_PAGE_SIZE = 100;

const STUDENT_SELECT = [
  "name",
  "email",
  "role",
  "registrationNumber",
  "campus",
  "department",
  "degreeProgram",
  "program",
  "batch",
  "academicSession",
  "currentSemester",
  "section",
  "profilePicture",
  "approvalStatus",
  "emailVerified",
  "emailVerifiedAt",
  "isAllowedLogin",
  "createdAt",
  "approvedAt",
].join(" ");

const TEACHER_SELECT = [
  "name",
  "email",
  "role",
  "facultyEmployeeId",
  "campus",
  "department",
  "designation",
  "contactNumber",
  "subject",
  "teachingInformation",
  "profilePicture",
  "approvalStatus",
  "emailVerified",
  "emailVerifiedAt",
  "isAllowedLogin",
  "createdAt",
  "approvedAt",
].join(" ");

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeText(raw, maxLen) {
  if (raw == null) return "";
  return String(raw).trim().slice(0, maxLen);
}

function parsePage(raw) {
  const n = Number.parseInt(String(raw ?? "1"), 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 10000);
}

function parsePageSize(raw) {
  const n = Number.parseInt(String(raw ?? String(DEFAULT_PAGE_SIZE)), 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(n, MAX_PAGE_SIZE);
}

function equalityFilter(field, raw) {
  const value = sanitizeText(raw, MAX_FILTER);
  if (!value || value.toLowerCase() === "all") return null;
  // Exact case-insensitive match for filter dropdowns.
  return { [field]: new RegExp(`^${escapeRegex(value)}$`, "i") };
}

function buildStudentDirectoryQuery(query = {}) {
  const filter = { ...approvedRoleFilter("student") };
  const and = [];

  const campus = equalityFilter("campus", query.campus);
  if (campus) and.push(campus);
  const department = equalityFilter("department", query.department);
  if (department) and.push(department);
  const degreeValue = sanitizeText(query.degreeProgram, MAX_FILTER);
  if (degreeValue && degreeValue.toLowerCase() !== "all") {
    and.push({
      $or: [
        { degreeProgram: new RegExp(`^${escapeRegex(degreeValue)}$`, "i") },
        { program: new RegExp(`^${escapeRegex(degreeValue)}$`, "i") },
      ],
    });
  }

  const q = sanitizeText(query.q, MAX_Q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    and.push({
      $or: [
        { name: rx },
        { email: rx },
        { registrationNumber: rx },
        { campus: rx },
        { department: rx },
        { degreeProgram: rx },
        { program: rx },
      ],
    });
  }

  if (and.length) filter.$and = and;
  return {
    filter,
    page: parsePage(query.page),
    pageSize: parsePageSize(query.pageSize),
    select: STUDENT_SELECT,
    q,
  };
}

function buildTeacherDirectoryQuery(query = {}) {
  const filter = { ...approvedRoleFilter("teacher") };
  const and = [];

  const campus = equalityFilter("campus", query.campus);
  if (campus) and.push(campus);
  const department = equalityFilter("department", query.department);
  if (department) and.push(department);
  const designation = equalityFilter("designation", query.designation);
  if (designation) and.push(designation);

  const q = sanitizeText(query.q, MAX_Q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    and.push({
      $or: [
        { name: rx },
        { email: rx },
        { facultyEmployeeId: rx },
        { campus: rx },
        { department: rx },
        { designation: rx },
        { subject: rx },
        { "teachingInformation.subjectName": rx },
        { "teachingInformation.courseCode": rx },
      ],
    });
  }

  if (and.length) filter.$and = and;
  return {
    filter,
    page: parsePage(query.page),
    pageSize: parsePageSize(query.pageSize),
    select: TEACHER_SELECT,
    q,
  };
}

function mapTeachingSubjects(teachingInformation = [], legacySubject = "") {
  const names = [];
  if (Array.isArray(teachingInformation)) {
    for (const entry of teachingInformation) {
      const label = String(entry?.subjectName || "").trim();
      if (label && !names.includes(label)) names.push(label);
    }
  }
  if (!names.length && legacySubject) {
    const legacy = String(legacySubject).trim();
    if (legacy) names.push(legacy);
  }
  return names;
}

function toAdminStudentRow(user) {
  if (!user) return null;
  return {
    _id: String(user._id),
    name: user.name || "",
    email: user.email || "",
    role: "student",
    registrationNumber: user.registrationNumber || "",
    campus: user.campus || "",
    department: user.department || "",
    degreeProgram: user.degreeProgram || user.program || "",
    program: user.program || user.degreeProgram || "",
    batch: user.batch || "",
    academicSession: user.academicSession || "",
    currentSemester: user.currentSemester ?? "",
    section: user.section || "",
    profilePicture: user.profilePicture || "",
    approvalStatus: user.approvalStatus || "approved",
    emailVerified: user.emailVerified === true,
    emailVerifiedAt: user.emailVerifiedAt || null,
    isAllowedLogin: user.isAllowedLogin !== false,
    createdAt: user.createdAt || null,
    approvedAt: user.approvedAt || null,
  };
}

function toAdminTeacherRow(user) {
  if (!user) return null;
  const teaching = Array.isArray(user.teachingInformation)
    ? user.teachingInformation.map((entry) => ({
        department: entry?.department || "",
        degreeProgram: entry?.degreeProgram || "",
        semester: entry?.semester ?? "",
        subjectName: entry?.subjectName || "",
        courseCode: entry?.courseCode || entry?.code || "",
        creditHours: entry?.creditHours ?? "",
        courseType: entry?.courseType || "",
        section: entry?.section || "",
        academicYear: entry?.academicYear || "",
      }))
    : [];
  const subjects = mapTeachingSubjects(teaching, user.subject);
  return {
    _id: String(user._id),
    name: user.name || "",
    email: user.email || "",
    role: "teacher",
    facultyEmployeeId: user.facultyEmployeeId || "",
    campus: user.campus || "",
    department: user.department || "",
    designation: user.designation || "",
    contactNumber: user.contactNumber || "",
    subject: subjects[0] || user.subject || "",
    teachingSubjects: subjects,
    teachingInformation: teaching,
    profilePicture: user.profilePicture || "",
    approvalStatus: user.approvalStatus || "approved",
    emailVerified: user.emailVerified === true,
    emailVerifiedAt: user.emailVerifiedAt || null,
    isAllowedLogin: user.isAllowedLogin !== false,
    createdAt: user.createdAt || null,
    approvedAt: user.approvedAt || null,
  };
}

module.exports = {
  MAX_Q,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  STUDENT_SELECT,
  TEACHER_SELECT,
  escapeRegex,
  sanitizeText,
  buildStudentDirectoryQuery,
  buildTeacherDirectoryQuery,
  toAdminStudentRow,
  toAdminTeacherRow,
  mapTeachingSubjects,
};
