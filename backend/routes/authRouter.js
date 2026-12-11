import { Router } from "express";
import {
  createCurrentUserHandler,
  createLoginHandler,
  createLogoutHandler,
  createRefreshHandler,
} from "../controllers/authController.js";

export function createAuthRouter({
  User,
  RevokedToken,
  RefreshToken,
  jwtSecret,
  authenticate,
  authenticateLogout,
  rateLimiter = (_req, _res, next) => next(),
}) {
  const router = Router();

  router.post("/login", rateLimiter, createLoginHandler({ User, RefreshToken, jwtSecret }));
  router.post("/refresh", createRefreshHandler({ User, RefreshToken, jwtSecret }));
  router.get("/me", authenticate, createCurrentUserHandler({ User }));
  router.post("/logout", authenticateLogout, createLogoutHandler({ RevokedToken, RefreshToken }));

  return router;
}
