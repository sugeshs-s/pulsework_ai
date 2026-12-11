import mongoose from "mongoose";

function createHttpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export async function getAuthorizedTenantIds(Team, userId) {
  const teamIds = await Team.find({ members: userId }).distinct("_id");
  return teamIds.map(String);
}

/**
 * Resolves the target tenant (Team) for document uploads and verifies membership.
 */
export async function resolveUploadTenant(Team, userId, requestedTenantId) {
  if (requestedTenantId !== undefined && requestedTenantId !== "") {
    if (!mongoose.isValidObjectId(requestedTenantId)) {
      throw createHttpError("Enter a valid tenant ID.", 400);
    }
    const memberTeam = await Team.findOne({ _id: requestedTenantId, members: userId })
      .select("_id")
      .lean();
    if (memberTeam) return String(memberTeam._id);

    const exists = await Team.exists({ _id: requestedTenantId });
    if (exists) {
      throw createHttpError("You do not have access to this tenant.", 403);
    }
    throw createHttpError("Tenant not found.", 404);
  }

  const defaultTeam = await Team.findOne({ members: userId })
    .sort({ createdAt: 1 })
    .select("_id")
    .lean();
  if (!defaultTeam) {
    throw createHttpError(
      "Your account has no tenant yet. Ask an administrator to add you to a team.",
      409,
    );
  }
  return String(defaultTeam._id);
}

/**
 * Returns the authorized tenant IDs for queries, verifying an explicit tenantId if supplied.
 */
export async function authorizeTenantFilter(Team, userId, requestedTenantId) {
  const allowedTenantIds = await getAuthorizedTenantIds(Team, userId);

  if (requestedTenantId !== undefined && requestedTenantId !== "") {
    if (!mongoose.isValidObjectId(requestedTenantId)) {
      throw createHttpError("Enter a valid tenant ID.", 400);
    }
    if (!allowedTenantIds.includes(String(requestedTenantId))) {
      throw createHttpError("You do not have access to this tenant.", 403);
    }
    return [String(requestedTenantId)];
  }

  return allowedTenantIds;
}
