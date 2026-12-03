/**
 * Isolated messaging eligibility + authorization contracts.
 * No MongoDB, no production DB writes.
 */
const assert = require("node:assert/strict");
const { describe, it, beforeEach, afterEach } = require("node:test");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const eligibilityPath = path.join(root, "utils", "messagingEligibility.js");
const messageControllerPath = path.join(root, "controllers", "messageController.js");
const conversationPinPath = path.join(root, "models", "ConversationPin.js");
const messageModelPath = path.join(root, "models", "Message.js");
const userModelPath = path.join(root, "models", "User.js");
const notificationControllerPath = path.join(root, "controllers", "notificationController.js");
const storedFilesPath = path.join(root, "utils", "storedFiles.js");
const frontendPanel = path.join(
  root,
  "..",
  "frontend",
  "src",
  "components",
  "common",
  "MessagePanel.jsx"
);
const frontendCss = path.join(root, "..", "frontend", "src", "index.css");

const {
  isMessagingEligibleUser,
  messagingDirectoryFilter,
  messagingForbiddenPayload,
  normalizeApprovalStatus,
} = require(eligibilityPath);

function clear(modPath) {
  delete require.cache[require.resolve(modPath)];
}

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

describe("messagingEligibility helpers", () => {
  it("treats admins as always eligible", () => {
    assert.equal(isMessagingEligibleUser({ role: "admin", approvalStatus: "pending" }), true);
    assert.equal(isMessagingEligibleUser({ role: "admin", approvalStatus: "rejected" }), true);
    assert.equal(normalizeApprovalStatus({ role: "admin", approvalStatus: "pending" }), "approved");
  });

  it("blocks pending and rejected students/teachers", () => {
    assert.equal(isMessagingEligibleUser({ role: "student", approvalStatus: "pending" }), false);
    assert.equal(isMessagingEligibleUser({ role: "teacher", approvalStatus: "rejected" }), false);
  });

  it("allows approved and legacy missing approvalStatus", () => {
    assert.equal(isMessagingEligibleUser({ role: "student", approvalStatus: "approved" }), true);
    assert.equal(isMessagingEligibleUser({ role: "teacher" }), true);
    assert.equal(isMessagingEligibleUser({ role: "student", approvalStatus: "" }), true);
  });

  it("directory filter excludes pending/rejected non-admins", () => {
    const filter = messagingDirectoryFilter("me-id");
    assert.deepEqual(filter._id, { $ne: "me-id" });
    assert.ok(Array.isArray(filter.$or));
    assert.ok(filter.$or.some((clause) => clause.role === "admin"));
    assert.ok(
      filter.$or.some(
        (clause) =>
          clause.approvalStatus &&
          Array.isArray(clause.approvalStatus.$nin) &&
          clause.approvalStatus.$nin.includes("pending") &&
          clause.approvalStatus.$nin.includes("rejected")
      )
    );
  });

  it("forbidden payloads use stable codes", () => {
    assert.equal(messagingForbiddenPayload("sender").code, "MESSAGING_SENDER_FORBIDDEN");
    assert.equal(messagingForbiddenPayload("recipient").code, "MESSAGING_RECIPIENT_FORBIDDEN");
  });
});

