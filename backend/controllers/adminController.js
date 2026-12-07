const User = require('../models/User');
const Assignment = require('../models/Assignment');
const {
    validatePasswordInput,
    hashPassword,
    toPublicUser,
    normalizeRole,
} = require('../utils/authPassword');
const { approvedRoleFilter } = require('../utils/approvedUserQuery');
const {
    sanitizeRejectionReason,
    currentAttempt,
    submittedAtFor,
    buildHistoryEntry,
    toAdminRegistrationRequest,
    ADMIN_REGISTRATION_REQUEST_SELECT,
} = require('../utils/registrationApplication');
const {
    buildStudentDirectoryQuery,
    buildTeacherDirectoryQuery,
    toAdminStudentRow,
    toAdminTeacherRow,
} = require('../utils/adminDirectoryQuery');
const {
    buildDepartmentDistributionMatch,
    buildDepartmentDistributionPipeline,
    formatDepartmentDistributionRows,
} = require('../utils/departmentDistribution');

/* =========================================================
   1. DASHBOARD INSIGHTS
========================================================= */
exports.getSystemInsights = async (req, res) => {
    try {
        const totalUsers = await User.countDocuments();
        // Dashboard counts match Students/Teachers pages (approved-only).
        const totalTeachers = await User.countDocuments(approvedRoleFilter('teacher'));
        const totalStudents = await User.countDocuments(approvedRoleFilter('student'));
        const totalAssignments = await Assignment.countDocuments();

        // Department distribution is loaded from /insights/department-distribution
        // (campus-filterable, approved students only). Keep pieData empty for compat.
        const pieData = [];

        // Real six-month user/assignment history instead of fabricated chart values.
        const now = new Date();
        const months = [];
        for (let i = 5; i >= 0; i -= 1) {
            const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
            months.push({
                name: start.toLocaleString('en-US', { month: 'short' }),
                start,
                end
            });
        }

        const [users, assignments] = await Promise.all([
            User.find({}).select('createdAt').lean(),
            Assignment.find({}).select('createdAt').lean()
        ]);

        const chartData = months.map((month) => ({
            name: month.name,
            users: users.filter((u) => u.createdAt >= month.start && u.createdAt < month.end).length
        }));

        let runningUsers = 0;
        chartData.forEach((item) => {
            runningUsers += item.users;
            item.users = runningUsers;
        });

        const assignmentBarData = months.map((month) => ({
            name: month.name,
            assignments: assignments.filter((a) => a.createdAt >= month.start && a.createdAt < month.end).length
        }));

        res.json({
            totalUsers,
            totalTeachers,
            totalStudents,
            totalAssignments,
            chartData,
            assignmentBarData,
            pieData
        });
    } catch (err) {
        console.error('INSIGHTS ERROR:', err);
        res.status(500).json({ message: 'Error fetching insights', error: err.message });
    }
};

/* =========================================================
   1b. DEPARTMENT DISTRIBUTION (approved students, campus filter)
========================================================= */
exports.getDepartmentDistribution = async (req, res) => {
    try {
        const built = buildDepartmentDistributionMatch(req.query?.campus);
        if (!built.match) {
            return res.status(400).json({
                message: built.error || 'Invalid campus',
                campus: null,
                campuses: built.campuses,
                totalStudents: 0,
                departments: [],
                pieData: [],
            });
        }

        const rows = await User.aggregate(
            buildDepartmentDistributionPipeline(built.match)
        );
        const formatted = formatDepartmentDistributionRows(rows);

        res.json({
            campus: built.campus,
            campuses: built.campuses,
            totalStudents: formatted.totalStudents,
            departments: formatted.departments,
            pieData: formatted.departments,
        });
    } catch (err) {
        console.error('DEPARTMENT DISTRIBUTION ERROR:', err);
        res.status(500).json({
            message: 'Error fetching department distribution',
            error: err.message,
        });
    }
};

