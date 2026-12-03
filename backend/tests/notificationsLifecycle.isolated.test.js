/**
 * Notification create/list/read lifecycle — isolated mocks only.
 * Never connects to quickcheck_rabeel_demo.
 */
const assert = require("node:assert/strict");
const { describe, it, beforeEach, afterEach } = require("node:test");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const controllerPath = path.join(root, "controllers", "notificationController.js");
const modelPath = path.join(root, "models", "Notification.js");
const pushModelPath = path.join(root, "models", "PushSubscription.js");
const pushConfigPath = path.join(root, "config", "push.js");
const flushPath = path.join(root, "utils", "flushAssignmentAvailabilityNotifications.js");
const topBarPath = path.join(
  root,
  "..",
  "frontend",
  "src",
  "components",
  "common",
  "DashboardTopBar.jsx"
);
const adminDashPath = path.join(
  root,
  "..",
  "frontend",
  "src",
  "pages",
  "dashboards",
  "AdminDashboard.jsx"
);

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

describe("notificationController lifecycle (mocked)", () => {
  let rows;

  beforeEach(() => {
    rows = [];

    require.cache[modelPath] = {
      id: modelPath,
      filename: modelPath,
      loaded: true,
      exports: {
        find(query) {
          const matched = rows.filter(
            (row) => String(row.recipient) === String(query.recipient)
          );
          return {
            sort() {
              return this;
            },
            limit() {
              return Promise.resolve(matched.slice().reverse());
            },
          };
        },
        findOne: async (query) => {
          return (
            rows.find((row) => {
              if (String(row.recipient) !== String(query.recipient)) return false;
              if (query.type && row.type !== query.type) return false;
              if (query["meta.messageId"]) {
                return String(row.meta?.messageId) === String(query["meta.messageId"]);
              }
              return true;
            }) || null
          );
        },
        create: async (doc) => {
          const row = {
            _id: `n-${rows.length + 1}`,
            read: false,
            createdAt: new Date(),
            ...doc,
          };
          rows.push(row);
          return row;
        },
        updateMany: async (filter, update) => {
          let modified = 0;
          for (const row of rows) {
            if (
              String(row.recipient) === String(filter.recipient) &&
              (filter.read == null || row.read === filter.read)
            ) {
              Object.assign(row, update.$set || {});
              modified += 1;
            }
          }
          return { modifiedCount: modified };
        },
        findOneAndUpdate: async (filter, update) => {
          const row = rows.find(
            (item) =>
              String(item._id) === String(filter._id) &&
              String(item.recipient) === String(filter.recipient)
          );
          if (!row) return null;
          Object.assign(row, update.$set || {});
          return row;
        },
        findOneAndDelete: async (filter) => {
          const idx = rows.findIndex(
            (item) =>
              String(item._id) === String(filter._id) &&
              String(item.recipient) === String(filter.recipient)
          );
          if (idx < 0) return null;
          return rows.splice(idx, 1)[0];
        },
        deleteMany: async (filter) => {
          const before = rows.length;
          rows = rows.filter((row) => String(row.recipient) !== String(filter.recipient));
          return { deletedCount: before - rows.length };
        },
      },
    };

    require.cache[pushModelPath] = {
      id: pushModelPath,
      filename: pushModelPath,
      loaded: true,
      exports: {
        find: async () => [],
        findOneAndUpdate: async () => null,
        deleteOne: async () => ({}),
        deleteMany: async () => ({}),
      },
    };

    require.cache[pushConfigPath] = {
      id: pushConfigPath,
      filename: pushConfigPath,
      loaded: true,
      exports: {
        webpush: { sendNotification: async () => {} },
        publicKey: null,
        vapidConfigured: false,
      },
    };

    require.cache[flushPath] = {
      id: flushPath,
      filename: flushPath,
      loaded: true,
      exports: {
        flushAssignmentAvailabilityNotifications: async () => ({ notified: 0 }),
      },
    };

    clear(controllerPath);
  });

  afterEach(() => {
    clear(controllerPath);
    delete require.cache[modelPath];
    delete require.cache[pushModelPath];
    delete require.cache[pushConfigPath];
    delete require.cache[flushPath];
  });

  it("creates and lists a message notification for the recipient only", async () => {
    const ctrl = require(controllerPath);
    const created = await ctrl.create({
      recipient: "user-a",
      title: "New message from Rabeel Fatima",
      message: "Hello",
      type: "message",
      meta: { messageId: "msg-1" },
    });
    assert.ok(created);
    assert.equal(rows.length, 1);

    const listA = mockRes();
    await ctrl.list({ user: { _id: "user-a" } }, listA);
    assert.equal(listA.statusCode, 200);
    assert.equal(listA.body.length, 1);
    assert.match(listA.body[0].title, /New message from Rabeel Fatima/);

    const listB = mockRes();
    await ctrl.list({ user: { _id: "user-b" } }, listB);
    assert.equal(listB.body.length, 0);
  });

  it("deduplicates message notifications for the same messageId", async () => {
    const ctrl = require(controllerPath);
    await ctrl.create({
      recipient: "user-a",
      title: "New message from Rabeel Fatima",
      message: "Hello",
      type: "message",
      meta: { messageId: "msg-dup" },
    });
    await ctrl.create({
      recipient: "user-a",
      title: "New message from Rabeel Fatima",
      message: "Hello",
      type: "message",
      meta: { messageId: "msg-dup" },
    });
    assert.equal(rows.length, 1);
  });

  it("markOneRead updates only the selected notification", async () => {
    const ctrl = require(controllerPath);
    await ctrl.create({
      recipient: "user-a",
      title: "One",
      message: "a",
      type: "message",
      meta: { messageId: "m1" },
    });
    await ctrl.create({
      recipient: "user-a",
      title: "Two",
      message: "b",
      type: "assignment",
      meta: { assignmentId: "as1" },
    });
    const res = mockRes();
    await ctrl.markOneRead({ user: { _id: "user-a" }, params: { id: "n-1" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(rows[0].read, true);
    assert.equal(rows[1].read, false);
  });

  it("markAllRead marks eligible rows without deleting them", async () => {
    const ctrl = require(controllerPath);
    await ctrl.create({
      recipient: "user-a",
      title: "One",
      message: "a",
      type: "message",
      meta: { messageId: "m1" },
    });
    await ctrl.create({
      recipient: "user-a",
      title: "Two",
      message: "b",
      type: "system",
    });
    const res = mockRes();
    await ctrl.markAllRead({ user: { _id: "user-a" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.read === true));
  });

  it("assignment/account style notifications remain creatable alongside messages", async () => {
    const ctrl = require(controllerPath);
    await ctrl.create({
      recipient: "user-a",
      title: "Account approved",
      message: "You can sign in",
      type: "registration_pending",
    });
    await ctrl.create({
      recipient: "user-a",
      title: "New assignment posted",
      message: "Due soon",
      type: "assignment",
    });
    assert.equal(rows.length, 2);
    const list = mockRes();
    await ctrl.list({ user: { _id: "user-a" } }, list);
    assert.equal(list.body.length, 2);
  });
});

describe("frontend notification + Course Code contracts", () => {
  it("DashboardTopBar uses silent refresh so open/poll does not blank the list", () => {
    const source = fs.readFileSync(topBarPath, "utf8");
    assert.match(source, /silent\s*=\s*false/);
    assert.match(source, /loadNotifications\(\{\s*silent:\s*true\s*\}\)/);
    assert.match(source, /Keep the last successful list/);
    assert.match(source, /Mark all read/);
    assert.match(source, /unreadOnly/);
    assert.match(source, /typeFilter/);
  });

  it("Admin Application Details labels Course Code for every teaching entry", () => {
    const source = fs.readFileSync(adminDashPath, "utf8");
    assert.match(source, />Course Code</);
    assert.match(source, /displayOrNA\(courseCode\)/);
    assert.match(source, />Subject Name</);
    assert.doesNotMatch(source, /1023/);
  });
});
