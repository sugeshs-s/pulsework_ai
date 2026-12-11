import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { hashToken } from "./tokenRevocation.js";
import { notificationRoom, sessionRoom, teamRoom } from "./notificationDelivery.js";
import { logger, safeErrorFields } from "./logger.js";

export function createNotificationSocketServer(
  httpServer,
  { User, Team, RevokedToken, jwtSecret, allowedOrigins },
) {
  const io = new Server(httpServer, {
    ...(allowedOrigins.length > 0 ? { cors: { origin: allowedOrigins } } : {}),
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || !token) {
      logger.warn({ event: "socket.auth_failed", reason: "missing_token" }, "Socket authentication failed");
      return next(new Error("Please log in to receive notifications."));
    }

    let payload;
    try {
      payload = jwt.verify(token, jwtSecret, {
        algorithms: ["HS256"],
        issuer: "pulseworks-api",
        audience: "pulseworks-client",
      });
    } catch {
      logger.warn({ event: "socket.auth_failed", reason: "invalid_token" }, "Socket authentication failed");
      return next(new Error("Your session is invalid. Please log in again."));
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
      logger.warn({ event: "socket.auth_failed", reason: "invalid_token_payload" }, "Socket authentication failed");
      return next(new Error("Your session is invalid. Please log in again."));
    }

    try {
      const [revoked, user, teamIds] = await Promise.all([
        RevokedToken.exists({ tokenHash: hashToken(token) }),
        User.findById(payload.sub).select("role isActive").lean(),
        Team.find({ members: payload.sub }).distinct("_id"),
      ]);
      if (
        revoked ||
        !user ||
        user.isActive === false ||
        (user.role && !["user", "admin"].includes(user.role))
      ) {
        logger.warn({
          event: "socket.auth_failed",
          reason: revoked ? "revoked_token" : "account_unavailable",
          userId: payload.sub,
        }, "Socket authentication failed");
        return next(new Error("Your account is unavailable. Please log in again."));
      }

      socket.data.userId = payload.sub;
      socket.data.sessionId = typeof payload.sid === "string" ? payload.sid : payload.jti;
      socket.data.teamIds = teamIds.map(String);
      socket.data.tokenExpiresAt = payload.exp * 1000;
      return next();
    } catch (error) {
      logger.error({
        event: "socket.authentication_storage_unavailable",
        ...safeErrorFields(error),
      }, "Notification socket authentication storage is unavailable");
      return next(new Error("Authentication storage is unavailable."));
    }
  });

  io.on("connection", (socket) => {
    socket.join(notificationRoom(socket.data.userId));
    socket.join(sessionRoom(socket.data.userId, socket.data.sessionId));
    socket.join(socket.data.teamIds.map(teamRoom));
    logger.info({
      event: "socket.connected",
      userId: socket.data.userId,
      transport: socket.conn.transport.name,
      teamCount: socket.data.teamIds.length,
    }, "Notification socket connected");
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.tokenExpiresAt - Date.now()),
    );
    expiryTimer.unref();
    socket.once("disconnect", (reason) => {
      clearTimeout(expiryTimer);
      logger.info({
        event: "socket.disconnected",
        userId: socket.data.userId,
        reason,
      }, "Notification socket disconnected");
    });
  });

  return io;
}
