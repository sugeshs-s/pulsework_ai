import { Router } from "express";
import mongoose from "mongoose";
import { requireRole } from "../middleware/authMiddleware.js";
import { updateTeamSocketRooms } from "../services/notificationDelivery.js";
import { logger } from "../services/logger.js";

export function createTeamRouter({ User, Team, authenticate }) {
  const router = Router();

  router.get("/", authenticate, async (req, res, next) => {
    try {
      const teams = await Team.find({ members: req.userId })
        .sort({ name: 1 })
        .select("name owner members")
        .lean();
      return res.json({
        teams: teams.map((team) => ({
          id: String(team._id),
          name: team.name,
          owner: String(team.owner),
          members: team.members.map(String),
        })),
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/", authenticate, requireRole("admin"), async (req, res, next) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (!name || name.length > 100) {
        return res.status(400).json({ message: "Enter a team name of 1 to 100 characters." });
      }

      const team = await Team.create({
        name,
        owner: req.userId,
        members: [req.userId],
      });
      return res.status(201).json({
        team: { id: String(team._id), name: team.name, owner: String(team.owner), members: [String(req.userId)] },
      });
    } catch (error) {
      if (error?.code === 11000) {
        return res.status(409).json({ message: "A team with that name already exists." });
      }
      return next(error);
    }
  });

  router.patch("/:id/members", authenticate, requireRole("admin"), async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Enter a valid team ID." });
      }
      const userId = req.body?.userId;
      const action = req.body?.action;
      if (typeof userId !== "string" || !mongoose.isValidObjectId(userId) || !["add", "remove"].includes(action)) {
        return res.status(400).json({ message: "Choose an account and whether to add or remove it." });
      }
      const team = await Team.findOne({ _id: req.params.id, owner: req.userId });
      if (!team) return res.status(404).json({ message: "Team not found." });
      if (action === "remove" && String(team.owner) === userId) {
        return res.status(400).json({ message: "A team owner cannot be removed from their team." });
      }

      const user = await User.findOne({ _id: userId, isActive: { $ne: false } }).select("_id");
      if (!user) return res.status(404).json({ message: "Active account not found." });

      if (action === "add") {
        await Team.updateOne({ _id: team._id }, { $addToSet: { members: user._id } });
      } else {
        await Team.updateOne({ _id: team._id }, { $pull: { members: user._id } });
      }
      logger.info({
        event: "team.membership_changed",
        requestId: req.id,
        actorUserId: req.userId,
        teamId: String(team._id),
        memberUserId: String(user._id),
        action,
      }, "Team membership changed");
      await updateTeamSocketRooms(
        req.app.get("notificationSocket"),
        user._id,
        team._id,
        action,
      );

      const updated = await Team.findById(team._id).select("name owner members").lean();
      return res.json({
        team: {
          id: String(updated._id),
          name: updated.name,
          owner: String(updated.owner),
          members: updated.members.map(String),
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
