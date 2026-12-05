/** Shared valid registration profiles for isolated auth tests. */

const {
  COMSATS_VEHARI_UNIVERSITY,
} = require("../../utils/registrationCatalog");

function validStudentProfile(overrides = {}) {
  return {
    registrationNumber: "FA22-BSE-001",
    campus: COMSATS_VEHARI_UNIVERSITY,
    department: "Department of Computer Science",
    degreeProgram: "Bachelor of Software Engineering",
    academicSession: "2022-2026",
    currentSemester: 5,
    section: "A",
    ...overrides,
  };
}

function validTeacherProfile(overrides = {}) {
  return {
    facultyEmployeeId: "FAC-VEH-1001",
    campus: COMSATS_VEHARI_UNIVERSITY,
    department: "Department of Computer Science",
    designation: "Lecturer",
    contactNumber: "03001234567",
    teachingInformation: [
      {
        department: "Department of Computer Science",
        degreeProgram: "Bachelor of Computer Science",
        semester: 3,
        subjectName: "Data Structures",
        courseCode: "CSC301",
        creditHours: 3,
        courseType: ["Theory"],
        section: "B",
      },
    ],
    ...overrides,
  };
}

module.exports = {
  validStudentProfile,
  validTeacherProfile,
};
