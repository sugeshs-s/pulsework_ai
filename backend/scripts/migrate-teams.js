import "../config/envConfig.js";
import mongoose from "mongoose";
import User from "../model/User.js";
import Task from "../model/Task.js";
import Team from "../model/Team.js";
import { mongoUri } from "../config/dbConfig.js";
import { logger } from "../services/logger.js";

if (process.env.ALLOW_DATA_MIGRATION !== "true") {
  throw new Error("Set ALLOW_DATA_MIGRATION=true to run this explicit migration.");
}
if (process.env.NODE_ENV === "production" && process.env.ALLOW_PRODUCTION_MIGRATION !== "true") {
  throw new Error("Production migrations require ALLOW_PRODUCTION_MIGRATION=true.");
}

await mongoose.connect(mongoUri);
try {
  const users = await User.find({}).select("_id fullName").lean();
  let createdTeams = 0;
  let assignedTasks = 0;
  for (const user of users) {
    let team = await Team.findOne({ members: user._id }).select("_id");
    if (!team) {
      team = await Team.create({
        name: `${String(user.fullName).slice(0, 90)}'s team`,
        owner: user._id,
        members: [user._id],
      });
      createdTeams += 1;
    }
    const result = await Task.updateMany(
      { user: user._id, team: null },
      { $set: { team: team._id } },
    );
    assignedTasks += result.modifiedCount;
  }
  logger.info({
    event: "migration.completed",
    migration: "teams",
    createdTeams,
    assignedTasks,
  }, "Team migration complete");
} finally {
  await mongoose.disconnect();
}
