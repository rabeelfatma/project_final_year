/**
 * Isolated seed for Sapling plagiarism hosted-report browser verification.
 * NEVER targets quickcheck_rabeel_demo. Writes only to quickcheck_hub_sapling_plag_iso.
 * Does not print passwords, API keys, or student essay text.
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const ISO_DB = "quickcheck_hub_sapling_plag_iso";
const PROD_DB = "quickcheck_rabeel_demo";
const TEACHER_EMAIL = "iso.teacher.plag@quickcheck.local";
const STUDENT_EMAIL = "iso.student.plag@quickcheck.local";
const TEACHER_PASSWORD = "IsoPlag#2026";

function buildIsoUri(sourceUri) {
  const raw = String(sourceUri || "").trim();
  if (!raw) throw new Error("MONGO_URI missing");
  // Replace final path db name; preserve query string.
  const replaced = raw.replace(
    /\/([^/?]+)(\?.*)?$/,
    (_m, db, query) => `/${ISO_DB}${query || ""}`
  );
  const name = (replaced.match(/\/([^/?]+)(\?|$)/) || [])[1] || "";
  if (name !== ISO_DB) {
    throw new Error(`Failed to retarget Mongo URI (got db=${name})`);
  }
  if (name === PROD_DB) {
    throw new Error("Refusing to use production demo database");
  }
  return replaced;
}

async function main() {
  const sourceName =
    (String(process.env.MONGO_URI || "").match(/\/([^/?]+)(\?|$)/) || [])[1] ||
    "";
  console.log(
    JSON.stringify({
      event: "iso_seed_start",
      sourceDbName: sourceName,
      targetDbName: ISO_DB,
      refusesProd: sourceName === PROD_DB || ISO_DB === PROD_DB,
    })
  );

  const uri = buildIsoUri(process.env.MONGO_URI);
  process.env.MONGO_URI = uri;

  const User = require("../models/User");
  const Assignment = require("../models/Assignment");
  const Submission = require("../models/Submission");

  await mongoose.connect(uri);

  const uploadDir = path.join(__dirname, "..", "uploads", "submissions");
  fs.mkdirSync(uploadDir, { recursive: true });
  const fileName = `iso_plag_${Date.now()}.txt`;
  const relPath = path.join("uploads", "submissions", fileName).replace(/\\/g, "/");
  const absPath = path.join(__dirname, "..", relPath);
  // Synthetic public-domain-style text (not a real student submission).
  const synthetic = [
    "Photosynthesis is a system of biological processes by which photosynthetic",
    "organisms convert light energy into chemical energy that can later be released",
    "to fuel the organism's metabolic activities. This experimental sample is",
    "written only for isolated QuickCheck Hub Sapling plagiarism hosted-report testing.",
  ].join(" ");
  fs.writeFileSync(absPath, synthetic, "utf8");

  const passwordHash = await bcrypt.hash(TEACHER_PASSWORD, 10);

  let teacher = await User.findOne({ email: TEACHER_EMAIL });
  if (!teacher) {
    teacher = await User.create({
      name: "Iso Plag Teacher",
      email: TEACHER_EMAIL,
      password: passwordHash,
      role: "teacher",
      department: "Computer Science",
      campus: "Isolated",
      isAllowedLogin: true,
      approvalStatus: "approved",
      emailVerified: true,
      facultyEmployeeId: "ISO-T-PLAG-001",
    });
  } else {
    teacher.password = passwordHash;
    teacher.role = "teacher";
    teacher.isAllowedLogin = true;
    teacher.approvalStatus = "approved";
    teacher.emailVerified = true;
    await teacher.save();
  }

  let student = await User.findOne({ email: STUDENT_EMAIL });
  if (!student) {
    student = await User.create({
      name: "Iso Plag Student",
      email: STUDENT_EMAIL,
      password: passwordHash,
      role: "student",
      department: "Computer Science",
      campus: "Isolated",
      registrationNumber: "ISO-PLAG-001",
      isAllowedLogin: true,
      approvalStatus: "approved",
      emailVerified: true,
    });
  }

  const assignment = await Assignment.create({
    title: "Iso Sapling Plagiarism Hosted Report Probe",
    description: "Isolated synthetic assignment — not production.",
    startDate: new Date(Date.now() - 86400000),
    deadline: new Date(Date.now() + 7 * 86400000),
    points: 10,
    subject: "Isolation",
    status: "active",
    teacher: teacher._id,
  });

  const submission = await Submission.create({
    student: student._id,
    teacherId: teacher._id,
    assignment: assignment._id,
    file: relPath,
    originalFileName: "iso_plagiarism_sample.txt",
    fileMimeType: "text/plain",
    status: "submitted",
  });

  console.log(
    JSON.stringify({
      event: "iso_seed_ok",
      dbName: ISO_DB,
      teacherEmail: TEACHER_EMAIL,
      teacherPasswordHint: "IsoPlag#2026 (iso only)",
      assignmentId: String(assignment._id),
      submissionId: String(submission._id),
      teacherId: String(teacher._id),
      fileRelPath: relPath,
      note: "Use these IDs only against the isolated DB backend.",
    })
  );

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(
    JSON.stringify({
      event: "iso_seed_failed",
      message: String(err.message || err).slice(0, 200),
    })
  );
  try {
    await mongoose.disconnect();
  } catch (_) {
    /* ignore */
  }
  process.exit(1);
});
