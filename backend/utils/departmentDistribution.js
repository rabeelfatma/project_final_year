/**
 * Approved-student department distribution for the Admin dashboard donut.
 * Campus catalog comes from campusDepartments (same source as registration).
 */
const {
  CAMPUSES,
  normalizeCampus,
} = require("./campusDepartments");
const {
  COMSATS_VEHARI_UNIVERSITY,
} = require("./registrationCatalog");
const { approvedRoleFilter } = require("./approvedUserQuery");

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * @param {string|undefined|null} campusQuery
 * @returns {{
 *   match: object|null,
 *   campus: 'all'|string|null,
 *   campuses: string[],
 *   error?: string
 * }}
 */
function buildDepartmentDistributionMatch(campusQuery) {
  const campuses = CAMPUSES.slice();
  const base = { ...approvedRoleFilter("student") };
  const raw =
    typeof campusQuery === "string" ? campusQuery.trim() : "";

  if (!raw || raw.toLowerCase() === "all") {
    return { match: base, campus: "all", campuses };
  }

  const campus = normalizeCampus(raw);
  if (!campus) {
    return {
      match: null,
      campus: null,
      campuses,
      error: "Invalid campus",
    };
  }

  // COMSATS Vehari registrations store the full university label in `campus`.
  const campusPattern =
    campus === "Vehari"
      ? `^(${escapeRegex(campus)}|${escapeRegex(COMSATS_VEHARI_UNIVERSITY)})$`
      : `^${escapeRegex(campus)}$`;

  return {
    match: {
      ...base,
      campus: {
        $regex: campusPattern,
        $options: "i",
      },
    },
    campus,
    campuses,
  };
}

/**
 * Turn aggregation {_id, value} rows into API department segments.
 * Skips blank / null department ids and non-positive counts.
 */
function formatDepartmentDistributionRows(rows) {
  const cleaned = [];
  for (const row of rows || []) {
    const name =
      typeof row?._id === "string"
        ? row._id.trim()
        : row?._id != null
          ? String(row._id).trim()
          : "";
    const value = Number(row?.value) || 0;
    if (!name || value <= 0) continue;
    cleaned.push({ name, value });
  }

  cleaned.sort(
    (a, b) => b.value - a.value || a.name.localeCompare(b.name)
  );

  const totalStudents = cleaned.reduce((sum, d) => sum + d.value, 0);
  const departments = cleaned.map((d) => ({
    name: d.name,
    value: d.value,
    percentage:
      totalStudents === 0
        ? 0
        : Math.round((d.value / totalStudents) * 1000) / 10,
  }));

  return { totalStudents, departments };
}

const DEPARTMENT_DISTRIBUTION_PIPELINE_TAIL = Object.freeze([
  {
    $addFields: {
      _dept: {
        $trim: {
          input: {
            $cond: [
              { $eq: [{ $type: "$department" }, "string"] },
              "$department",
              "",
            ],
          },
        },
      },
    },
  },
  { $match: { _dept: { $ne: "" } } },
  { $group: { _id: "$_dept", value: { $sum: 1 } } },
  { $sort: { value: -1, _id: 1 } },
]);

function buildDepartmentDistributionPipeline(match) {
  return [{ $match: match }, ...DEPARTMENT_DISTRIBUTION_PIPELINE_TAIL];
}

module.exports = {
  escapeRegex,
  buildDepartmentDistributionMatch,
  formatDepartmentDistributionRows,
  buildDepartmentDistributionPipeline,
};
