export function notificationRoom(userId) {
  return `user:${String(userId)}`;
}

export function sessionRoom(userId, sessionId) {
  return `session:${String(userId)}:${String(sessionId)}`;
}

export function teamRoom(teamId) {
  return `team:${String(teamId)}`;
}

export async function updateTeamSocketRooms(io, userId, teamId, action) {
  if (!io) return;
  const userSockets = io.in(notificationRoom(userId));
  if (action === "add") {
    await userSockets.socketsJoin(teamRoom(teamId));
  } else {
    await userSockets.socketsLeave(teamRoom(teamId));
  }
  userSockets.emit("team:membership", { teamId: String(teamId), action });
}

export function serializeNotification(notification) {
  return {
    id: String(notification._id),
    message: notification.message,
    readAt: notification.readAt,
    taskId: notification.task
      ? String(notification.task._id ?? notification.task)
      : null,
    createdAt: notification.createdAt,
  };
}

export function emitNotification(io, notification) {
  if (!io) return;
  const userId = notification.user?._id ?? notification.user;
  io.to(notificationRoom(userId)).emit("notification:new", serializeNotification(notification));
}

export function emitNotificationRead(io, notification) {
  if (!io) return;
  const userId = notification.user?._id ?? notification.user;
  io.to(notificationRoom(userId)).emit("notification:read", serializeNotification(notification));
}

export function emitNotificationDeleted(io, notification) {
  if (!io) return;
  const userId = notification.user?._id ?? notification.user;
  io.to(notificationRoom(userId)).emit("notification:deleted", { id: String(notification._id) });
}

export async function emitTaskEvent(io, event, task, { Team, User }) {
  if (!io) return;
  const teamId = task.team?._id ?? task.team;
  const team = await Team.findById(teamId).select("members").lean();
  if (!team) return;
  const admins = await User.find({
    _id: { $in: team.members },
    role: "admin",
    isActive: { $ne: false },
  }).select("_id").lean();
  const memberIds = new Set(team.members.map(String));
  const creatorId = task.user?._id ?? task.user;
  const assigneeId = task.assignedTo?._id ?? task.assignedTo;
  const recipients = new Set([
    ...(creatorId && memberIds.has(String(creatorId)) ? [creatorId] : []),
    ...(assigneeId && memberIds.has(String(assigneeId)) ? [assigneeId] : []),
    ...admins.map((admin) => admin._id),
  ].map(String));
  const payload = { id: String(task._id), teamId: String(teamId) };
  for (const recipientId of recipients) {
    io.to(notificationRoom(recipientId)).emit(event, payload);
  }
}
