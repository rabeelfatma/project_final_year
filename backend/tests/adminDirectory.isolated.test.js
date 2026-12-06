/**
 * Admin Students/Teachers directory search — isolated mocks only.
 * Never connects to quickcheck_rabeel_demo.
 */
const assert = require("node:assert/strict");
const { describe, it, beforeEach, afterEach } = require("node:test");
const fs = require("fs");
const path = require("path");

const {
  escapeRegex,
  buildStudentDirectoryQuery,
  buildTeacherDirectoryQuery,
  toAdminStudentRow,
  toAdminTeacherRow,
} = require("../utils/adminDirectoryQuery");
const { approvedRoleFilter } = require("../utils/approvedUserQuery");

const adminControllerPath = path.resolve(__dirname, "../controllers/adminController.js");
const userPath = path.resolve(__dirname, "../models/User.js");
const assignmentPath = path.resolve(__dirname, "../models/Assignment.js");
const adminDashPath = path.resolve(
  __dirname,
  "../../frontend/src/pages/dashboards/AdminDashboard.jsx"
);
const adminServicePath = path.resolve(
  __dirname,
  "../../frontend/src/services/adminService.js"
);
const routesPath = path.resolve(__dirname, "../routes/adminRoutes.js");

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("adminDirectoryQuery builders", () => {
  it("escapes regex metacharacters so raw input cannot inject operators", () => {
    assert.equal(escapeRegex("a+b(c)"), "a\\+b\\(c\\)");
    const built = buildStudentDirectoryQuery({ q: "fa22.*" });
    const clause = built.filter.$and.find((part) => part.$or);
    assert.ok(clause.$or.some((entry) => String(entry.name).includes("fa22\\.\\*")));
    assert.equal(built.filter.role, "student");
    assert.deepEqual(built.filter.approvalStatus.$nin, ["pending", "rejected"]);
  });

  it("builds student search across name/email/reg/campus/department/degree", () => {
    const built = buildStudentDirectoryQuery({
      q: " Ada ",
      campus: "Islamabad",
      department: "Computer Science",
      degreeProgram: "BS SE",
      page: "2",
      pageSize: "8",
    });
    assert.equal(built.q, "Ada");
    assert.equal(built.page, 2);
    assert.equal(built.pageSize, 8);
    assert.ok(built.filter.$and.length >= 3);
  });

  it("builds teacher search including subject name and course code paths", () => {
    const built = buildTeacherDirectoryQuery({
      q: "MKT-301",
      designation: "Lecturer",
    });
    const textClause = built.filter.$and.find((part) => part.$or);
    assert.ok(
      textClause.$or.some((entry) =>
        Object.prototype.hasOwnProperty.call(entry, "teachingInformation.courseCode")
      )
    );
    assert.ok(
      textClause.$or.some((entry) =>
        Object.prototype.hasOwnProperty.call(entry, "teachingInformation.subjectName")
      )
    );
    assert.equal(built.filter.role, "teacher");
  });

  it("maps complete student and teacher detail rows including teaching Course Code", () => {
    const student = toAdminStudentRow({
      _id: "s1",
      name: "Ada",
      email: "ada@example.com",
      registrationNumber: "FA22-BSE-001",
      campus: "Lahore",
      department: "Computer Science",
      degreeProgram: "BS SE",
      academicSession: "2022-2026",
      batch: "2022",
      currentSemester: 4,
      section: "A",
      approvalStatus: "approved",
      emailVerified: true,
      profilePicture: "uploads/a.png",
    });
    assert.equal(student.registrationNumber, "FA22-BSE-001");
    assert.equal(student.academicSession, "2022-2026");
    assert.equal(student.emailVerified, true);

    const teacher = toAdminTeacherRow({
      _id: "t1",
      name: "Tea",
      email: "tea@example.com",
      facultyEmployeeId: "FAC-1",
      campus: "Islamabad",
      department: "Computer Science",
      designation: "Lecturer",
      contactNumber: "03001234567",
      approvalStatus: "approved",
      emailVerified: true,
      teachingInformation: [
        {
          department: "Economics",
          degreeProgram: "BS Economics",
          semester: 5,
          subjectName: "Marketing",
          courseCode: "MKT-301",
          creditHours: 3,
          courseType: "Theory",
          section: "B",
          academicYear: "2026",
        },
      ],
    });
    assert.equal(teacher.teachingSubjects[0], "Marketing");
    assert.equal(teacher.teachingInformation[0].courseCode, "MKT-301");
    assert.equal(teacher.teachingInformation[0].department, "Economics");
  });
});