describe("messageController authorization (mocked stores)", () => {
  let pins;
  let users;
  let messages;
  let created;

  const adminOid = "507f191e810c19729de860ea";
  const pendingStudentOid = "507f191e810c19729de860eb";
  const pendingTeacherOid = "507f191e810c19729de860ec";
  const rejectedOid = "507f191e810c19729de860ed";
  const approvedOid = "507f191e810c19729de860ee";
  const meTeacherOid = "507f191e810c19729de860ef";

  beforeEach(() => {
    pins = [];
    created = [];
    users = [
      { _id: adminOid, name: "Admin", email: "a@example.com", role: "admin", approvalStatus: "approved" },
      {
        _id: pendingStudentOid,
        name: "Pending Student",
        email: "ps@example.com",
        role: "student",
        approvalStatus: "pending",
      },
      {
        _id: pendingTeacherOid,
        name: "Pending Teacher",
        email: "pt@example.com",
        role: "teacher",
        approvalStatus: "pending",
      },
      {
        _id: rejectedOid,
        name: "Rejected User",
        email: "r@example.com",
        role: "student",
        approvalStatus: "rejected",
      },
      {
        _id: approvedOid,
        name: "Approved Student",
        email: "as@example.com",
        role: "student",
        approvalStatus: "approved",
      },
      {
        _id: meTeacherOid,
        name: "Me Teacher",
        email: "me@example.com",
        role: "teacher",
        approvalStatus: "approved",
      },
    ];
    messages = [
      {
        _id: "m1",
        sender: approvedOid,
        recipient: meTeacherOid,
        text: "Keep me",
        read: false,
        createdAt: new Date("2026-03-01T00:00:00Z"),
      },
      {
        _id: "m2",
        sender: meTeacherOid,
        recipient: approvedOid,
        text: "Reply",
        read: true,
        createdAt: new Date("2026-03-02T00:00:00Z"),
      },
    ];

    require.cache[conversationPinPath] = {
      id: conversationPinPath,
      filename: conversationPinPath,
      loaded: true,
      exports: {
        find(query) {
          const rows = pins.filter(
            (row) =>
              String(row.owner) === String(query.owner) &&
              (query.pinned == null || row.pinned === query.pinned)
          );
          return {
            select() {
              return { lean: async () => rows };
            },
          };
        },
        findOneAndDelete: async (query) => {
          const idx = pins.findIndex(
            (row) =>
              String(row.owner) === String(query.owner) &&
              String(row.peer) === String(query.peer)
          );
          if (idx < 0) return null;
          return pins.splice(idx, 1)[0];
        },
        findOneAndUpdate(query, update) {
          let row = pins.find(
            (item) =>
              String(item.owner) === String(query.owner) &&
              String(item.peer) === String(query.peer)
          );
          if (!row) {
            row = {
              owner: query.owner,
              peer: query.peer,
              pinned: true,
              pinnedAt: new Date(),
            };
            pins.push(row);
          }
          Object.assign(row, update.$set || {});
          return { lean: async () => row };
        },
      },
    };

    require.cache[userModelPath] = {
      id: userModelPath,
      filename: userModelPath,
      loaded: true,
      exports: {
        find(query) {
          let rows = users.filter((user) => String(user._id) !== String(query._id?.$ne));
          if (query.$or) {
            rows = rows.filter((user) =>
              query.$or.some((clause) => {
                if (clause.role) return String(user.role) === String(clause.role);
                if (clause.approvalStatus?.$nin) {
                  const status = user.approvalStatus == null || user.approvalStatus === ""
                    ? "approved"
                    : String(user.approvalStatus);
                  return !clause.approvalStatus.$nin.includes(status);
                }
                return false;
              })
            );
          }
          return {
            select() {
              return this;
            },
            sort() {
              return this;
            },
            lean: async () => rows,
          };
        },
        findById(id) {
          const doc = users.find((user) => String(user._id) === String(id)) || null;
          return {
            select() {
              return Promise.resolve(doc);
            },
          };
        },
      },
    };

    require.cache[messageModelPath] = {
      id: messageModelPath,
      filename: messageModelPath,
      loaded: true,
      exports: {
        find(query) {
          let rows = messages.slice();
          if (query?._id?.$in) {
            const ids = query._id.$in.map(String);
            rows = rows.filter((row) => ids.includes(String(row._id)));
          }
          if (query?.$or) {
            rows = rows.filter((row) =>
              query.$or.some((clause) => {
                if (clause.sender && clause.recipient) {
                  return (
                    String(row.sender) === String(clause.sender) &&
                    String(row.recipient) === String(clause.recipient)
                  );
                }
                if (clause.sender) return String(row.sender) === String(clause.sender);
                if (clause.recipient) return String(row.recipient) === String(clause.recipient);
                return false;
              })
            );
          }
          let sortSpec = null;
          let limitN = null;
          const materialize = () => {
            let out = rows.slice();
            if (sortSpec?.createdAt === -1) {
              out.sort(
                (a, b) =>
                  new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );
            } else if (sortSpec?.createdAt === 1) {
              out.sort(
                (a, b) =>
                  new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
              );
            }
            if (typeof limitN === "number") out = out.slice(0, limitN);
            return out;
          };
          const chain = {
            sort(spec) {
              sortSpec = spec;
              return this;
            },
            limit(n) {
              limitN = n;
              return this;
            },
            select() {
              return this;
            },
            populate() {
              return this;
            },
            lean: async () => materialize(),
            then(resolve, reject) {
              return Promise.resolve(materialize()).then(resolve, reject);
            },
          };
          return chain;
        },
        create: async (doc) => {
          const row = { _id: `created-${created.length + 1}`, ...doc };
          created.push(row);
          messages.push(row);
          return row;
        },
        deleteMany: async (query) => {
          const ids = (query._id?.$in || []).map(String);
          const before = messages.length;
          messages = messages.filter((row) => !ids.includes(String(row._id)));
          return { deletedCount: before - messages.length };
        },
        findOne: async (query) => {
          return (
            messages.find((row) => {
              if (String(row._id) !== String(query._id)) return false;
              if (!query.$or) return true;
              return query.$or.some(
                (clause) =>
                  (clause.sender && String(row.sender) === String(clause.sender)) ||
                  (clause.recipient && String(row.recipient) === String(clause.recipient))
              );
            }) || null
          );
        },
        updateMany: async () => ({ modifiedCount: 0 }),
      },
    };

    require.cache[notificationControllerPath] = {
      id: notificationControllerPath,
      filename: notificationControllerPath,
      loaded: true,
      exports: { create: async () => ({}) },
    };
    require.cache[storedFilesPath] = {
      id: storedFilesPath,
      filename: storedFilesPath,
      loaded: true,
      exports: { remove: async () => {} },
    };

    clear(messageControllerPath);
  });

  afterEach(() => {
    clear(messageControllerPath);
    delete require.cache[conversationPinPath];
    delete require.cache[userModelPath];
    delete require.cache[messageModelPath];
    delete require.cache[notificationControllerPath];
    delete require.cache[storedFilesPath];
  });

  it("users directory hides pending and rejected accounts", async () => {
    const ctrl = require(messageControllerPath);
    const res = mockRes();
    await ctrl.users(
      { user: { _id: meTeacherOid, role: "teacher", approvalStatus: "approved" } },
      res
    );
    assert.equal(res.statusCode, 200);
    const ids = (res.body || []).map((row) => String(row._id));
    assert.ok(ids.includes(approvedOid));
    assert.ok(ids.includes(adminOid));
    assert.ok(!ids.includes(pendingStudentOid));
    assert.ok(!ids.includes(pendingTeacherOid));
    assert.ok(!ids.includes(rejectedOid));
  });

  it("pending sender cannot list users or send messages", async () => {
    const ctrl = require(messageControllerPath);
    const listRes = mockRes();
    await ctrl.users(
      { user: { _id: pendingStudentOid, role: "student", approvalStatus: "pending" } },
      listRes
    );
    assert.equal(listRes.statusCode, 403);
    assert.equal(listRes.body.code, "MESSAGING_SENDER_FORBIDDEN");

    const sendRes = mockRes();
    await ctrl.sendText(
      {
        user: { _id: pendingStudentOid, role: "student", approvalStatus: "pending", name: "Pending" },
        body: { recipient: approvedOid, text: "hello" },
      },
      sendRes
    );
    assert.equal(sendRes.statusCode, 403);
    assert.equal(sendRes.body.code, "MESSAGING_SENDER_FORBIDDEN");
  });

  it("admin cannot message a pending student", async () => {
    const ctrl = require(messageControllerPath);
    const res = mockRes();
    await ctrl.sendText(
      {
        user: { _id: adminOid, role: "admin", approvalStatus: "approved", name: "Admin" },
        body: { recipient: pendingStudentOid, text: "Should fail" },
      },
      res
    );
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "MESSAGING_RECIPIENT_FORBIDDEN");
    assert.equal(created.length, 0);
  });

  it("approved users can message other approved users", async () => {
    const ctrl = require(messageControllerPath);
    const res = mockRes();
    await ctrl.sendText(
      {
        user: { _id: meTeacherOid, role: "teacher", approvalStatus: "approved", name: "Me" },
        body: { recipient: approvedOid, text: "Hello approved" },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(created.length, 1);
    assert.equal(created[0].text, "Hello approved");
  });

  it("rejected recipient is blocked", async () => {
    const ctrl = require(messageControllerPath);
    const res = mockRes();
    await ctrl.sendText(
      {
        user: { _id: meTeacherOid, role: "teacher", approvalStatus: "approved", name: "Me" },
        body: { recipient: rejectedOid, text: "nope" },
      },
      res
    );
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "MESSAGING_RECIPIENT_FORBIDDEN");
  });

  it("setPin rejects pending peers and does not clear messages", async () => {
    const ctrl = require(messageControllerPath);
    const beforeCount = messages.length;
    const bad = mockRes();
    await ctrl.setPin(
      {
        user: { _id: meTeacherOid, role: "teacher", approvalStatus: "approved" },
        params: { peerId: pendingStudentOid },
        body: { pinned: true },
      },
      bad
    );
    assert.equal(bad.statusCode, 403);
    assert.equal(messages.length, beforeCount);

    const ok = mockRes();
    await ctrl.setPin(
      {
        user: { _id: meTeacherOid, role: "teacher", approvalStatus: "approved" },
        params: { peerId: approvedOid },
        body: { pinned: true },
      },
      ok
    );
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.body.pinned, true);
    assert.equal(messages.length, beforeCount);
    assert.equal(pins.length, 1);
  });

  it("list with peerId returns chronological peer thread without wiping history", async () => {
    const ctrl = require(messageControllerPath);
    const res = mockRes();
    await ctrl.list(
      {
        user: { _id: meTeacherOid, role: "teacher", approvalStatus: "approved" },
        query: { peerId: approvedOid },
      },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 2);
    assert.equal(res.body[0].text, "Keep me");
    assert.equal(res.body[1].text, "Reply");
  });

  it("bulk delete only removes authorized participant messages", async () => {
    const ctrl = require(messageControllerPath);
    const outsider = "507f191e810c19729de860f0";
    messages.push({
      _id: "m-foreign",
      sender: adminOid,
      recipient: approvedOid,
      text: "Not mine",
    });
    const res = mockRes();
    await ctrl.removeMany(
      {
        user: { _id: meTeacherOid, role: "teacher", approvalStatus: "approved" },
        body: { ids: ["m1", "m-foreign"] },
      },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.deleted, 1);
    assert.ok(messages.some((row) => row._id === "m-foreign"));
    assert.ok(!messages.some((row) => row._id === "m1"));
    void outsider;
  });
});

