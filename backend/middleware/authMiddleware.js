import jwt from "jsonwebtoken";
import { hashToken } from "../services/tokenRevocation.js";
import { getUserRole } from "../model/User.js";
import { logAuthFailure, logger, safeErrorFields, safeRoute } from "../services/logger.js";

const AUTH_REQUIRED_MESSAGE = "Please log in to continue.";
const INVALID_SESSION_MESSAGE = "Your session is invalid. Please log in again.";

export function createAuthenticate({ User, RevokedToken, jwtSecret, allowRevoked = false }) {
  return async function authenticate(req, res, next) {
    const authorization = req.get("authorization") ?? "";
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!match) {
      logAuthFailure(req, "missing_token");
      return res.status(401).json({ message: AUTH_REQUIRED_MESSAGE });
    }

    const token = match[1];
    let payload;
    try {
      payload = jwt.verify(token, jwtSecret, {
        algorithms: ["HS256"],
        issuer: "pulseworks-api",
        audience: "pulseworks-client",
      });
    } catch {
      logAuthFailure(req, "invalid_token");
      return res.status(401).json({ message: INVALID_SESSION_MESSAGE });
    }

    if (
      typeof payload !== "object" ||
      payload === null ||
      typeof payload.sub !== "string" ||
      !/^[a-f\d]{24}$/i.test(payload.sub) ||
      typeof payload.jti !== "string" ||
      payload.jti.length < 1 ||
      (payload.sid !== undefined && (typeof payload.sid !== "string" || payload.sid.length < 1)) ||
      !Number.isSafeInteger(payload.exp)
    ) {
      logAuthFailure(req, "invalid_token_payload");
      return res.status(401).json({ message: INVALID_SESSION_MESSAGE });
    }

    const tokenHash = hashToken(token);
    let revoked;
    let user;
    try {
      revoked = await RevokedToken.exists({ tokenHash });
      user = await User.findById(payload.sub).select("role isActive").lean();
    } catch (error) {
      logger.error({
        event: "auth.storage_unavailable",
        requestId: req.id,
        ...safeErrorFields(error),
      }, "Authentication storage is unavailable");
      return res.status(503).json({ message: "Authentication storage is unavailable." });
    }
    if (revoked && !allowRevoked) {
      logAuthFailure(req, "revoked_token");
      return res.status(401).json({ message: INVALID_SESSION_MESSAGE });
    }
    if (!user) {
      logAuthFailure(req, "user_not_found");
      return res.status(401).json({ message: "Your account could not be found. Please log in again." });
    }
    if (user.isActive === false || (user.role && !["user", "admin"].includes(user.role))) {
      logAuthFailure(req, "account_unavailable");
      return res.status(401).json({ message: "Your account is unavailable. Please contact an administrator." });
    }

    req.userId = payload.sub;
    req.userRole = getUserRole(user);
    req.authTokenHash = tokenHash;
    req.authSessionId = typeof payload.sid === "string" ? payload.sid : payload.jti;
    req.authTokenExpiresAt = new Date(payload.exp * 1000);
    req.authTokenWasRevoked = Boolean(revoked);
    return next();
  };
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.userRole !== role) {
      logger.warn({
        event: "auth.role_guard_denied",
        requestId: req.id,
        userId: req.userId ?? null,
        requiredRole: role,
        method: req.method,
        route: safeRoute(req),
        statusCode: 403,
      }, "Role authorization denied");
      return res.status(403).json({ message: "You do not have permission to access this resource." });
    }
    return next();
  };
}
