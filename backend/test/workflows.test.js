import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import { io as connectSocket } from "socket.io-client";
import test from "node:test";
import { createAiRouter } from "../routes/aiRouter.js";
import { createEmployeeRouter } from "../routes/employeeRouter.js";
import { createNotificationRouter } from "../routes/notificationRouter.js";
import { createTeamRouter } from "../routes/teamRouter.js";
import { createUploadRouter } from "../routes/uploadRouter.js";
import {
  emitNotification,
  emitNotificationDeleted,
  emitTaskEvent,
  teamRoom,
  updateTeamSocketRooms,
} from "../services/notificationDelivery.js";
import { createNotificationSocketServer } from "../services/notificationSocket.js";
import { notifyAdminsOfSignup } from "../services/signupNotifications.js";
import { getTaskUpdateNotifications } from "../services/taskNotifications.js";
import { createToken, hashToken } from "../services/tokenRevocation.js";
import Task from "../model/Task.js";
import { taskSchema } from "../validators/schemas.js";

const userId = "65a000000000000000000001";
const otherUserId = "65a000000000000000000002";
const teamId = "65a000000000000000000003";
const notificationId = "65a000000000000000000004";
const uploadId = "65a000000000000000000005";
const outsiderId = "65a000000000000000000006";
const taskId = "65a000000000000000000007";
const nonMemberId = "65a000000000000000000008";

async function serve(app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: async () => {
      server.close();
      await once(server, "close");
    },
  };
}

function fakeAuth(req, _res, next) {
  req.userId = req.get("x-user-id") ?? userId;
  req.userRole = req.get("x-user-role") ?? "user";
  next();
}

