/**
 * Match students to teachers via Teaching Information entries — not primary department alone.
 *
 * Dimensions: campus (teacher), entry.department, degreeProgram, semester, section,
 * and academicSession/academicYear when both sides have values.
 */

function normalizeText(value) {
  if (value == null) return "";
  return String(value).trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizeSection(value) {
  return normalizeText(value).replace(/[^a-z0-9]/gi, "");
}

function parseSessionYears(academicSession) {
  const text = String(academicSession || "").trim();
  const match = text.match(/^(\d{4})-(\d{4})$/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) return null;
  return { start, end };
}

function academicYearFitsSession(academicYear, academicSession) {
  const year = Number(String(academicYear || "").trim());
  const session = parseSessionYears(academicSession);
  if (!Number.isInteger(year) || !session) return true; // soft when either side missing/invalid
  return year >= session.start && year <= session.end;
}

function subjectAligned(assignmentSubject, entry) {
  const subject = normalizeText(assignmentSubject);
  if (!subject) return true;
  const name = normalizeText(entry?.subjectName);
  const code = normalizeText(entry?.courseCode);
  if (!name && !code) return true;
  return subject === name || subject === code || (name && subject.includes(name));
}

/**
 * Does one teaching entry cover this student (optionally for a given assignment subject)?
 */
function studentMatchesTeachingEntry(student, entry, teacherCampus, assignmentSubject) {
  if (!student || !entry) return false;

  const studentCampus = normalizeText(student.campus);
  const campus = normalizeText(teacherCampus);
  if (campus && studentCampus && campus !== studentCampus) return false;

  if (normalizeText(student.department) !== normalizeText(entry.department)) return false;
  if (normalizeText(student.degreeProgram || student.program) !== normalizeText(entry.degreeProgram)) {
    return false;
  }

  const studentSem = Number(student.currentSemester);
  const entrySem = Number(entry.semester);
  if (
    Number.isInteger(studentSem) &&
    Number.isInteger(entrySem) &&
    studentSem !== entrySem
  ) {
    return false;
  }

  const studentSection = normalizeSection(student.section);
  const entrySection = normalizeSection(entry.section);
  if (studentSection && entrySection && studentSection !== entrySection) return false;

  if (!academicYearFitsSession(entry.academicYear, student.academicSession)) return false;

  if (assignmentSubject != null && !subjectAligned(assignmentSubject, entry)) return false;

  return true;
}

/**
 * True when the student matches any teaching entry for this teacher.
 * Legacy teachers with no teachingInformation keep campus-only soft matching
 * (or allow all approved students when campus is unset) so older accounts still work.
 */
function studentMatchesTeacher(student, teacher, assignmentSubject) {
  if (!student || !teacher) return false;
  const entries = Array.isArray(teacher.teachingInformation)
    ? teacher.teachingInformation
    : [];

  if (entries.length === 0) {
    const teacherCampus = normalizeText(teacher.campus);
    const studentCampus = normalizeText(student.campus);
    if (teacherCampus && studentCampus) return teacherCampus === studentCampus;
    return true;
  }

  return entries.some((entry) =>
    studentMatchesTeachingEntry(student, entry, teacher.campus, assignmentSubject)
  );
}

function studentMatchesAssignment(student, assignment, teacher) {
  if (!assignment || assignment.status === "deactive" || assignment.status === "archived") {
    return false;
  }
  const resolvedTeacher =
    teacher ||
    (assignment.teacher && typeof assignment.teacher === "object"
      ? assignment.teacher
      : null);
  if (!resolvedTeacher) return false;
  return studentMatchesTeacher(student, resolvedTeacher, assignment.subject);
}

function filterStudentsForTeacher(students, teacher) {
  const list = Array.isArray(students) ? students : [];
  if (!teacher) return [];
  return list.filter((student) => studentMatchesTeacher(student, teacher));
}

module.exports = {
  normalizeText,
  normalizeSection,
  academicYearFitsSession,
  studentMatchesTeachingEntry,
  studentMatchesTeacher,
  studentMatchesAssignment,
  filterStudentsForTeacher,
};
