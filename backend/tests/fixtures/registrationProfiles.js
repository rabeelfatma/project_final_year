/** Shared valid registration profiles for isolated auth tests. */

function validStudentProfile(overrides = {}) {
  return {
    registrationNumber: "FA22-BSE-001",
    campus: "Islamabad",
    department: "Computer Science",
    degreeProgram: "BS Software Engineering",
    academicSession: "2022-2026",
    currentSemester: 5,
    section: "A",
    ...overrides,
  };
}

function validTeacherProfile(overrides = {}) {
  return {
    facultyEmployeeId: "FAC-ISB-1001",
    campus: "Lahore",
    department: "Computer Science",
    designation: "Lecturer",
    contactNumber: "03001234567",
    teachingInformation: [
      {
        department: "Computer Science",
        degreeProgram: "BS Computer Science",
        semester: 3,
        subjectName: "Data Structures",
        courseCode: "CSC301",
        creditHours: 3,
        courseType: "Theory",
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