describe("adminController directory endpoints (mocked User)", () => {
  let adminCtrl;
  let storedUsers;
  let lastFilter;

  beforeEach(() => {
    storedUsers = [];
    lastFilter = null;
    delete require.cache[adminControllerPath];
    delete require.cache[userPath];
    delete require.cache[assignmentPath];

    require.cache[assignmentPath] = {
      id: assignmentPath,
      filename: assignmentPath,
      loaded: true,
      exports: { countDocuments: async () => 0, find: () => ({ select: () => ({ lean: async () => [] }) }) },
    };

    require.cache[userPath] = {
      id: userPath,
      filename: userPath,
      loaded: true,
      exports: {
        countDocuments: async (filter) => {
          lastFilter = filter;
          return storedUsers.filter((user) => matchesFilter(user, filter)).length;
        },
        find(filter) {
          lastFilter = filter;
          let rows = storedUsers.filter((user) => matchesFilter(user, filter));
          const chain = {
            select() {
              return chain;
            },
            sort() {
              return chain;
            },
            skip(n) {
              rows = rows.slice(n);
              return chain;
            },
            limit(n) {
              rows = rows.slice(0, n);
              return chain;
            },
            lean: async () => rows,
          };
          return chain;
        },
      },
    };

    adminCtrl = require("../controllers/adminController");
  });

  afterEach(() => {
    delete require.cache[adminControllerPath];
    delete require.cache[userPath];
    delete require.cache[assignmentPath];
  });

  function matchesFilter(user, filter) {
    if (!filter) return true;
    if (filter.role && user.role !== filter.role) return false;
    if (filter.approvalStatus?.$nin) {
      const status = user.approvalStatus == null || user.approvalStatus === ""
        ? "approved"
        : user.approvalStatus;
      if (filter.approvalStatus.$nin.includes(status)) return false;
    }
    if (Array.isArray(filter.$and)) {
      return filter.$and.every((clause) => matchClause(user, clause));
    }
    return true;
  }

  function matchClause(user, clause) {
    if (clause.$or) return clause.$or.some((part) => matchClause(user, part));
    const [[field, value]] = Object.entries(clause);
    if (value instanceof RegExp) {
      if (field.includes(".")) {
        const [root, child] = field.split(".");
        const list = Array.isArray(user[root]) ? user[root] : [];
        return list.some((entry) => value.test(String(entry?.[child] || "")));
      }
      return value.test(String(user[field] || ""));
    }
    return true;
  }

  it("returns approved students only and supports name/email/reg search", async () => {
    storedUsers = [
      {
        _id: "s-approved",
        role: "student",
        name: "Ada Lovelace",
        email: "ada@example.com",
        registrationNumber: "FA22-BSE-042",
        campus: "Islamabad",
        department: "Computer Science",
        degreeProgram: "BS SE",
        approvalStatus: "approved",
        emailVerified: true,
      },
      {
        _id: "s-pending",
        role: "student",
        name: "Pending Pat",
        email: "pending@example.com",
        registrationNumber: "FA22-BSE-099",
        approvalStatus: "pending",
      },
      {
        _id: "s-rejected",
        role: "student",
        name: "Rejected Ray",
        email: "rej@example.com",
        approvalStatus: "rejected",
      },
    ];

    const all = mockRes();
    await adminCtrl.getAllStudents({ query: {} }, all);
    assert.equal(all.statusCode, 200);
    assert.equal(all.body.total, 1);
    assert.equal(all.body.users[0].name, "Ada Lovelace");
    assert.ok(lastFilter.approvalStatus.$nin.includes("pending"));

    const byReg = mockRes();
    await adminCtrl.getAllStudents({ query: { q: "bse-042" } }, byReg);
    assert.equal(byReg.body.total, 1);
    assert.equal(byReg.body.users[0].registrationNumber, "FA22-BSE-042");

    const byEmail = mockRes();
    await adminCtrl.getAllStudents({ query: { q: "ADA@" } }, byEmail);
    assert.equal(byEmail.body.total, 1);
  });

  it("returns approved teachers only and searches faculty id / course code", async () => {
    storedUsers = [
      {
        _id: "t-approved",
        role: "teacher",
        name: "Grace Hopper",
        email: "grace@example.com",
        facultyEmployeeId: "FAC-ISB-9",
        campus: "Islamabad",
        department: "Computer Science",
        designation: "Professor",
        approvalStatus: "approved",
        teachingInformation: [
          {
            department: "Economics",
            subjectName: "Marketing",
            courseCode: "MKT-301",
          },
        ],
      },
      {
        _id: "t-pending",
        role: "teacher",
        name: "Pending Teach",
        approvalStatus: "pending",
        facultyEmployeeId: "FAC-PENDING",
      },
    ];

    const all = mockRes();
    await adminCtrl.getAllTeachers({ query: {} }, all);
    assert.equal(all.body.total, 1);
    assert.equal(all.body.users[0].facultyEmployeeId, "FAC-ISB-9");
    assert.equal(all.body.users[0].teachingInformation[0].courseCode, "MKT-301");

    const byCode = mockRes();
    await adminCtrl.getAllTeachers({ query: { q: "mkt-301" } }, byCode);
    assert.equal(byCode.body.total, 1);

    const byFaculty = mockRes();
    await adminCtrl.getAllTeachers({ query: { q: "fac-isb" } }, byFaculty);
    assert.equal(byFaculty.body.total, 1);
  });

  it("paginates with fixed page size 8 and recalculates pages from total", async () => {
    storedUsers = Array.from({ length: 17 }, (_, i) => ({
      _id: `s-${i}`,
      role: "student",
      name: `Student ${i}`,
      email: `s${i}@example.com`,
      registrationNumber: `FA22-${String(i).padStart(3, "0")}`,
      campus: "Lahore",
      department: "Computer Science",
      degreeProgram: "BS CS",
      approvalStatus: "approved",
    }));

    const page1 = mockRes();
    await adminCtrl.getAllStudents({ query: { page: "1" } }, page1);
    assert.equal(page1.statusCode, 200);
    assert.equal(page1.body.total, 17);
    assert.equal(page1.body.pageSize, 8);
    assert.equal(page1.body.totalPages, 3);
    assert.equal(page1.body.users.length, 8);

    const page3 = mockRes();
    await adminCtrl.getAllStudents({ query: { page: "3" } }, page3);
    assert.equal(page3.body.page, 3);
    assert.equal(page3.body.users.length, 1);

    const empty = mockRes();
    await adminCtrl.getAllStudents({ query: { q: "zzzz-no-match" } }, empty);
    assert.equal(empty.body.total, 0);
    assert.equal(empty.body.totalPages, 0);
    assert.equal(empty.body.users.length, 0);
  });

  it("search still matches across campus/department/degree without filter dropdowns", async () => {
    storedUsers = [
      {
        _id: "s-lahore",
        role: "student",
        name: "Lahore Student",
        email: "lahore@example.com",
        registrationNumber: "FA22-001",
        campus: "Lahore",
        department: "Computer Science",
        degreeProgram: "BS SE",
        approvalStatus: "approved",
      },
      {
        _id: "s-wah",
        role: "student",
        name: "Wah Student",
        email: "wah@example.com",
        registrationNumber: "FA22-002",
        campus: "Wah",
        department: "Mathematics",
        degreeProgram: "BS Math",
        approvalStatus: "approved",
      },
    ];
    const byCampus = mockRes();
    await adminCtrl.getAllStudents({ query: { q: "lahore" } }, byCampus);
    assert.equal(byCampus.body.total, 1);
    assert.equal(byCampus.body.users[0]._id, "s-lahore");

    const byDegree = mockRes();
    await adminCtrl.getAllStudents({ query: { q: "bs math" } }, byDegree);
    assert.equal(byDegree.body.total, 1);
    assert.equal(byDegree.body.users[0]._id, "s-wah");
  });

  it("excludes pending/rejected from insights teacher/student totals", async () => {
    storedUsers = [
      { _id: "1", role: "student", approvalStatus: "approved" },
      { _id: "2", role: "student", approvalStatus: "pending" },
      { _id: "3", role: "teacher", approvalStatus: "approved" },
      { _id: "4", role: "teacher", approvalStatus: "rejected" },
    ];
    // countDocuments is called with different filters; reimplement for insights.
    const User = require("../models/User");
    User.countDocuments = async (filter = {}) =>
      storedUsers.filter((user) => matchesFilter(user, filter)).length;
    User.find = () => ({
      select() {
        return { lean: async () => [] };
      },
    });

    const res = mockRes();
    await adminCtrl.getSystemInsights({}, res);
    assert.equal(res.body.totalStudents, 1);
    assert.equal(res.body.totalTeachers, 1);
    assert.deepEqual(approvedRoleFilter("student").approvalStatus.$nin, [
      "pending",
      "rejected",
    ]);
  });
});

