/**
 * Department distribution helpers + admin controller wiring — isolated mocks only.
 * Never connects to quickcheck_rabeel_demo.
 */
const assert = require("node:assert/strict");
const { describe, it, beforeEach, afterEach } = require("node:test");
const fs = require("fs");
const path = require("path");

const {
  buildDepartmentDistributionMatch,
  formatDepartmentDistributionRows,
  buildDepartmentDistributionPipeline,
} = require("../utils/departmentDistribution");
const { CAMPUSES, departmentsForCampus } = require("../utils/campusDepartments");
const { approvedRoleFilter } = require("../utils/approvedUserQuery");

const adminControllerPath = path.resolve(
  __dirname,
  "../controllers/adminController.js"
);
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

describe("departmentDistribution helpers", () => {
  it("builds All Campuses match as approved students only", () => {
    const built = buildDepartmentDistributionMatch("all");
    assert.equal(built.campus, "all");
    assert.deepEqual(built.match, approvedRoleFilter("student"));
    assert.deepEqual(built.campuses, CAMPUSES.slice());
    assert.equal(built.error, undefined);
  });

  it("normalizes campus and rejects unknown campuses", () => {
    const vehari = buildDepartmentDistributionMatch("  vehari  ");
    assert.equal(vehari.campus, "Vehari");
    assert.equal(vehari.match.role, "student");
    assert.deepEqual(vehari.match.approvalStatus.$nin, ["pending", "rejected"]);
    assert.match(String(vehari.match.campus.$regex), /Vehari/);

    const bad = buildDepartmentDistributionMatch("Unknown Campus");
    assert.equal(bad.match, null);
    assert.equal(bad.error, "Invalid campus");
    assert.ok(bad.campuses.includes("Vehari"));
  });

  it("formats rows with percentages and skips blank departments", () => {
    const formatted = formatDepartmentDistributionRows([
      { _id: "Computer Science", value: 3 },
      { _id: "  ", value: 5 },
      { _id: null, value: 2 },
      { _id: "Management Sciences", value: 1 },
      { _id: "Economics", value: 0 },
    ]);
    assert.equal(formatted.totalStudents, 4);
    assert.deepEqual(formatted.departments, [
      { name: "Computer Science", value: 3, percentage: 75 },
      { name: "Management Sciences", value: 1, percentage: 25 },
    ]);
  });

  it("returns empty results safely", () => {
    const formatted = formatDepartmentDistributionRows([]);
    assert.equal(formatted.totalStudents, 0);
    assert.deepEqual(formatted.departments, []);
  });

  it("pipeline starts with match then trims invalid departments", () => {
    const pipeline = buildDepartmentDistributionPipeline({
      role: "student",
    });
    assert.equal(pipeline[0].$match.role, "student");
    assert.ok(pipeline.some((stage) => stage.$group));
  });

  it("Vehari catalog includes more than CS/SE abbreviations", () => {
    const depts = departmentsForCampus("Vehari");
    assert.ok(depts.includes("Computer Science"));
    assert.ok(depts.includes("Management Sciences"));
    assert.ok(depts.includes("Biotechnology"));
    assert.ok(!depts.includes("CS"));
    assert.ok(!depts.includes("SE"));
    assert.ok(depts.length > 2);
  });
});

