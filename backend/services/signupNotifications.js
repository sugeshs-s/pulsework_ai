import { emitNotification } from "./notificationDelivery.js";

export async function notifyAdminsOfSignup({ User, Notification, io, fullName, email }) {
  const admins = await User.find({
    role: "admin",
    isActive: { $ne: false },
  }).select("_id").lean();

  if (admins.length === 0) return 0;

  const notifications = await Notification.insertMany(admins.map((admin) => ({
    user: admin._id,
    message: `${fullName} (${email}) created an account.`,
  })));
  for (const notification of notifications) emitNotification(io, notification);
  return notifications.length;
}
