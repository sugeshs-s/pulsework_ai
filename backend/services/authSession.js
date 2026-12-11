import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createToken, hashToken } from "./tokenRevocation.js";

const refreshCookieName = "pulseworks_refresh";
const csrfCookieName = "pulseworks_csrf";
const refreshLifetimeMs = 7 * 24 * 60 * 60 * 1000;

function cookieOptions(httpOnly) {
  const production = process.env.NODE_ENV === "production";
  return {
    httpOnly,
    secure: production,
    sameSite: production ? "none" : "lax",
    path: "/api/auth",
    maxAge: refreshLifetimeMs,
  };
}

function readCookie(req, name) {
  const cookies = req.get("cookie") ?? "";
  const match = cookies.split(";").map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : "";
}

function tokensMatch(left, right) {
  if (!left || !right) return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export async function issueAuthSession({ userId, jwtSecret, RefreshToken, res }) {
  const refreshToken = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + refreshLifetimeMs);
  const familyId = randomUUID();
  await RefreshToken.create({
    tokenHash: hashToken(refreshToken),
    user: userId,
    familyId,
    expiresAt,
  });
  res.cookie(refreshCookieName, refreshToken, cookieOptions(true));
  res.cookie(csrfCookieName, csrfToken, cookieOptions(false));
  return { token: createToken(String(userId), jwtSecret, familyId), csrfToken };
}

export async function refreshAuthSession({ req, res, User, RefreshToken, jwtSecret }) {
  const refreshToken = readCookie(req, refreshCookieName);
  const csrfCookie = readCookie(req, csrfCookieName);
  const csrfHeader = req.get("x-csrf-token") ?? "";
  if (!tokensMatch(csrfCookie, csrfHeader)) {
    return { status: 403, body: { message: "The CSRF token is missing or invalid." } };
  }
  if (!refreshToken) {
    clearAuthCookies(res);
    return { status: 401, body: { message: "Your session has expired. Please log in again." } };
  }

  const tokenHash = hashToken(refreshToken);
  const record = await RefreshToken.findOne({ tokenHash }).select("user familyId expiresAt revokedAt");
  if (!record) {
    clearAuthCookies(res);
    return { status: 401, body: { message: "Your session has expired. Please log in again." } };
  }
  const now = new Date();
  if (record.revokedAt || record.expiresAt <= now) {
    if (record.revokedAt) {
      await RefreshToken.updateMany(
        { familyId: record.familyId, revokedAt: null },
        { $set: { revokedAt: now } },
      );
    }
    clearAuthCookies(res);
    return { status: 401, body: { message: "Your session has expired. Please log in again." } };
  }

  const user = await User.findById(record.user).select("isActive");
  if (!user || user.isActive === false) {
    await RefreshToken.updateMany(
      { user: record.user, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    clearAuthCookies(res);
    return { status: 401, body: { message: "Your account is unavailable. Please contact an administrator." } };
  }

  const nextRefreshToken = randomBytes(32).toString("base64url");
  const nextCsrfToken = randomBytes(32).toString("base64url");
  const nextTokenHash = hashToken(nextRefreshToken);
  const expiresAt = new Date(Date.now() + refreshLifetimeMs);
  await RefreshToken.create({
    tokenHash: nextTokenHash,
    user: record.user,
    familyId: record.familyId,
    expiresAt,
  });
  const rotated = await RefreshToken.findOneAndUpdate(
    { _id: record._id, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now, replacedByHash: nextTokenHash } },
    { returnDocument: "after" },
  );
  if (!rotated) {
    await RefreshToken.updateMany(
      { familyId: record.familyId, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    clearAuthCookies(res);
    return { status: 401, body: { message: "Your session has expired. Please log in again." } };
  }

  res.cookie(refreshCookieName, nextRefreshToken, cookieOptions(true));
  res.cookie(csrfCookieName, nextCsrfToken, cookieOptions(false));
  return {
    status: 200,
    body: {
      token: createToken(String(record.user), jwtSecret, record.familyId),
      csrfToken: nextCsrfToken,
    },
  };
}

export async function revokeRefreshCookie(RefreshToken, req) {
  const refreshToken = readCookie(req, refreshCookieName);
  if (!refreshToken) return;
  const record = await RefreshToken.findOne({ tokenHash: hashToken(refreshToken) }).select("familyId");
  if (!record) return;
  await RefreshToken.updateMany(
    { familyId: record.familyId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export async function revokeUserRefreshTokens(RefreshToken, userId) {
  await RefreshToken.updateMany(
    { user: userId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export function clearAuthCookies(res) {
  const { maxAge, ...options } = cookieOptions(true);
  res.clearCookie(refreshCookieName, options);
  res.clearCookie(csrfCookieName, { ...options, httpOnly: false });
}
