import "../config/envConfig.js";
import mongoose from "mongoose";
import Task from "../model/Task.js";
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
  const priorityMappings = [
    ["low", "Low"],
    ["normal", "Medium"],
    ["high", "High"],
  ];
  let migratedPriorities = 0;
  for (const [legacy, canonical] of priorityMappings) {
    const result = await Task.collection.updateMany(
      { priority: legacy },
      { $set: { priority: canonical } },
    );
    migratedPriorities += result.modifiedCount;
  }
  const categories = await Task.collection.updateMany(
    { $or: [{ category: { $exists: false } }, { category: null }, { category: "" }] },
    { $set: { category: "work" } },
  );
  logger.info({
    event: "migration.completed",
    migration: "task_values",
    migratedPriorities,
    migratedCategories: categories.modifiedCount,
  }, "Task value migration complete");
} finally {
  await mongoose.disconnect();
}