describe("frontend directory contracts", () => {
  it("AdminDashboard uses compact directory tables with page-scoped selection", () => {
    const src = fs.readFileSync(adminDashPath, "utf8");
    assert.match(src, /DirectoryManagementPanel/);
    assert.match(src, /SearchField/);
    assert.match(src, /DIRECTORY_PAGE_SIZE\s*=\s*8/);
    assert.match(src, /Search students\.\.\./);
    assert.match(src, /Search teachers\.\.\./);
    assert.match(src, /qc-submissions-pagination/);
    assert.match(src, /Showing \{range\.from\}–\{range\.to\} of \{range\.total\}/);
    assert.match(src, /goToPreviousSubmissionPage/);
    assert.match(src, /goToNextSubmissionPage/);
    assert.match(src, /Registration Number/);
    assert.match(src, /Faculty\/Employee ID/);
    assert.match(src, /Program \/ Degree Program/);
    assert.match(src, /Personal Information/);
    assert.match(src, /Registration Information/);
    assert.match(src, /Academic Information/);
    assert.match(src, /printStudentRegistrationProfile/);
    assert.match(src, /shareOrDownloadStudentRegistrationProfile/);
    assert.match(src, /downloadStudentRegistrationProfile/);
    assert.match(src, /printTeacherRegistrationProfile/);
    assert.match(src, /shareOrDownloadTeacherRegistrationProfile/);
    assert.match(src, /downloadTeacherRegistrationProfile/);
    assert.match(src, /label: 'Print'/);
    assert.match(src, /label: 'Download PDF'/);
    assert.match(src, /label: 'Share'/);
    assert.doesNotMatch(src, /Share sheet opened/);
    assert.doesNotMatch(src, /Share \/ Download PDF/);
    assert.doesNotMatch(src, /Primary Degree Program/);
    assert.doesNotMatch(src, /Primary Semester/);
    assert.doesNotMatch(src, /Primary Subject/);
    assert.doesNotMatch(src, /qc-directory-teaching__scroll/);
    assert.doesNotMatch(src, /Show \$\{teaching\.length/);
    assert.match(src, /Teaching Information/);
    assert.match(src, /Course Code/);
    assert.match(src, /Employment Information/);
    assert.match(src, /qc-directory-toast/);
    assert.match(src, /selectionMode/);
    assert.match(src, /Select all on this page/);
    assert.match(src, /Delete Selected/);
    assert.match(src, /Delete All/);
    assert.match(src, /Exit selection/);
    assert.match(src, /onBulkDelete/);
    assert.match(src, /qc-directory-row-selected/);
    assert.doesNotMatch(src, /Clear filters/);
    assert.doesNotMatch(src, /min-w-\[980px\]/);
    assert.doesNotMatch(src, /Teaching Subjects/);
    assert.doesNotMatch(src, /Search students\.\.\.[^`]{0,120}All campuses/i);
    assert.doesNotMatch(src, /faculty ID, campus, department, designation/);
  });

  it("adminService and routes expose /students and paginated directory clients", () => {
    const service = fs.readFileSync(adminServicePath, "utf8");
    const routes = fs.readFileSync(routesPath, "utf8");
    assert.match(service, /getAllStudents/);
    assert.match(service, /\/students/);
    assert.match(service, /normalizeDirectoryPayload/);
    assert.match(service, /pageSize:\s*8/);
    assert.match(routes, /\/students/);
    assert.match(routes, /getAllStudents/);
  });
});