describe("getDepartmentDistribution controller", () => {
  let adminCtrl;
  let originalUser;
  let originalAssignment;
  let aggregateCalls;

  beforeEach(() => {
    aggregateCalls = [];
    delete require.cache[adminControllerPath];
    delete require.cache[userPath];
    delete require.cache[assignmentPath];

    originalUser = require.cache[userPath];
    originalAssignment = require.cache[assignmentPath];

    require.cache[userPath] = {
      id: userPath,
      filename: userPath,
      loaded: true,
      exports: {
        aggregate: async (pipeline) => {
          aggregateCalls.push(pipeline);
          return [];
        },
        countDocuments: async () => 0,
        find: () => ({
          select() {
            return { lean: async () => [] };
          },
        }),
      },
    };
    require.cache[assignmentPath] = {
      id: assignmentPath,
      filename: assignmentPath,
      loaded: true,
      exports: {
        countDocuments: async () => 0,
        find: () => ({
          select() {
            return { lean: async () => [] };
          },
        }),
      },
    };

    adminCtrl = require("../controllers/adminController");
  });

  afterEach(() => {
    delete require.cache[adminControllerPath];
    if (originalUser) require.cache[userPath] = originalUser;
    else delete require.cache[userPath];
    if (originalAssignment) require.cache[assignmentPath] = originalAssignment;
    else delete require.cache[assignmentPath];
  });

  it("returns campuses and empty departments when no students match", async () => {
    const res = mockRes();
    await adminCtrl.getDepartmentDistribution({ query: { campus: "all" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.campus, "all");
    assert.deepEqual(res.body.campuses, CAMPUSES.slice());
    assert.equal(res.body.totalStudents, 0);
    assert.deepEqual(res.body.departments, []);
    assert.deepEqual(res.body.pieData, []);
    assert.equal(aggregateCalls.length, 1);
  });

  it("filters by Vehari and maps aggregation rows", async () => {
    require.cache[userPath].exports.aggregate = async (pipeline) => {
      aggregateCalls.push(pipeline);
      const match = pipeline[0].$match;
      assert.equal(match.role, "student");
      assert.match(String(match.campus.$regex), /Vehari/i);
      return [
        { _id: "Computer Science", value: 2 },
        { _id: "Humanities", value: 2 },
        { _id: "Economics", value: 1 },
      ];
    };
    delete require.cache[adminControllerPath];
    adminCtrl = require("../controllers/adminController");

    const res = mockRes();
    await adminCtrl.getDepartmentDistribution(
      { query: { campus: "Vehari" } },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.campus, "Vehari");
    assert.equal(res.body.totalStudents, 5);
    assert.equal(res.body.departments.length, 3);
    assert.ok(
      res.body.departments.every((d) => d.name !== "CS" && d.name !== "SE")
    );
    assert.equal(
      res.body.departments.find((d) => d.name === "Computer Science").percentage,
      40
    );
  });

  it("rejects invalid campus with 400", async () => {
    const res = mockRes();
    await adminCtrl.getDepartmentDistribution(
      { query: { campus: "NotACampus" } },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.totalStudents, 0);
    assert.equal(aggregateCalls.length, 0);
  });

  it("insights no longer hardcodes CS/SE pie counts", async () => {
    const src = fs.readFileSync(adminControllerPath, "utf8");
    assert.doesNotMatch(src, /department:\s*['"]CS['"]/);
    assert.doesNotMatch(src, /department:\s*['"]SE['"]/);
    assert.doesNotMatch(src, /CS Dept/);
    assert.match(src, /getDepartmentDistribution/);
  });
});

describe("frontend department distribution contracts", () => {
  it("exposes department-distribution route and adminService client", () => {
    const routes = fs.readFileSync(routesPath, "utf8");
    const service = fs.readFileSync(adminServicePath, "utf8");
    assert.match(routes, /insights\/department-distribution/);
    assert.match(routes, /getDepartmentDistribution/);
    assert.match(service, /getDepartmentDistribution/);
    assert.match(service, /insights\/department-distribution/);
  });

  it("AdminDashboard locks Department Distribution to Vehari Campus", () => {
    const src = fs.readFileSync(adminDashPath, "utf8");
    assert.match(src, /Department Distribution/);
    assert.match(src, /Approved students at Vehari Campus by department/);
    assert.match(src, /VEHARI_DEPT_CAMPUS/);
    assert.match(src, /getDepartmentDistribution\(VEHARI_DEPT_CAMPUS\)/);
    assert.match(src, /No approved students at Vehari Campus yet/);
    assert.match(src, /deptDistribution/);
    assert.doesNotMatch(src, /All Campuses/);
    assert.doesNotMatch(src, /dept-campus-filter/);
    assert.doesNotMatch(src, /CS Dept/);
    assert.doesNotMatch(src, /SE Dept/);
  });
});
