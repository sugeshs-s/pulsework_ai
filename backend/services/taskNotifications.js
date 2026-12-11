export function getTaskUpdateNotifications({ actorId, currentTask, task, updates }) {
  const previousAssigneeId = currentTask.assignedTo ? String(currentTask.assignedTo) : null;
  const nextAssigneeId = updates.assignedTo !== undefined
    ? (updates.assignedTo ? String(updates.assignedTo) : null)
    : previousAssigneeId;
  const notifications = [];

  if (nextAssigneeId && nextAssigneeId !== previousAssigneeId && nextAssigneeId !== actorId) {
    notifications.push([nextAssigneeId, `You were assigned "${task.title}".`]);
  }
  if (updates.status !== undefined && updates.status !== currentTask.status) {
    const recipients = new Set([String(currentTask.user), nextAssigneeId].filter(
      (recipientId) => recipientId && recipientId !== actorId,
    ));
    for (const recipientId of recipients) {
      notifications.push([recipientId, `"${task.title}" is now ${task.status.toLowerCase()}.`]);
    }
  }
  return notifications;
}
