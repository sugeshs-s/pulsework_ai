<<<<<<< HEAD
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const employeeRoutes = require("./routes/employeeRoutes");

const app = express();
app.use(cors());
app.use(express.json());
app.use("/api/employees", employeeRoutes);

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected");
    app.listen(process.env.PORT || 5000, () => console.log("Server running"));
  })
  .catch((err) => console.error("MongoDB connection error:", err));
=======
import "./config/envConfig.js";
import { createServer } from "node:http";
import mongoose from "mongoose";
import { apiPort, connectDatabase } from "./config/dbConfig.js";
import jwtSecret from "./config/jwtConfig.js";
import User from "./model/User.js";
import Team from "./model/Team.js";
import RevokedToken from "./model/RevokedToken.js";
import RefreshToken from "./model/RefreshToken.js";
import app, { allowedOrigins } from "./app.js";
import { createNotificationSocketServer } from "./services/notificationSocket.js";
import { logger, safeErrorFields } from "./services/logger.js";

let httpServer;
let io;
let shutdownPromise;

async function startupStep(stage, operation) {
  try {
    return await operation();
  } catch (error) {
    logger.fatal({
      event: "startup.failed",
      stage,
      ...safeErrorFields(error),
    }, "PulseWorks API startup failed");
    throw error;
  }
}

async function startServer() {
  await startupStep("database_connection", connectDatabase);
  await startupStep("token_store_indexes", async () => {
    await RevokedToken.init();
    await RefreshToken.init();
  });
  await startupStep("http_server_setup", () => {
    httpServer = createServer(app);
    io = createNotificationSocketServer(httpServer, {
      User,
      Team,
      RevokedToken,
      jwtSecret,
      allowedOrigins,
    });
    app.set("notificationSocket", io);
  });
  await startupStep("http_listen", () => new Promise((resolve, reject) => {
    const onError = (error) => {
      httpServer.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      httpServer.off("error", onError);
      logger.info({ event: "server.listening", port: apiPort }, "PulseWorks API is listening");
      resolve();
    };
    httpServer.once("error", onError);
    httpServer.once("listening", onListening);
    httpServer.listen(apiPort);
  }));
}

function shutdown(reason, exitCode = 0) {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    logger.info({ event: "process.shutdown", reason, exitCode }, "PulseWorks API is shutting down");
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    } else if (httpServer?.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    try {
      await mongoose.disconnect();
    } catch (error) {
      logger.error({
        event: "database.disconnect_failed",
        ...safeErrorFields(error),
      }, "MongoDB disconnect failed during shutdown");
      exitCode = 1;
    }
    process.exitCode = exitCode;
    await new Promise((resolve) => logger.flush(resolve));
  })();
  return shutdownPromise;
}

process.on("uncaughtException", (error) => {
  logger.fatal({
    event: "process.uncaught_exception",
    ...safeErrorFields(error),
  }, "Uncaught exception");
  void shutdown("uncaught_exception", 1);
});

process.on("unhandledRejection", (reason) => {
  logger.fatal({
    event: "process.unhandled_rejection",
    ...safeErrorFields(reason),
  }, "Unhandled promise rejection");
  void shutdown("unhandled_rejection", 1);
});

process.once("SIGTERM", () => { void shutdown("SIGTERM"); });
process.once("SIGINT", () => { void shutdown("SIGINT"); });

try {
  await startServer();
} catch {
  await shutdown("startup_failure", 1);
}
>>>>>>> f419748 (sugi 1)
