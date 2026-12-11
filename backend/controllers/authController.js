import bcrypt from "bcryptjs";
import { revokeToken } from "../services/tokenRevocation.js";
import {
  clearAuthCookies,
  issueAuthSession,
  refreshAuthSession,
  revokeRefreshCookie,
} from "../services/authSession.js";
import { getUserRole } from "../model/User.js";
import { sessionRoom } from "../services/notificationDelivery.js";
import { logAuthFailure } from "../services/logger.js";
import { loginSchema, getValidationMessage } from "../validators/schemas.js";

export function createLoginHandler({ User, RefreshToken, jwtSecret }) {
  return async function login(req, res, next) {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        logAuthFailure(req, "invalid_login_input", 400);
        return res.status(400).json({ message: getValidationMessage(parsed.error) });
      }
      const { email, password } = parsed.data;
      const user = await User.findOne({ email }).select("+passwordHash");

      if (
        !user ||
        user.isActive === false ||
        (user.role && !["user", "admin"].includes(user.role)) ||
        !(await bcrypt.compare(password, user.passwordHash))
      ) {
        logAuthFailure(req, "invalid_credentials");
        return res.status(401).json({ message: "The email or password is incorrect." });
      }

      const session = await issueAuthSession({
        userId: user.id,
        jwtSecret,
        RefreshToken,
        res,
      });
      return res.json({
        ...session,
        user: {
          id: String(user._id),
          fullName: user.fullName,
          email: user.email,
          profilePhotoUrl: user.profilePhotoUrl,
          role: getUserRole(user),
        },
      });
    } catch (error) {
      return next(error);
    }
  };
}

export function createRefreshHandler({ User, RefreshToken, jwtSecret }) {
  return async function refresh(req, res, next) {
    try {
      const result = await refreshAuthSession({ req, res, User, RefreshToken, jwtSecret });
      if (result.status === 401 || result.status === 403) {
        logAuthFailure(req, result.status === 403 ? "invalid_csrf_token" : "refresh_rejected", result.status);
      }
      return res.status(result.status).json(result.body);
    } catch (error) {
      return next(error);
    }
  };
}

export function createCurrentUserHandler({ User }) {
  return async function getCurrentUser(req, res, next) {
    try {
      const user = await User.findById(req.userId)
        .select("fullName email profilePhotoUrl role")
        .lean();
      if (!user) {
        return res.status(401).json({ message: "Your account could not be found. Please log in again." });
      }

      return res.json({
        user: {
          id: String(user._id),
          fullName: user.fullName,
          email: user.email,
          profilePhotoUrl: user.profilePhotoUrl,
          role: getUserRole(user),
        },
      });
    } catch (error) {
      return next(error);
    }
  };
}

export function createLogoutHandler({ RevokedToken, RefreshToken }) {
  return async function logout(req, res, next) {
    try {
      if (RefreshToken) await revokeRefreshCookie(RefreshToken, req);
      if (!req.authTokenWasRevoked) {
        await revokeToken(RevokedToken, req.authTokenHash, req.authTokenExpiresAt);
      }
      req.app.get("notificationSocket")
        ?.in(sessionRoom(req.userId, req.authSessionId))
        .disconnectSockets(true);
      clearAuthCookies(res);
      return res.json({ message: "Logged out successfully." });
    } catch (error) {
      return next(error);
    }
  };
}
