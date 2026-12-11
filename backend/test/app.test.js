import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "test-jwt-secret-that-is-long-enough-for-app-tests";
}

const { default: app, createAuthRateLimiter } = await import("../app.js");
const { default: User } = await import("../model/User.js");
const { default: Employee } = await import("../model/Employee.js");
const { default: RevokedToken } = await import("../model/RevokedToken.js");
const { createToken } = await import("../services/tokenRevocation.js");

async function getLimiterStatuses(middleware, count) {
  const testApp = express();
  testApp.post("/login", middleware, (_req, res) => res.sendStatus(200));
  const server = testApp.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const url = `http://127.0.0.1:${server.address().port}/login`;
    const statuses = [];
    for (let attempt = 0; attempt < count; attempt += 1) {
      const response = await fetch(url, { method: "POST" });
      statuses.push(response.status);
    }
    return statuses;
  } finally {
    server.close();
    await once(server, "close");
  }
}

test("auth attempt limit is disabled in development and retained in production", async () => {
  const developmentStatuses = await getLimiterStatuses(createAuthRateLimiter("development"), 12);
  const productionStatuses = await getLimiterStatuses(createAuthRateLimiter("production"), 11);

  assert.deepEqual(developmentStatuses, Array(12).fill(200));
  assert.deepEqual(productionStatuses, [...Array(10).fill(200), 429]);
});

test("dependency health endpoint is registered and reports readiness without secrets", async () => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health/dependencies`);
    const body = await response.json();
    const requestId = response.headers.get("x-request-id");

    assert.equal(response.status, 503);
    assert.match(requestId, /^[0-9a-f-]{36}$/i);
    assert.equal(body.dependencies.database, "disconnected");
    assert.ok(["configured", "not configured"].includes(body.dependencies.cloudinary));
    assert.ok(["configured", "not configured"].includes(body.dependencies.gemini));
    assert.equal(JSON.stringify(body).includes(process.env.JWT_SECRET), false);
    const secondResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/health/dependencies`);
    assert.notEqual(secondResponse.headers.get("x-request-id"), requestId);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("the obsolete task-draft endpoint is not registered", async () => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/ai/task-draft`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Write a task" }),
    });
    assert.equal(response.status, 404);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("admin email updates keep a linked employee email synchronized", async () => {
  const adminId = "65a000000000000000000002";
  const userId = "65a000000000000000000001";
  const linkedEmployee = { _id: "65a000000000000000000003", user: userId, email: "old@example.test" };
  const originalMethods = {
    userFindById: User.findById,
    userFindOne: User.findOne,
    userFindOneAndUpdate: User.findOneAndUpdate,
    employeeFindOne: Employee.findOne,
    employeeExists: Employee.exists,
    employeeUpdateOne: Employee.updateOne,
    revokedExists: RevokedToken.exists,
  };
  const query = (value) => ({
    select() { return this; },
    lean: async () => value,
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  });
  User.findById = () => query({ _id: adminId, role: "admin", isActive: true });
  User.findOne = (filter) => query(
    String(filter._id) === userId ? { _id: userId, email: "old@example.test" } : null,
  );
  User.findOneAndUpdate = (_filter, update) => query({
    _id: userId,
    fullName: "Linked User",
    email: update.$set.email,
    profilePhotoUrl: null,
  });
  Employee.findOne = () => query(linkedEmployee);
  Employee.exists = async () => false;
  Employee.updateOne = async (_filter, update) => {
    linkedEmployee.email = update.$set.email;
    return { modifiedCount: 1 };
  };
  RevokedToken.exists = async () => null;

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/users/${userId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${createToken(adminId, process.env.JWT_SECRET)}`,
      },
      body: JSON.stringify({ email: "new@example.test" }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.email, "new@example.test");
    assert.equal(linkedEmployee.email, "new@example.test");
  } finally {
    server.close();
    await once(server, "close");
    User.findById = originalMethods.userFindById;
    User.findOne = originalMethods.userFindOne;
    User.findOneAndUpdate = originalMethods.userFindOneAndUpdate;
    Employee.findOne = originalMethods.employeeFindOne;
    Employee.exists = originalMethods.employeeExists;
    Employee.updateOne = originalMethods.employeeUpdateOne;
    RevokedToken.exists = originalMethods.revokedExists;
  }
});