/* =========================================================
   2. TEACHERS — approved-only directory with search/filters/pagination
========================================================= */
exports.getAllTeachers = async (req, res) => {
    try {
        const built = buildTeacherDirectoryQuery(req.query || {});
        const { filter, pageSize, select } = built;
        const total = await User.countDocuments(filter);
        const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
        const page =
            totalPages === 0 ? 1 : Math.min(Math.max(1, built.page), totalPages);
        const skip = (page - 1) * pageSize;

        const rows = await User.find(filter)
            .select(select)
            .sort({ name: 1, createdAt: -1 })
            .skip(skip)
            .limit(pageSize)
            .lean();

        const users = rows.map(toAdminTeacherRow).filter(Boolean);

        res.json({
            users,
            // Backward-compatible array alias for older clients.
            teachers: users,
            total,
            page,
            pageSize,
            totalPages,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Error fetching teachers" });
    }
};

/* =========================================================
   3. STUDENTS — approved-only directory with search/pagination
========================================================= */
exports.getAllStudents = async (req, res) => {
    try {
        const built = buildStudentDirectoryQuery(req.query || {});
        const { filter, pageSize, select } = built;
        const total = await User.countDocuments(filter);
        const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
        const page =
            totalPages === 0 ? 1 : Math.min(Math.max(1, built.page), totalPages);
        const skip = (page - 1) * pageSize;

        const rows = await User.find(filter)
            .select(select)
            .sort({ name: 1, createdAt: -1 })
            .skip(skip)
            .limit(pageSize)
            .lean();

        const users = rows.map(toAdminStudentRow).filter(Boolean);

        res.json({
            users,
            students: users,
            total,
            page,
            pageSize,
            totalPages,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Error fetching students" });
    }
};

/** @deprecated Prefer getAllStudents — kept for older admin clients. */
exports.getRecentUsers = async (req, res) => {
    return exports.getAllStudents(req, res);
};

/* =========================================================
   4. ASSIGNMENTS
========================================================= */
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

/**
 * Prefer profile degreeProgram/program, else unique programs from teachingInformation.
 * Returns null when no real program exists (UI shows Not available — never invent).
 */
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
        const program = String(entry?.degreeProgram || entry?.program || "").trim();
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
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
        "application/vnd.ms-powerpoint": "ppt",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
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
    const fromName = extensionFromFileName(displayName || assignment?.originalFileName);
    return fromName ? fromName.toUpperCase() : null;
}

/** Public display name only — never return storage keys/paths. */
function resolveAssignmentQuestionFileName(assignment) {
    const original = String(assignment?.originalFileName || "").trim();
    if (original) return original;
    const hasStored = Boolean(
        String(assignment?.file || "").trim() || String(assignment?.fileUrl || "").trim()
    );
    if (!hasStored) return "";
    const ext = mimeExtensionHint(assignment?.fileMimeType);
    return ext ? `assignment.${ext}` : "assignment";
}

function assignmentHasQuestionFile(assignment) {
    return Boolean(
        String(assignment?.file || "").trim() ||
            String(assignment?.fileUrl || "").trim() ||
            String(assignment?.originalFileName || "").trim()
    );
}

exports.getAllAssignments = async (req, res) => {
    try {
        // Admin scope only: omit Admin-hidden rows. Teacher/Student queries ignore this flag.
        // Teachers store programs in teachingInformation (top-level program/degreeProgram are cleared).
        const assignments = await Assignment.find({
            $or: [
                { hiddenFromAdminAt: null },
                { hiddenFromAdminAt: { $exists: false } },
            ],
        })
            .populate({
                path: "teacher",
                select:
                    "name email department program degreeProgram teachingInformation subject",
            })
            .lean();

        const formatted = assignments.map((a) => {
            const department = resolveTeacherDepartment(a.teacher);
            const teacherProgram = resolveTeacherProgram(a.teacher);
            const hasFile = assignmentHasQuestionFile(a);
            const originalFileName = resolveAssignmentQuestionFileName(a);
            return {
                _id: a._id,
                title: a.title || "",
                description: a.description || "",
                startDate: a.startDate || null,
                deadline: a.deadline || null,
                status: a.status || "",
                points: a.points ?? null,
                // Booleans + public names only — never expose storage keys to the Admin client.
                hasFile,
                originalFileName: hasFile ? originalFileName : "",
                fileMimeType: a.fileMimeType || "",
                fileType: hasFile
                    ? resolveAssignmentFileType(a, originalFileName)
                    : null,
                teacherName: String(a.teacher?.name || "").trim() || null,
                teacherEmail: String(a.teacher?.email || "").trim() || null,
                department,
                teacherProgram,
                program: teacherProgram,
            };
        });

        res.json(formatted);
    } catch (err) {
        console.error("ASSIGNMENT FETCH ERROR:", err);
        res.status(500).json({ message: "Error fetching assignments" });
    }
};

/* =========================================================
   5. ADD USER
========================================================= */
exports.addUser = async (req, res) => {
    try {
        const { name, email, password, role, subject, department, registrationNumber } = req.body;
        const userRole = normalizeRole(role);

        // Admin dashboard CRUD path may only create students/teachers.
        // Additional admins use /auth/signup with an authenticated admin JWT.
        if (userRole !== "student" && userRole !== "teacher") {
            return res.status(400).json({
                message: "Only student or teacher accounts can be created here",
            });
        }

        const exists = await User.findOne({ email });
        if (exists) return res.status(400).json({ message: "User already exists" });

        const passwordCheck = validatePasswordInput(password);
        if (!passwordCheck.ok) {
            return res.status(400).json({ message: passwordCheck.message });
        }

        const newUser = new User({
            name,
            email,
            password: await hashPassword(passwordCheck.password),
            role: userRole,
            subject: userRole === "teacher" ? subject : undefined,
        });

        // Department is optional; never force CS. CS/SE remain valid when supplied.
        if (typeof department === "string" && department.trim()) {
            newUser.department = department.trim();
        }

        if (userRole === "student" && registrationNumber) {
            newUser.registrationNumber = registrationNumber;
        }

        await newUser.save();
        res.status(201).json(toPublicUser(newUser));

    } catch (err) {
        console.error("ADD USER ERROR:", err.message);
        res.status(400).json({ message: "User creation failed" });
    }
};

/* =========================================================
   6. UPDATE USER
========================================================= */
exports.updateUser = async (req, res) => {
    try {
        const update = { ...req.body };
        // Clients must not forge session-invalidation fields.
        delete update.tokenVersion;
        delete update.passwordChangedAt;
        delete update._id;
        delete update.id;

        const updateQuery = { $set: update };
        if (Object.prototype.hasOwnProperty.call(update, "password")) {
            const passwordCheck = validatePasswordInput(update.password);
            if (!passwordCheck.ok) {
                return res.status(400).json({ message: passwordCheck.message });
            }
            update.password = await hashPassword(passwordCheck.password);
            update.passwordChangedAt = new Date();
            updateQuery.$inc = { tokenVersion: 1 };
        }

        const updatedUser = await User.findByIdAndUpdate(
            req.params.id,
            updateQuery,
            { new: true, runValidators: true }
        ).select('-password');

        res.json(updatedUser);
    } catch (err) {
        console.error(err);
        res.status(400).json({ message: "Update failed" });
    }
};

/* =========================================================
   7. DELETE USER
========================================================= */
exports.deleteUser = async (req, res) => {
    try {
        const existing = await User.findById(req.params.id).select("role");
        if (!existing) {
            return res.status(404).json({ message: "User not found" });
        }
        // Protect administrator accounts from directory / bulk deletion.
        if (existing.role === "admin") {
            return res.status(403).json({
                message: "Administrator accounts cannot be deleted here.",
            });
        }
        await User.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        console.error(err);
        res.status(400).json({ message: "Delete failed" });
    }
};

/* =========================================================
   8. TOGGLE LOGIN
========================================================= */
exports.toggleLoginAccess = async (req, res) => {
    try {
        const { status } = req.body;
        await User.updateMany(
            { role: { $ne: 'admin' } },
            { isAllowedLogin: status }
        );
        res.json({ message: `Access ${status ? 'enabled' : 'disabled'} for all users` });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Failed to update access" });
    }
};

/**
 * Admin-dashboard-only removal (soft hide).
 * Does NOT delete the Assignment document, submissions, grades, or reports.
 * Teacher and Student visibility remain unchanged.
 */
exports.deleteAssignment = async (req, res) => {
    try {
        const updated = await Assignment.findOneAndUpdate(
            {
                _id: req.params.id,
                $or: [
                    { hiddenFromAdminAt: null },
                    { hiddenFromAdminAt: { $exists: false } },
                ],
            },
            {
                $set: {
                    hiddenFromAdminAt: new Date(),
                    hiddenFromAdminBy: req.user?._id || null,
                },
            },
            { new: true }
        ).select("_id title");
        if (!updated) {
            return res.status(404).json({
                message: "Assignment not found in Admin dashboard scope.",
                code: "ADMIN_ASSIGNMENT_NOT_FOUND",
            });
        }
        res.json({
            message:
                "Assignment removed from the Admin dashboard only. Teacher and student records were not deleted.",
            code: "ADMIN_ASSIGNMENT_HIDDEN",
            id: updated._id,
        });
    } catch (err) {
        console.error("DELETE ASSIGNMENT ERROR:", err);
        res.status(400).json({ message: "Assignment delete failed" });
    }
};

/** Bulk Admin-only hide. Never hard-deletes assignments or related records. */
exports.hideAssignmentsBulk = async (req, res) => {
    try {
        const scopeAll = String(req.body?.scope || "").toLowerCase() === "all";
        const ids = [
            ...new Set(
                (Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).filter(Boolean)
            ),
        ].slice(0, 500);

        const filter = {
            $or: [
                { hiddenFromAdminAt: null },
                { hiddenFromAdminAt: { $exists: false } },
            ],
        };
        if (!scopeAll) {
            if (!ids.length) {
                return res.status(400).json({
                    success: false,
                    message: "Select at least one assignment.",
                    code: "NO_ASSIGNMENTS_SELECTED",
                });
            }
            filter._id = { $in: ids };
        }

        const result = await Assignment.updateMany(filter, {
            $set: {
                hiddenFromAdminAt: new Date(),
                hiddenFromAdminBy: req.user?._id || null,
            },
        });

        res.json({
            success: true,
            hidden: result.modifiedCount || 0,
            message:
                "Selected assignments were removed from the Admin dashboard only. Teacher and student records were not deleted.",
            code: "ADMIN_ASSIGNMENTS_HIDDEN",
        });
    } catch (err) {
        console.error("BULK HIDE ASSIGNMENTS ERROR:", err);
        res.status(400).json({
            success: false,
            message: "Unable to remove assignments from Admin dashboard.",
        });
    }
};

/* =========================================================
   QC-17A — PUBLIC REGISTRATION REQUESTS (Admin only)
========================================================= */
exports.listRegistrationRequests = async (req, res) => {
    try {
        const status = String(req.query.status || "pending").toLowerCase().trim();
        const filter = { role: { $in: ["teacher", "student"] } };
        if (["pending", "approved", "rejected"].includes(status)) {
            filter.approvalStatus = status;
        } else if (status !== "all") {
            filter.approvalStatus = "pending";
        }

        const users = await User.find(filter)
            .select(ADMIN_REGISTRATION_REQUEST_SELECT)
            .sort({ lastSubmittedAt: -1, createdAt: -1 })
            .lean();

        const pendingBase = {
            role: { $in: ["teacher", "student"] },
            approvalStatus: "pending",
        };
        const [readyForApprovalCount, awaitingVerificationCount, totalPendingCount] =
            await Promise.all([
                User.countDocuments({ ...pendingBase, emailVerified: true }),
                User.countDocuments({
                    ...pendingBase,
                    emailVerified: { $ne: true },
                }),
                User.countDocuments(pendingBase),
            ]);

        // pendingCount remains "ready for Admin approval" (verified + pending).
        const pendingCount = readyForApprovalCount;

        res.json({
            requests: users.map((u) => toAdminRegistrationRequest(u)),
            pendingCount,
            readyForApprovalCount,
            awaitingVerificationCount,
            totalPendingCount,
        });
    } catch (err) {
        console.error("LIST REGISTRATION REQUESTS ERROR:", err);
        res.status(500).json({ message: "Failed to load registration requests" });
    }
};

/** Single Application Details payload — always includes full registration profile fields. */
exports.getRegistrationRequest = async (req, res) => {
    try {
        const id = String(req.params.id || "").trim();
        if (!id) {
            return res.status(400).json({ message: "Registration request id is required." });
        }

        const user = await User.findById(id)
            .select(ADMIN_REGISTRATION_REQUEST_SELECT)
            .lean();

        if (!user || !["teacher", "student"].includes(user.role)) {
            return res.status(404).json({ message: "Registration request not found." });
        }

        return res.json(toAdminRegistrationRequest(user));
    } catch (err) {
        console.error("GET REGISTRATION REQUEST ERROR:", err);
        return res.status(500).json({ message: "Failed to load registration request" });
    }
};

exports.approveRegistrationRequest = async (req, res) => {
    try {
        const existing = await User.findById(req.params.id)
            .select(
                "name email role approvalStatus emailVerified applicationAttempt lastSubmittedAt createdAt previousName previousEmail previousRole pendingEmail"
            )
            .lean();
        if (!existing || !["teacher", "student"].includes(existing.role)) {
            return res.status(409).json({
                message: "Request not found or is no longer pending.",
            });
        }
        if (existing.approvalStatus !== "pending") {
            return res.status(409).json({
                message: "Request not found or is no longer pending.",
            });
        }
        if (existing.emailVerified !== true) {
            return res.status(409).json({
                message: "Applicant must verify their email before Admin approval.",
            });
        }

        const decidedAt = new Date();
        const historyEntry = buildHistoryEntry({
            attempt: currentAttempt(existing),
            submittedAt: submittedAtFor(existing),
            decision: "approved",
            rejectionReason: null,
            decidedBy: req.user._id,
            decidedAt,
            name: existing.name,
            email: existing.email,
            role: existing.role,
            previousName: existing.previousName,
            previousEmail: existing.previousEmail,
            previousRole: existing.previousRole,
        });

        const updated = await User.findOneAndUpdate(
            {
                _id: req.params.id,
                role: { $in: ["teacher", "student"] },
                approvalStatus: "pending",
                emailVerified: true,
            },
            {
                $set: {
                    approvalStatus: "approved",
                    isAllowedLogin: true,
                    approvedAt: decidedAt,
                    approvedBy: req.user._id,
                    rejectedAt: null,
                    rejectedBy: null,
                    rejectionReason: null,
                    reapplicationDisabled: false,
                    pendingEmail: null,
                },
                $push: { applicationHistory: historyEntry },
            },
            { new: true }
        ).select(
            "name email role approvalStatus isAllowedLogin emailVerified approvedAt applicationAttempt applicationHistory"
        );

        if (!updated) {
            return res.status(409).json({
                message: "Request not found or is no longer pending.",
            });
        }

        try {
            const {
                sendApplicantDecisionEmail,
            } = require("../services/registrationNotificationService");
            await sendApplicantDecisionEmail(updated, "approved");
        } catch (_) {
            /* email failure must not undo approval */
        }

        res.json({
            message: "Registration approved. The user may now log in.",
            user: toPublicUser(updated),
        });
    } catch (err) {
        console.error("APPROVE REGISTRATION ERROR:", err);
        res.status(400).json({ message: "Failed to approve registration request" });
    }
};

exports.rejectRegistrationRequest = async (req, res) => {
    try {
        const existing = await User.findById(req.params.id)
            .select(
                "name email role approvalStatus applicationAttempt lastSubmittedAt createdAt previousName previousEmail previousRole pendingEmail"
            )
            .lean();
        if (!existing || !["teacher", "student"].includes(existing.role)) {
            return res.status(409).json({
                message: "Request not found or is no longer pending.",
            });
        }
        if (existing.approvalStatus !== "pending") {
            return res.status(409).json({
                message: "Request not found or is no longer pending.",
            });
        }

        const reason = sanitizeRejectionReason(
            req.body?.reason ?? req.body?.rejectionReason
        );
        const permanent =
            req.body?.permanent === true ||
            req.body?.disableReapplication === true ||
            req.body?.reapplicationDisabled === true;

        const decidedAt = new Date();
        const historyEntry = buildHistoryEntry({
            attempt: currentAttempt(existing),
            submittedAt: submittedAtFor(existing),
            decision: "rejected",
            rejectionReason: reason,
            decidedBy: req.user._id,
            decidedAt,
            name: existing.name,
            email: existing.pendingEmail || existing.email,
            role: existing.role,
            previousName: existing.previousName,
            previousEmail: existing.previousEmail,
            previousRole: existing.previousRole,
        });

        const updated = await User.findOneAndUpdate(
            {
                _id: req.params.id,
                role: { $in: ["teacher", "student"] },
                approvalStatus: "pending",
            },
            {
                $set: {
                    approvalStatus: "rejected",
                    isAllowedLogin: false,
                    rejectedAt: decidedAt,
                    rejectedBy: req.user._id,
                    rejectionReason: reason,
                    reapplicationDisabled: permanent,
                },
                $push: { applicationHistory: historyEntry },
            },
            { new: true }
        ).select(
            "name email role approvalStatus isAllowedLogin emailVerified rejectedAt rejectionReason reapplicationDisabled applicationAttempt applicationHistory"
        );

        if (!updated) {
            return res.status(409).json({
                message: "Request not found or is no longer pending.",
            });
        }

        try {
            const {
                sendApplicantDecisionEmail,
            } = require("../services/registrationNotificationService");
            await sendApplicantDecisionEmail(updated, "rejected");
        } catch (_) {
            /* email failure must not undo rejection */
        }

        res.json({
            message: permanent
                ? "Registration permanently rejected. Reapplication is disabled."
                : "Registration rejected. The user cannot log in.",
            user: toPublicUser(updated),
        });
    } catch (err) {
        console.error("REJECT REGISTRATION ERROR:", err);
        res.status(400).json({ message: "Failed to reject registration request" });
    }
};
