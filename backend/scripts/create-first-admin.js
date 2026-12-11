import "../config/envConfig.js";
import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import mongoose from "mongoose";
import User from "../model/User.js";
import Team from "../model/Team.js";
import { connectDatabase } from "../config/dbConfig.js";
import { registrationSchema } from "../validators/schemas.js";
import { createFirstAdmin } from "../services/firstAdminBootstrap.js";
import { logger, safeErrorFields } from "../services/logger.js";

function readHiddenPassword() {
  if (!stdin.isTTY || !stdout.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Run this command from an interactive terminal to enter the password safely.");
  }
  emitKeypressEvents(stdin);

  return new Promise((resolve, reject) => {
    let password = "";
    const cleanup = () => {
      stdin.removeListener("keypress", onKeypress);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    const onKeypress = (character, key = {}) => {
      if (key.ctrl && key.name === "c") {
        cleanup();
        reject(new Error("First admin creation was cancelled."));
      } else if (key.name === "return" || key.name === "enter") {
        cleanup();
        resolve(password);
      } else if (key.name === "backspace") {
        if (password.length > 0) {
          password = password.slice(0, -1);
          stdout.write("\b \b");
        }
      } else if (character && !key.ctrl && !key.meta) {
        password += character;
        stdout.write("*");
      }
    };

    stdout.write("Password: ");
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("keypress", onKeypress);
  });
}

async function promptForIdentity() {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    return {
      fullName: await prompt.question("Full name: "),
      email: await prompt.question("Email: "),
    };
  } finally {
    prompt.close();
  }
}

async function run() {
  if (process.env.ALLOW_FIRST_ADMIN_CREATION !== "true") {
    logger.error({
      event: "bootstrap.first_admin_refused",
      reason: "explicit_opt_in_required",
    }, "Set ALLOW_FIRST_ADMIN_CREATION=true in this shell before running the command");
    process.exitCode = 1;
    return;
  }

  let connectionAttempted = false;
  try {
    connectionAttempted = true;
    await connectDatabase();
    if (await User.exists({ role: "admin" })) {
      logger.warn({
        event: "bootstrap.first_admin_refused",
        reason: "admin_already_exists",
      }, "An administrator already exists; no account was created");
      process.exitCode = 1;
      return;
    }

    const { fullName, email } = await promptForIdentity();
    const password = await readHiddenPassword();
    const parsed = registrationSchema.safeParse({ fullName, email, password });
    if (!parsed.success) {
      logger.error({
        event: "bootstrap.first_admin_refused",
        reason: "invalid_input",
      }, "Name, email, or password did not meet account requirements");
      process.exitCode = 1;
      return;
    }

    const configuredCost = Number.parseInt(process.env.BCRYPT_COST ?? "12", 10);
    const bcryptCost = Number.isInteger(configuredCost) && configuredCost >= 10 && configuredCost <= 14
      ? configuredCost
      : 12;
    const user = await createFirstAdmin({
      User,
      Team,
      ...parsed.data,
      bcryptCost,
    });
    logger.info({
      event: "bootstrap.first_admin_created",
      userId: String(user._id),
    }, "First administrator created");
  } catch (error) {
    logger.error({
      event: "bootstrap.first_admin_failed",
      reason: error?.code === "FIRST_ADMIN_EXISTS" ? "admin_already_exists" : "bootstrap_failed",
      ...safeErrorFields(error),
    }, "First administrator creation failed");
    process.exitCode = 1;
  } finally {
    if (connectionAttempted) {
      try {
        await mongoose.disconnect();
      } catch (error) {
        logger.error({
          event: "bootstrap.database_disconnect_failed",
          ...safeErrorFields(error),
        }, "First administrator command could not close its database connection");
        process.exitCode = 1;
      }
    }
  }
}

await run();
