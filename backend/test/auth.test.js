import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { createAuthRouter } from "../routes/authRouter.js";
import { createEmployeeRouter } from "../routes/employeeRouter.js";
import { createAuthenticate, requireRole } from "../middleware/authMiddleware.js";
import RevokedToken from "../model/RevokedToken.js";
import RefreshToken from "../model/RefreshToken.js";
import { employeeUpdateSchema } from "../validators/schemas.js";
import { revokeUserRefreshTokens } from "../services/authSession.js";

const jwtSecret = "test-jwt-secret-that-is-long-enough-for-tests";
const password = "test-password";
const employeeId = "65a000000000000000000001";
const adminId = "65a000000000000000000002";
const otherUserId = "65a000000000000000000003";

async function createHarness() {
  const passwordHash = await bcrypt.hash(password, 4);
  const users = new Map([
    [employeeId, {
      _id: employeeId,
      id: employeeId,
      fullName: "Employee One",
      email: "employee@example.test",
      passwordHash,
      role: "user",
      profilePhotoUrl: null,
    }],
    [adminId, {
      _id: adminId,
      id: adminId,
      fullName: "Admin One",
      email: "admin@example.test",
      passwordHash,
      role: "admin",
      profilePhotoUrl: null,
    }],
    [otherUserId, {
      _id: otherUserId,
      id: otherUserId,
      fullName: "Employee Two",
      email: "employee2@example.test",
      passwordHash,
      role: "user",
      profilePhotoUrl: null,
    }],
  ]);
  const revokedTokens = new Map();
  const refreshTokens = new Map();
  let rateLimiterCalls = 0;
  let revocationStoreUnavailable = false;
  let revocationWriteUnavailable = false;

  class User {
    static findOne({ email }) {
      return {
        select: async () => [...users.values()].find((user) => user.email === email) ?? null,
      };
    }

    static findById(id) {
      const query = {
        select() { return this; },
        lean: async () => users.get(String(id)) ?? null,
        then(resolve, reject) { return Promise.resolve(users.get(String(id)) ?? null).then(resolve, reject); },
      };
      return query;
    }

    static find() {
      return {
        sort() {
          return this;
        },
        select() {
          return this;
        },
        lean: async () => [...users.values()].filter((user) => user.role === "user"),
      };
    }
  }

  class RevokedTokenStore {
    static async exists({ tokenHash }) {
      if (revocationStoreUnavailable) throw new Error("Revocation store unavailable");
      return revokedTokens.has(tokenHash) ? { _id: tokenHash } : null;
    }

    static async updateOne({ tokenHash }, update) {
      if (revocationStoreUnavailable) throw new Error("Revocation store unavailable");
      if (revocationWriteUnavailable) throw new Error("Revocation store is read-only");
      if (!revokedTokens.has(tokenHash)) {
        revokedTokens.set(tokenHash, {
          tokenHash,
          ...update.$setOnInsert,
        });
      }
    }
  }

  class RefreshTokenStore {
    static async create(values) {
      const record = { _id: values.tokenHash, revokedAt: null, ...values };
      refreshTokens.set(values.tokenHash, record);
      return record;
    }

    static findOne({ tokenHash }) {
      const query = {
        select() { return this; },
        then(resolve, reject) { return Promise.resolve(refreshTokens.get(tokenHash) ?? null).then(resolve, reject); },
      };
      return query;
    }

    static async findOneAndUpdate(filter, update) {
      const record = [...refreshTokens.values()].find((item) =>
        String(item._id) === String(filter._id) &&
        item.revokedAt === filter.revokedAt &&
        item.expiresAt > filter.expiresAt.$gt,
      );
      if (!record) return null;
      Object.assign(record, update.$set);
      return record;
    }

    static async updateMany(filter, update) {
      let modifiedCount = 0;
      for (const record of refreshTokens.values()) {
        const matchesFamily = filter.familyId === undefined || record.familyId === filter.familyId;
        const matchesUser = filter.user === undefined || String(record.user) === String(filter.user);
        const matchesActive = filter.revokedAt !== null || record.revokedAt === null;
        if (matchesFamily && matchesUser && matchesActive) {
          Object.assign(record, update.$set);
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    }
  }

  const authenticate = createAuthenticate({ User, RevokedToken: RevokedTokenStore, jwtSecret });
  const authenticateLogout = createAuthenticate({
    User,
    RevokedToken: RevokedTokenStore,
    jwtSecret,
    allowRevoked: true,
  });
  const app = express();
  app.use(express.json());
  app.use("/api/auth", createAuthRouter({
    User,
    RevokedToken: RevokedTokenStore,
    RefreshToken: RefreshTokenStore,
    jwtSecret,
    authenticate,
    authenticateLogout,
    rateLimiter: (_req, _res, next) => {
      rateLimiterCalls += 1;
      next();
    },
  }));
  app.use("/api", createEmployeeRouter({ User, authenticate }));
  app.get("/api/tasks", authenticate, (_req, res) => res.json({ tasks: [] }));
  app.post("/api/tasks", authenticate, (_req, res) => res.status(201).json({ task: { id: "task-id" } }));
  app.get("/api/admin/users", authenticate, requireRole("admin"), (_req, res) => res.json({ users: [] }));
  app.use((error, _req, res, _next) => {
    res.status(503).json({ message: "Authentication storage is unavailable." });
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    revokedTokens,
    refreshTokens,
    RefreshTokenStore,
    getRateLimiterCalls() {
      return rateLimiterCalls;
    },
    setRevocationStoreUnavailable(value) {
      revocationStoreUnavailable = value;
    },
    setRevocationWriteUnavailable(value) {
      revocationWriteUnavailable = value;
    },
    async close() {
      server.close();
      await once(server, "close");
    },
  };
}

async function login(baseUrl, email) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { response, body: await response.json() };
}

async function requestWithToken(baseUrl, path, token, method = "GET") {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
  });
}

