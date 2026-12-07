/**
 * Admin Assignments list formatting helpers.
 * Teachers store academic programs in teachingInformation (top-level program/degreeProgram are cleared on teacher registration).
 * Never invents program/file values; never returns private storage keys.
 */

function resolveTeacherDepartment(teacher) {
  if (!teacher || typeof teacher !== "object") return null;
  const top = String(teacher.department || "").trim();
  if (top) return top;
  const entries = Array.isArray(teacher.teachingInformation)
    ? teacher.teachingInformation
    : [];
  for (const entry of entries) {
    const dept = String(entry?.department || "").trim();
    if (dept) return dept;
  }
  return null;
}

function resolveTeacherProgram(teacher) {
  if (!teacher || typeof teacher !== "object") return null;
  const top = String(teacher.degreeProgram || teacher.program || "").trim();
  if (top) return top;
  const entries = Array.isArray(teacher.teachingInformation)
    ? teacher.teachingInformation
    : [];
  const unique = [];
  const seen = new Set();
  for (const entry of entries) {
    const program = String(
      entry?.degreeProgram || entry?.program || entry?.degree_program || ""
    ).trim();
    if (!program) continue;
    const key = program.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(program);
  }
  return unique.length ? unique.join(", ") : null;
}

function mimeExtensionHint(mimeType) {
  const mime = String(mimeType || "")
    .toLowerCase()
    .split(";")[0]
    .trim();
  const map = {
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      "docx",
    "application/vnd.ms-powerpoint": "ppt",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      "pptx",
    "text/plain": "txt",
    "text/markdown": "md",
    "text/html": "html",
    "application/vnd.oasis.opendocument.text": "odt",
  };
  return map[mime] || "";
}

function extensionFromFileName(fileName) {
  const match = String(fileName || "")
    .trim()
    .match(/\.([a-z0-9]{1,8})$/i);
  return match ? match[1].toLowerCase() : "";
}

function resolveAssignmentFileType(assignment, displayName) {
  const fromMime = mimeExtensionHint(assignment?.fileMimeType);
  if (fromMime) return fromMime.toUpperCase();
  const fromName = extensionFromFileName(
    displayName || assignment?.originalFileName
  );
  return fromName ? fromName.toUpperCase() : null;
}

function assignmentHasQuestionFile(assignment) {
  return Boolean(
    String(assignment?.file || "").trim() ||
      String(assignment?.fileUrl || "").trim() ||
      String(assignment?.originalFileName || "").trim()
  );
}

/** Public display name only — never return storage keys/paths. */
function resolveAssignmentQuestionFileName(assignment) {
  const original = String(assignment?.originalFileName || "").trim();
  if (original) return original;
  if (!assignmentHasQuestionFile(assignment)) return "";
  const ext = mimeExtensionHint(assignment?.fileMimeType);
  return ext ? `assignment.${ext}` : "assignment";
}

function formatAdminAssignmentRow(assignment) {
  const a = assignment || {};
  const teacher =
    a.teacher && typeof a.teacher === "object" ? a.teacher : null;
  const hasFile = assignmentHasQuestionFile(a);
  const originalFileName = resolveAssignmentQuestionFileName(a);
  const teacherProgram = resolveTeacherProgram(teacher);
  return {
    _id: a._id,
    title: a.title || "",
    description: a.description || "",
    startDate: a.startDate || null,
    deadline: a.deadline || null,
    status: a.status || "",
    points: a.points ?? null,
    hasFile,
    originalFileName: hasFile ? originalFileName : "",
    fileMimeType: a.fileMimeType || "",
    fileType: hasFile ? resolveAssignmentFileType(a, originalFileName) : null,
    teacherName: String(teacher?.name || "").trim() || null,
    teacherEmail: String(teacher?.email || "").trim() || null,
    department: resolveTeacherDepartment(teacher),
    teacherProgram,
    program: teacherProgram,
  };
}

module.exports = {
  resolveTeacherDepartment,
  resolveTeacherProgram,
  assignmentHasQuestionFile,
  resolveAssignmentQuestionFileName,
  resolveAssignmentFileType,
  formatAdminAssignmentRow,
};