describe("frontend messaging UI contracts", () => {
  it("MessagePanel removes Manage, uses double-click selection, and peer-scoped loads", () => {
    const source = fs.readFileSync(frontendPanel, "utf8");
    assert.doesNotMatch(source, />\s*Manage\s*</);
    assert.doesNotMatch(source, /buttonLabel=["']Manage["']/);
    assert.match(source, /onDoubleClick/);
    assert.match(source, /enterSelectionMode/);
    assert.match(source, /Cancel Selection/);
    assert.match(source, /Delete selected/);
    assert.match(source, /Select all/);
    assert.match(source, /params:\s*\{\s*peerId\s*\}/);
    assert.match(source, /qc-msg-check/);
    assert.match(source, /keepRecipient/);
  });

  it("custom message checkboxes use blue/cyan appearance rules", () => {
    const css = fs.readFileSync(frontendCss, "utf8");
    assert.match(css, /\.qc-msg-check/);
    assert.match(css, /appearance:\s*none/);
    assert.match(css, /\.qc-msg-check:checked/);
    assert.match(css, /contain:\s*layout paint/);
  });

  it("all three dashboards mount the shared MessagePanel", () => {
    for (const file of ["AdminDashboard.jsx", "TeacherDashboard.jsx", "StudentDashboard.jsx"]) {
      const source = fs.readFileSync(
        path.join(root, "..", "frontend", "src", "pages", "dashboards", file),
        "utf8"
      );
      assert.match(source, /<MessagePanel/);
      assert.doesNotMatch(source, /Manage messages/i);
    }
  });
});
