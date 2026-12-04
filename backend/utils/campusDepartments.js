/**
 * Single source of truth for QuickCheck Hub campus → department offerings.
 * Frontend mirror: frontend/src/utils/campusDepartments.js
 * Do not invent departments beyond this owner-supplied catalog.
 */

const CAMPUS_DEPARTMENTS = Object.freeze({
  Islamabad: Object.freeze([
    "Architecture",
    "Art & Design",
    "Economics",
    "Humanities",
    "Management Sciences",
    "Media & Communication",
    "Electrical Engineering",
    "Computer Engineering",
    "Computer Science",
    "Chemistry",
    "Remote Sensing and GIS",
    "Mathematics",
    "Physics",
    "Biosciences",
  ]),
  Lahore: Object.freeze([
    "Architecture",
    "Art & Design",
    "Economics",
    "Humanities",
    "Management Sciences",
    "Chemical Engineering",
    "Electrical Engineering",
    "Computer Engineering",
    "Computer Science",
    "Chemistry",
    "Mathematics",
    "Physics",
    "Statistics",
    "Pharmacy",
  ]),
  Wah: Object.freeze([
    "Computer Science",
    "Humanities",
    "Management Sciences",
    "Electrical Engineering",
    "Computer Engineering",
    "Civil Engineering",
    "Mechanical Engineering",
    "Mathematics",
  ]),
  Abbottabad: Object.freeze([
    "Management Sciences",
    "Development Studies",
    "Economics",
    "Electrical Engineering",
    "Civil Engineering",
    "Computer Engineering",
    "Pharmacy",
    "Computer Science",
    "Mathematics",
    "Environmental Sciences",
    "Chemistry",
    "Humanities",
    "Earth Sciences",
    "Biotechnology",
  ]),
  Attock: Object.freeze([
    "Management Sciences",
    "Electrical Engineering",
    "Computer Engineering",
    "Computer Science",
    "Mathematics",
  ]),
  Sahiwal: Object.freeze([
    "Humanities",
    "Management Sciences",
    "Electrical Engineering",
    "Computer Engineering",
    "Mechanical Engineering",
    "Civil Engineering",
    "Computer Science",
    "Mathematics",
    "Bio Sciences",
    "Biotechnology",
  ]),
  Vehari: Object.freeze([
    "Management Sciences",
    "Economics",
    "Humanities",
    "Mathematics",
    "Environmental Sciences",
    "Biotechnology",
    "Computer Science",
  ]),
});

const CAMPUSES = Object.freeze(Object.keys(CAMPUS_DEPARTMENTS));

const COMSATS_VEHARI_UNIVERSITY_LABEL =
  "COMSATS University Islamabad, Vehari Campus";

function normalizeCampus(campus) {
  if (typeof campus !== "string") return "";
  const trimmed = campus.trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase() === COMSATS_VEHARI_UNIVERSITY_LABEL.toLowerCase()) {
    return "Vehari";
  }
  const match = CAMPUSES.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  return match || "";
}

function departmentsForCampus(campus) {
  const key = normalizeCampus(campus);
  if (!key) return [];
  return CAMPUS_DEPARTMENTS[key].slice();
}

function isValidCampus(campus) {
  return Boolean(normalizeCampus(campus));
}

function isValidCampusDepartment(campus, department) {
  if (typeof department !== "string" || !department.trim()) return false;
  const depts = departmentsForCampus(campus);
  return depts.some((d) => d === department.trim());
}

module.exports = {
  CAMPUSES,
  CAMPUS_DEPARTMENTS,
  normalizeCampus,
  departmentsForCampus,
  isValidCampus,
  isValidCampusDepartment,
};