test("AI routes validate inputs and explicitly report missing provider configuration", async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/ai", createAiRouter({
    authenticate: fakeAuth,
    rateLimiter: (_req, _res, next) => next(),
    apiKey: "",
    model: "",
  }));
  const server = await serve(app);
  try {
    const invalid = await fetch(`${server.url}/api/ai/task-description`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Short" }),
    });
    assert.equal(invalid.status, 400);

    const unavailable = await fetch(`${server.url}/api/ai/project-plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectTitle: "Course project" }),
    });
    assert.equal(unavailable.status, 503);
    assert.match((await unavailable.json()).message, /Gemini is not configured/);
  } finally {
    await server.close();
  }
});

test("team creation is admin-only and membership changes are explicit", async () => {
  const teams = new Map();
  const users = new Map([[otherUserId, { _id: otherUserId }]]);
  class Team {
    static async create(values) {
      if ([...teams.values()].some((team) =>
        String(team.owner) === String(values.owner) && team.name === values.name,
      )) {
        throw Object.assign(new Error("Duplicate team name"), { code: 11000 });
      }
      const team = { _id: teamId, ...values };
      teams.set(teamId, team);
      return team;
    }

    static findOne(filter) {
      const team = teams.get(filter._id);
      const query = {
        select() { return this; },
        then(resolve, reject) { return Promise.resolve(team ?? null).then(resolve, reject); },
      };
      return query;
    }

    static async updateOne(filter, update) {
      const team = teams.get(filter._id);
      if (update.$addToSet) team.members = [...new Set([...team.members, update.$addToSet.members])];
      if (update.$pull) team.members = team.members.filter((member) => String(member) !== String(update.$pull.members));
    }

    static findById(id) {
      return {
        select() {
          return {
            lean: async () => teams.get(id) ?? null,
          };
        },
      };
    }
  }
  class User {
    static findOne() {
      return { select: async () => users.get(otherUserId) ?? null };
    }
  }

  const app = express();
  app.use(express.json());
  app.use("/api/teams", createTeamRouter({ User, Team, authenticate: fakeAuth }));
  const server = await serve(app);
  try {
    const forbidden = await fetch(`${server.url}/api/teams`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-role": "user" },
      body: JSON.stringify({ name: "Project team" }),
    });
    assert.equal(forbidden.status, 403);

    const created = await fetch(`${server.url}/api/teams`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-role": "admin" },
      body: JSON.stringify({ name: "Project team" }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual((await created.json()).team.members, [userId]);

    const duplicate = await fetch(`${server.url}/api/teams`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-role": "admin" },
      body: JSON.stringify({ name: "Project team" }),
    });
    assert.equal(duplicate.status, 409);

    const invalidTeamId = await fetch(`${server.url}/api/teams/not-an-id/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-user-role": "admin" },
      body: JSON.stringify({ userId: otherUserId, action: "add" }),
    });
    assert.equal(invalidTeamId.status, 400);

    const added = await fetch(`${server.url}/api/teams/${teamId}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-user-role": "admin" },
      body: JSON.stringify({ userId: otherUserId, action: "add" }),
    });
    assert.equal(added.status, 200);
    assert.deepEqual((await added.json()).team.members, [userId, otherUserId]);
  } finally {
    await server.close();
  }
});

test("a linked employee becomes assignable after joining the selected team", async () => {
  const team = {
    _id: teamId,
    name: "hari's team",
    owner: userId,
    members: [userId],
  };
  const account = { _id: otherUserId, isActive: true };
  const employee = {
    status: "active",
    fullName: "Arun",
    user: { _id: otherUserId, fullName: "Arun", isActive: true },
  };

  class Team {
    static findOne(filter) {
      return Promise.resolve(
        String(filter._id) === teamId && String(filter.owner) === userId ? team : null,
      );
    }

    static find(filter) {
      return {
        distinct: async (field) => {
          if (field === "_id") {
            return team.members.includes(String(filter.members)) ? [teamId] : [];
          }
          if (field === "members" && filter._id.$in.includes(teamId)) return [...team.members];
          return [];
        },
      };
    }

    static async exists(filter) {
      return String(filter._id) === teamId && team.members.includes(String(filter.members))
        ? { _id: teamId }
        : null;
    }

    static async updateOne(_filter, update) {
      if (update.$addToSet) {
        team.members = [...new Set([...team.members, String(update.$addToSet.members)])];
      }
    }

    static findById() {
      return { select: () => ({ lean: async () => team }) };
    }
  }

  class User {
    static findOne(filter) {
      return {
        select: async () => String(filter._id) === otherUserId ? account : null,
      };
    }
  }

  class Employee {
    static find(filter) {
      return {
        sort() { return this; },
        populate() { return this; },
        lean: async () => (
          filter.status === employee.status &&
          filter.user.$in.some((id) => String(id) === otherUserId)
            ? [employee]
            : []
        ),
      };
    }
  }

  const app = express();
  app.use(express.json());
  app.use("/api/teams", createTeamRouter({ User, Team, authenticate: fakeAuth }));
  app.use("/api", createEmployeeRouter({ User, Employee, Team, authenticate: fakeAuth }));
  const server = await serve(app);
  const headers = { "x-user-role": "admin" };

  try {
    const before = await fetch(`${server.url}/api/assignable-users?teamId=${teamId}`, { headers });
    assert.deepEqual((await before.json()).users, []);

    const added = await fetch(`${server.url}/api/teams/${teamId}/members`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ userId: otherUserId, action: "add" }),
    });
    assert.equal(added.status, 200);

    const after = await fetch(`${server.url}/api/assignable-users?teamId=${teamId}`, { headers });
    assert.equal(after.status, 200);
    assert.deepEqual((await after.json()).users, [{ id: otherUserId, fullName: "Arun" }]);
  } finally {
    await server.close();
  }
});

test("notifications and uploaded files are scoped to their owner", async () => {
  const notificationRecords = [
    { _id: notificationId, user: userId, message: "Assigned a task", task: null, createdAt: new Date(), readAt: null },
    { _id: "65a000000000000000000006", user: otherUserId, message: "Private", task: null, createdAt: new Date(), readAt: null },
  ];
  class User {
    static findOne(filter) {
      return {
        select: async () => filter._id === otherUserId ? { _id: otherUserId } : null,
      };
    }
  }

  class Notification {
    static find(filter) {
      return {
        sort() { return this; },
        limit() { return this; },
        select() { return this; },
        lean: async () => notificationRecords.filter((record) => String(record.user) === String(filter.user)),
      };
    }

    static findOneAndUpdate(filter, update) {
      const record = notificationRecords.find((item) =>
        String(item._id) === String(filter._id) && String(item.user) === String(filter.user),
      );
      if (record) Object.assign(record, update.$set);
      return {
        select() { return this; },
        lean: async () => record ?? null,
      };
    }

    static async create(values) {
      const record = {
        _id: "65a000000000000000000007",
        readAt: null,
        task: null,
        createdAt: new Date(),
        ...values,
      };
      notificationRecords.push(record);
      return record;
    }
  }
  const uploads = new Map();
  class Upload {
    static async create(values) {
      const record = { _id: uploadId, createdAt: new Date(), ...values };
      uploads.set(uploadId, record);
      return record;
    }

    static find(filter) {
      return {
        sort() { return this; },
        select() { return this; },
        lean: async () => [...uploads.values()].filter((item) => String(item.owner) === String(filter.owner)),
      };
    }

    static findOne(filter) {
      return {
        select: async () => {
          const record = uploads.get(filter._id);
          return record && String(record.owner) === String(filter.owner) ? record : null;
        },
      };
    }

    static async deleteOne(filter) {
      const record = uploads.get(filter._id);
      if (record && String(record.owner) === String(filter.owner)) {
        uploads.delete(filter._id);
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    }
  }

  const app = express();
  app.use(express.json());
  app.use("/api/notifications", createNotificationRouter({ Notification, User, authenticate: fakeAuth }));
  app.use("/api/uploads", createUploadRouter({ Upload, authenticate: fakeAuth }));
  const server = await serve(app);
  try {
    const listed = await fetch(`${server.url}/api/notifications`);
    const notificationBody = await listed.json();
    assert.equal(notificationBody.notifications.length, 1);
    assert.equal(notificationBody.notifications[0].message, "Assigned a task");

    const forbiddenNotification = await fetch(`${server.url}/api/notifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-role": "user" },
      body: JSON.stringify({ userId: otherUserId, message: "Please review the update." }),
    });
    assert.equal(forbiddenNotification.status, 403);

    const sentNotification = await fetch(`${server.url}/api/notifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user-role": "admin" },
      body: JSON.stringify({ userId: otherUserId, message: "Please review the update." }),
    });
    assert.equal(sentNotification.status, 201);
    assert.equal((await sentNotification.json()).notification.message, "Please review the update.");

    const form = new FormData();
    form.append("file", new Blob(["%PDF-1.7\nbody"], { type: "application/pdf" }), "brief.pdf");
    const created = await fetch(`${server.url}/api/uploads`, { method: "POST", body: form });
    assert.equal(created.status, 201);
    const download = await fetch(`${server.url}/api/uploads/${uploadId}/download`);
    assert.equal(download.status, 200);
    assert.match(download.headers.get("content-disposition"), /brief\.pdf/);

    const privateDownload = await fetch(`${server.url}/api/uploads/${uploadId}/download`, {
      headers: { "x-user-id": otherUserId },
    });

    test("employee reads are team-scoped and non-admin responses expose only teammate names", async () => {
      const records = [
        { _id: "65a000000000000000000010", fullName: "Team One", email: "one@example.test", department: "R&D", designation: "Lead", status: "active", user: { _id: userId, fullName: "Team One", email: "one@example.test", isActive: true } },
        { _id: "65a000000000000000000011", fullName: "Team Two", email: "two@example.test", department: "R&D", designation: "Engineer", status: "active", user: { _id: otherUserId, fullName: "Team Two", email: "two@example.test", isActive: true } },
        { _id: "65a000000000000000000012", fullName: "Private", email: "private@example.test", department: "Finance", designation: "Analyst", status: "active", user: { _id: "65a000000000000000000099", fullName: "Private", email: "private@example.test", isActive: true } },
      ];
      class Team {
        static find(filter) {
          return {
            distinct: async () => filter.members
              ? [teamId]
              : [userId, otherUserId],
          };
        }
      }
      class User {
        static find(filter) {
          return {
            sort() { return this; },
            select() { return this; },
            lean: async () => records
              .map((employee) => employee.user)
              .filter((user) => filter._id.$in.some((memberId) => String(memberId) === String(user._id))),
          };
        }

        static findById(id) {
          return {
            select() {
              return {
                lean: async () => records
                  .map((employee) => employee.user)
                  .find((user) => String(user._id) === String(id)) ?? null,
              };
            },
          };
        }
      }
      class Employee {
        static find(filter) {
          return {
            sort() { return this; },
            populate() { return this; },
            lean: async () => records.filter((employee) => {
              const users = filter.user?.$in ?? [];
              const matchesUser = !filter.user || users.some((memberId) =>
                String(memberId) === String(employee.user._id),
              );
              const matchesStatus = !filter.status || filter.status === employee.status ||
                filter.status.$in?.includes(employee.status);
              return matchesUser && matchesStatus;
            }),
          };
        }

        static findById(id) {
          return {
            populate() { return this; },
            lean: async () => records.find((employee) => employee._id === id) ?? null,
          };
        }
      }
      const app = express();
      app.use("/api", createEmployeeRouter({ User, Employee, Team, authenticate: fakeAuth }));
      const server = await serve(app);
      try {
        const list = await fetch(`${server.url}/api/employees`);
        const body = await list.json();
        assert.deepEqual(body.employees, [
          { id: userId, fullName: "Team One" },
          { id: otherUserId, fullName: "Team Two" },
        ]);

        const detail = await fetch(`${server.url}/api/employees/${userId}`);
        const detailBody = await detail.json();
        assert.deepEqual(Object.keys(detailBody.employee).sort(), ["fullName", "id"]);
        assert.equal(detailBody.employee.id, userId);

        const privateDetail = await fetch(`${server.url}/api/employees/65a000000000000000000012`);
        assert.equal(privateDetail.status, 404);

        const adminList = await fetch(`${server.url}/api/employees`, {
          headers: { "x-user-role": "admin" },
        });
        const adminBody = await adminList.json();
        assert.equal(adminBody.employees.length, 2);
        assert.equal(adminBody.employees[0].email, "one@example.test");
      } finally {
        await server.close();
      }
    });

    test("task update notifications ignore unchanged status and alert new assignees and status recipients", () => {
      const currentTask = { user: userId, assignedTo: otherUserId, status: "Pending" };
      const task = { title: "Plan", status: "In Progress" };
      assert.deepEqual(
        getTaskUpdateNotifications({
          actorId: userId,
          currentTask,
          task,
          updates: { status: "Pending" },
        }),
        [],
      );
      assert.deepEqual(
        getTaskUpdateNotifications({
          actorId: userId,
          currentTask,
          task,
          updates: { assignedTo: "65a000000000000000000008", status: "In Progress" },
        }),
        [
          ["65a000000000000000000008", 'You were assigned "Plan".'],
          ["65a000000000000000000008", '"Plan" is now in progress.'],
        ],
      );
      assert.deepEqual(
        getTaskUpdateNotifications({
          actorId: "65a000000000000000000009",
          currentTask,
          task,
          updates: { status: "In Progress" },
        }),
        [
          [userId, '"Plan" is now in progress.'],
          [otherUserId, '"Plan" is now in progress.'],
        ],
      );
    });

    test("task values use canonical priorities and the shared work category default", () => {
      const task = new Task();
      assert.equal(task.priority, "Medium");
      assert.equal(task.category, "work");
      assert.equal(taskSchema.safeParse({
        title: "A valid title",
        description: "A sufficiently long description",
        priority: "low",
      }).success, false);
      assert.equal(taskSchema.safeParse({
        title: "A valid title",
        description: "A sufficiently long description",
        priority: "High",
        team: "not-an-object-id",
      }).success, false);
    });

    test("task notification deletion is delivered to the notification owner", () => {
      let emitted;
      const io = {
        to(room) {
          assert.equal(room, `user:${userId}`);
          return { emit: (event, payload) => { emitted = { event, payload }; } };
        },
      };
      emitNotificationDeleted(io, { _id: notificationId, user: userId });
      assert.deepEqual(emitted, {
        event: "notification:deleted",
        payload: { id: notificationId },
      });
    });
    assert.equal(privateDownload.status, 404);
    const deletedByOtherUser = await fetch(`${server.url}/api/uploads/${uploadId}`, {
      method: "DELETE",
      headers: { "x-user-id": otherUserId },
    });
    assert.equal(deletedByOtherUser.status, 404);
  } finally {
    await server.close();
  }
});

test("new account signups create a notification for each active administrator", async () => {
  const admins = [{ _id: userId }, { _id: otherUserId }];
  const createdNotifications = [];
  class User {
    static find(filter) {
      assert.deepEqual(filter, { role: "admin", isActive: { $ne: false } });
      return {
        select(fields) {
          assert.equal(fields, "_id");
          return this;
        },
        lean: async () => admins,
      };
    }
  }
  class Notification {
    static async insertMany(records) {
      createdNotifications.push(...records);
      return records.map((record, index) => ({
        _id: `65a00000000000000000000${8 + index}`,
        readAt: null,
        task: null,
        createdAt: new Date(),
        ...record,
      }));
    }
  }

  const count = await notifyAdminsOfSignup({
    User,
    Notification,
    fullName: "New User",
    email: "new-user@example.test",
  });

  assert.equal(count, 2);
  assert.deepEqual(createdNotifications, [
    { user: userId, message: "New User (new-user@example.test) created an account." },
    { user: otherUserId, message: "New User (new-user@example.test) created an account." },
  ]);
});

test("notification sockets authenticate users and deliver only to their private room", async () => {
  const jwtSecret = "socket-test-secret-that-is-long-enough";
  const users = new Map([
    [userId, { _id: userId, role: "admin", isActive: true }],
    [otherUserId, { _id: otherUserId, role: "user", isActive: true }],
    [outsiderId, { _id: outsiderId, role: "user", isActive: true }],
    [nonMemberId, { _id: nonMemberId, role: "user", isActive: true }],
  ]);
  const team = { _id: teamId, members: [userId, otherUserId, outsiderId] };
  const revokedHashes = new Set();
  const User = {
    findById(id) {
      return {
        select() {
          return this;
        },
        lean: async () => users.get(String(id)) ?? null,
      };
    },
    find(filter) {
      const members = new Set(filter._id.$in.map(String));
      return {
        select() {
          return this;
        },
        lean: async () => [...users.values()].filter((user) =>
          members.has(String(user._id)) && user.role === "admin" && user.isActive !== false,
        ),
      };
    },
  };
  const Team = {
    find(filter) {
      return {
        distinct: async () => team.members.some((member) => String(member) === String(filter.members))
          ? [team._id]
          : [],
      };
    },
    findById(id) {
      return {
        select() {
          return this;
        },
        lean: async () => String(id) === String(team._id) ? team : null,
      };
    },
  };
  const RevokedToken = {
    exists: async ({ tokenHash }) => revokedHashes.has(tokenHash) ? { _id: tokenHash } : null,
  };
  const httpServer = createServer();
  const io = createNotificationSocketServer(httpServer, {
    User,
    Team,
    RevokedToken,
    jwtSecret,
    allowedOrigins: [],
  });
  httpServer.listen(0, "127.0.0.1");
  await once(httpServer, "listening");
  const url = `http://127.0.0.1:${httpServer.address().port}`;
  const owner = connectSocket(url, {
    auth: { token: createToken(userId, jwtSecret, "session-a") },
    transports: ["websocket"],
    reconnection: false,
  });
  const ownerOtherSession = connectSocket(url, {
    auth: { token: createToken(userId, jwtSecret, "session-b") },
    transports: ["websocket"],
    reconnection: false,
  });
  const other = connectSocket(url, {
    auth: { token: createToken(otherUserId, jwtSecret) },
    transports: ["websocket"],
    reconnection: false,
  });
  const unauthenticated = connectSocket(url, {
    transports: ["websocket"],
    reconnection: false,
    autoConnect: false,
  });
  const outsider = connectSocket(url, {
    auth: { token: createToken(outsiderId, jwtSecret) },
    transports: ["websocket"],
    reconnection: false,
  });
  const nonMember = connectSocket(url, {
    auth: { token: createToken(nonMemberId, jwtSecret) },
    transports: ["websocket"],
    reconnection: false,
  });
  const badToken = connectSocket(url, {
    auth: { token: "not-a-valid-token" },
    transports: ["websocket"],
    reconnection: false,
    autoConnect: false,
  });
  const expiredToken = connectSocket(url, {
    auth: {
      token: jwt.sign(
        { sub: userId, jti: "expired-token", sid: "expired-session" },
        jwtSecret,
        { expiresIn: -1, issuer: "pulseworks-api", audience: "pulseworks-client" },
      ),
    },
    transports: ["websocket"],
    reconnection: false,
    autoConnect: false,
  });
  const revokedAccessToken = createToken(userId, jwtSecret, "revoked-session");
  revokedHashes.add(hashToken(revokedAccessToken));
  const revokedToken = connectSocket(url, {
    auth: { token: revokedAccessToken },
    transports: ["websocket"],
    reconnection: false,
    autoConnect: false,
  });

  try {
    await Promise.all([
      once(owner, "connect"),
      once(ownerOtherSession, "connect"),
      once(other, "connect"),
      once(outsider, "connect"),
      once(nonMember, "connect"),
    ]);
    for (const socket of [unauthenticated, badToken, expiredToken, revokedToken]) {
      const connectionError = once(socket, "connect_error");
      socket.connect();
      const [error] = await connectionError;
      assert.match(error.message, /log in|unavailable/);
    }

    const teamSockets = await io.in(teamRoom(teamId)).fetchSockets();
    assert.equal(teamSockets.length, 4);
    assert.equal((await io.in(teamRoom(teamId)).fetchSockets())
      .some((socket) => socket.data.userId === nonMemberId), false);
    await updateTeamSocketRooms(io, outsiderId, teamId, "remove");
    const afterRemoval = await io.in(teamRoom(teamId)).fetchSockets();
    assert.equal(afterRemoval.length, 3);
    await updateTeamSocketRooms(io, outsiderId, teamId, "add");
    const afterAddition = await io.in(teamRoom(teamId)).fetchSockets();
    assert.equal(afterAddition.length, 4);

    let otherReceivedNotification = false;
    other.on("notification:new", () => { otherReceivedNotification = true; });
    const ownerNotification = once(owner, "notification:new");
    const createdAt = new Date();
    emitNotification(io, {
      _id: notificationId,
      user: userId,
      message: "A new account registered.",
      readAt: null,
      task: null,
      createdAt,
    });

    const [received] = await ownerNotification;
    assert.equal(received.id, notificationId);
    assert.equal(received.message, "A new account registered.");
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(otherReceivedNotification, false);

    let outsiderReceivedTask = false;
    outsider.on("task:created", () => { outsiderReceivedTask = true; });
    const ownerTask = once(owner, "task:created");
    const assigneeTask = once(other, "task:created");
    await emitTaskEvent(io, "task:created", {
      _id: taskId,
      user: userId,
      assignedTo: otherUserId,
      team: teamId,
    }, { Team, User });
    await Promise.all([ownerTask, assigneeTask]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(outsiderReceivedTask, false);

    const ownerSessionDisconnected = once(owner, "disconnect");
    io.in("session:" + userId + ":session-a").disconnectSockets(true);
    await ownerSessionDisconnected;
    assert.equal(ownerOtherSession.connected, true);

    const reconnect = once(owner, "connect");
    owner.connect();
    await reconnect;
  } finally {
    owner.disconnect();
    ownerOtherSession.disconnect();
    other.disconnect();
    outsider.disconnect();
    nonMember.disconnect();
    unauthenticated.disconnect();
    badToken.disconnect();
    expiredToken.disconnect();
    revokedToken.disconnect();
    await new Promise((resolve) => io.close(resolve));
  }
});