function cookiePairs(response) {
  return response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
}

test("login issues a valid token and /api/auth/me returns the authenticated user", async () => {
  const harness = await createHarness();
  try {
    const { response, body } = await login(harness.baseUrl, "employee@example.test");
    assert.equal(response.status, 200);
    assert.equal(body.user.role, "user");
    assert.equal(typeof body.token, "string");
    assert.equal(typeof body.csrfToken, "string");
    assert.ok(response.headers.getSetCookie().some((cookie) => cookie.includes("pulseworks_refresh=") && /httponly/i.test(cookie)));
    assert.ok(response.headers.getSetCookie().some((cookie) => cookie.includes("pulseworks_csrf=") && !/httponly/i.test(cookie)));
    const tokenPayload = jwt.decode(body.token);
    assert.equal(tokenPayload.exp - tokenPayload.iat, 5 * 60);

    const profileResponse = await requestWithToken(harness.baseUrl, "/api/auth/me", body.token);
    assert.equal(profileResponse.status, 200);
    assert.equal((await profileResponse.json()).user.email, "employee@example.test");
    assert.equal(harness.getRateLimiterCalls(), 1);
  } finally {
    await harness.close();
  }
});

test("refresh rotates its HttpOnly cookie and rejects missing CSRF or reused tokens", async () => {
  const harness = await createHarness();
  try {
    const first = await login(harness.baseUrl, "employee@example.test");
    const originalCookies = cookiePairs(first.response);
    const originalRefresh = originalCookies.find((cookie) => cookie.startsWith("pulseworks_refresh="));
    const originalCsrf = originalCookies.find((cookie) => cookie.startsWith("pulseworks_csrf="));
    const csrfToken = first.body.csrfToken;

    const missingCsrf = await fetch(`${harness.baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: { Cookie: `${originalRefresh}; ${originalCsrf}` },
    });
    assert.equal(missingCsrf.status, 403);

    const rotated = await fetch(`${harness.baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `${originalRefresh}; ${originalCsrf}`,
        "X-CSRF-Token": csrfToken,
      },
    });
    assert.equal(rotated.status, 200);
    const rotatedBody = await rotated.json();
    assert.equal(typeof rotatedBody.token, "string");
    assert.notEqual(rotatedBody.token, first.body.token);
    const rotatedCookies = cookiePairs(rotated);
    const rotatedRefresh = rotatedCookies.find((cookie) => cookie.startsWith("pulseworks_refresh="));
    const rotatedCsrf = rotatedCookies.find((cookie) => cookie.startsWith("pulseworks_csrf="));
    assert.notEqual(rotatedRefresh, originalRefresh);

    const reused = await fetch(`${harness.baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `${originalRefresh}; ${rotatedCsrf}`,
        "X-CSRF-Token": rotatedBody.csrfToken,
      },
    });
    assert.equal(reused.status, 401);
    assert.ok([...harness.refreshTokens.values()].every((record) => record.revokedAt instanceof Date));
    assert.equal(harness.getRateLimiterCalls(), 1);
  } finally {
    await harness.close();
  }
});

test("logout revokes only the current token and repeated logout is safe", async () => {
  const harness = await createHarness();
  try {
    const first = await login(harness.baseUrl, "employee@example.test");
    const second = await login(harness.baseUrl, "employee@example.test");
    const otherAccount = await login(harness.baseUrl, "employee2@example.test");
    assert.notEqual(first.body.token, second.body.token);

    const logoutResponse = await fetch(`${harness.baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${first.body.token}`,
        Cookie: cookiePairs(first.response).join("; "),
      },
    });
    assert.equal(logoutResponse.status, 200);
    assert.equal((await logoutResponse.json()).message, "Logged out successfully.");

    const repeatedLogoutResponse = await requestWithToken(
      harness.baseUrl,
      "/api/auth/logout",
      first.body.token,
      "POST",
    );
    assert.equal(repeatedLogoutResponse.status, 200);

    assert.equal((await requestWithToken(harness.baseUrl, "/api/auth/me", first.body.token)).status, 401);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/tasks?scope=mine", first.body.token)).status, 401);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/tasks", first.body.token, "POST")).status, 401);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/admin/users", first.body.token)).status, 401);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/auth/me", second.body.token)).status, 200);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/auth/me", otherAccount.body.token)).status, 200);
    const firstFamilyId = [...harness.refreshTokens.values()].find((record) =>
      record.user === employeeId,
    ).familyId;
    assert.ok([...harness.refreshTokens.values()]
      .filter((record) => record.familyId === firstFamilyId)
      .every((record) => record.revokedAt instanceof Date));

    const loggedInAgain = await login(harness.baseUrl, "employee@example.test");
    assert.equal(loggedInAgain.response.status, 200);
    assert.notEqual(loggedInAgain.body.token, first.body.token);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/auth/me", loggedInAgain.body.token)).status, 200);

    const [storedRecord] = harness.revokedTokens.values();
    assert.equal(storedRecord.tokenHash.length, 64);
    assert.notEqual(storedRecord.tokenHash, first.body.token);
    assert.ok(storedRecord.expiresAt instanceof Date);
    assert.equal(Object.hasOwn(storedRecord, "token"), false);
  } finally {
    await harness.close();
  }
});

test("disabling an account revokes all of its refresh sessions", async () => {
  const harness = await createHarness();
  try {
    await login(harness.baseUrl, "employee@example.test");
    await login(harness.baseUrl, "employee@example.test");
    await login(harness.baseUrl, "employee2@example.test");
    await revokeUserRefreshTokens(harness.RefreshTokenStore, employeeId);
    const userSessions = [...harness.refreshTokens.values()].filter((record) => record.user === employeeId);
    const otherSessions = [...harness.refreshTokens.values()].filter((record) => record.user === otherUserId);
    assert.ok(userSessions.every((record) => record.revokedAt instanceof Date));
    assert.ok(otherSessions.every((record) => record.revokedAt === null));
  } finally {
    await harness.close();
  }
});

test("invalid and expired tokens are rejected", async () => {
  const harness = await createHarness();
  try {
    const invalidResponse = await requestWithToken(harness.baseUrl, "/api/auth/me", "not-a-jwt");
    assert.equal(invalidResponse.status, 401);

    const expiredToken = jwt.sign(
      { sub: employeeId, jti: "expired-session" },
      jwtSecret,
      { algorithm: "HS256", expiresIn: -1 },
    );
    const expiredResponse = await requestWithToken(harness.baseUrl, "/api/auth/me", expiredToken);
    assert.equal(expiredResponse.status, 401);

    const malformedHeaderResponse = await fetch(`${harness.baseUrl}/api/auth/me`, {
      headers: { Authorization: "Bearer token extra" },
    });
    assert.equal(malformedHeaderResponse.status, 401);
  } finally {
    await harness.close();
  }
});

test("employee and admin authorization remains role protected", async () => {
  const harness = await createHarness();
  try {
    const employee = await login(harness.baseUrl, "employee@example.test");
    const admin = await login(harness.baseUrl, "admin@example.test");

    assert.equal((await requestWithToken(harness.baseUrl, "/api/tasks", employee.body.token)).status, 200);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/employees", employee.body.token)).status, 200);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/admin/users", employee.body.token)).status, 403);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/admin/users", admin.body.token)).status, 200);
    assert.equal((await requestWithToken(harness.baseUrl, "/api/employees", admin.body.token)).status, 200);
    assert.equal((await fetch(`${harness.baseUrl}/api/employees`)).status, 401);

    assert.equal(
      (await requestWithToken(harness.baseUrl, "/api/auth/logout", admin.body.token, "POST")).status,
      200,
    );
    assert.equal((await requestWithToken(harness.baseUrl, "/api/admin/users", admin.body.token)).status, 401);

    const newAdminSession = await login(harness.baseUrl, "admin@example.test");
    assert.equal(
      (await requestWithToken(harness.baseUrl, "/api/admin/users", newAdminSession.body.token)).status,
      200,
    );
  } finally {
    await harness.close();
  }
});

test("revocation database failures fail closed for protected routes", async () => {
  const harness = await createHarness();
  try {
    const { body } = await login(harness.baseUrl, "employee@example.test");
    harness.setRevocationStoreUnavailable(true);

    const response = await requestWithToken(harness.baseUrl, "/api/tasks", body.token);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { message: "Authentication storage is unavailable." });
  } finally {
    await harness.close();
  }
});

test("logout does not report success when the revocation write fails", async () => {
  const harness = await createHarness();
  try {
    const { body } = await login(harness.baseUrl, "employee@example.test");
    harness.setRevocationWriteUnavailable(true);

    const response = await requestWithToken(harness.baseUrl, "/api/auth/logout", body.token, "POST");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { message: "Authentication storage is unavailable." });
  } finally {
    await harness.close();
  }
});

test("revoked-token model hashes are unique and expire automatically", () => {
  const indexes = RevokedToken.schema.indexes();
  assert.ok(indexes.some(([fields, options]) => fields.tokenHash === 1 && options.unique === true));
  assert.ok(indexes.some(([fields, options]) => fields.expiresAt === 1 && options.expireAfterSeconds === 0));
  assert.ok(mongoose.modelNames().includes("RevokedToken"));
});

test("employee PATCH schema does not apply the creation status default", () => {
  assert.deepEqual(employeeUpdateSchema.parse({ fullName: "Updated" }), { fullName: "Updated" });
  assert.deepEqual(employeeUpdateSchema.parse({ status: "inactive" }), { status: "inactive" });
  assert.ok(RefreshToken.schema.indexes().some(([fields, options]) =>
    fields.expiresAt === 1 && options.expireAfterSeconds === 0,
  ));
});
