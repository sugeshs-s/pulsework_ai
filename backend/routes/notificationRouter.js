import { Router } from "express";
import mongoose from "mongoose";
import { requireRole } from "../middleware/authMiddleware.js";
import { getValidationMessage, notificationCreateSchema } from "../validators/schemas.js";
import { emitNotification, emitNotificationRead, serializeNotification } from "../services/notificationDelivery.js";

export function createNotificationRouter({ Notification, User, authenticate }) {
  const router = Router();

  router.get("/", authenticate, async (req, res, next) => {
    try {
      const notifications = await Notification.find({ user: req.userId })
        .sort({ createdAt: -1 })
        .limit(100)
        .select("message readAt task createdAt")
        .lean();
      return res.json({ notifications: notifications.map(serializeNotification) });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/", authenticate, requireRole("admin"), async (req, res, next) => {
    try {
      const parsed = notificationCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: getValidationMessage(parsed.error) });
      }

      const recipient = await User.findOne({
        _id: parsed.data.userId,
        isActive: { $ne: false },
      }).select("_id");
      if (!recipient) return res.status(404).json({ message: "Active account not found." });

      const notification = await Notification.create({
        user: recipient._id,
        message: parsed.data.message,
      });
      emitNotification(req.app.get("notificationSocket"), notification);
      return res.status(201).json({ notification: serializeNotification(notification) });
    } catch (error) {
      return next(error);
    }
  });

  router.patch("/:id/read", authenticate, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "Notification not found." });
      }
      const notification = await Notification.findOneAndUpdate(
        { _id: req.params.id, user: req.userId },
        { $set: { readAt: new Date() } },
        { returnDocument: "after" },
      ).select("user message readAt task createdAt").lean();
      if (!notification) return res.status(404).json({ message: "Notification not found." });
      emitNotificationRead(req.app.get("notificationSocket"), notification);
      return res.json({ notification: serializeNotification(notification) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
