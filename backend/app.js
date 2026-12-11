import "./config/envConfig.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import cloudinary from "./config/cloudinaryConfig.js";
import jwtSecret from "./config/jwtConfig.js";
import User, { getUserRole } from "./model/User.js";
import Task from "./model/Task.js";
import RevokedToken from "./model/RevokedToken.js";
import RefreshToken from "./model/RefreshToken.js";
import { createAuthenticate, requireRole } from "./middleware/authMiddleware.js";
import { issueAuthSession, revokeUserRefreshTokens } from "./services/authSession.js";
import {
  emitNotification,
  emitNotificationDeleted,
  emitTaskEvent,
} from "./services/notificationDelivery.js";
import { getTaskUpdateNotifications } from "./services/taskNotifications.js";
import { notifyAdminsOfSignup } from "./services/signupNotifications.js";
import { createHttpLogger, logger, safeErrorFields, safeRoute } from "./services/logger.js";
import { createAuthRouter } from "./routes/authRouter.js";
import { createEmployeeRouter } from "./routes/employeeRouter.js";
import { createTeamRouter } from "./routes/teamRouter.js";
import { createUploadRouter } from "./routes/uploadRouter.js";
import { createFilesRouter } from "./routes/filesRouter.js";
import { createDocumentQaRouter } from "./routes/documentQaRouter.js";
import { createNotificationRouter } from "./routes/notificationRouter.js";
import { createAiRouter } from "./routes/aiRouter.js";
import { isPineconeConfigured } from "./config/pineconeConfig.js";
import Team from "./model/Team.js";
import Employee from "./model/Employee.js";
import Upload from "./model/Upload.js";
import File from "./model/File.js";
import Notification from "./model/Notification.js";
import {
  registrationSchema,
  taskSchema,
  taskUpdateSchema,
  getValidationMessage,
} from "./validators/schemas.js";

const app = express();
const geminiApiKey = process.env.GEMINI_API_KEY;
const geminiModel = process.env.GEMINI_MODEL;
export const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(createHttpLogger());
app.use(helmet());
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && allowedOrigins.length > 0 && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ message: "This origin is not allowed to access the API." });
  }
  return cors({ origin: origin ? allowedOrigins : false, credentials: true })(req, res, next);
});

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function createRateLimiter(
  limit,
  message,
  windowMs = 15 * 60 * 1000,
  keyGenerator,
) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (_req, res) => res.status(429).json({ message }),
  });
}

function sanitizeMongoKeys(value) {
  const pending = [value];
  let changed = false;

  while (pending.length > 0) {
    const current = pending.pop();
    if (!current || typeof current !== "object") continue;

    for (const key of Object.keys(current)) {
      if (key.startsWith("$") || key.includes(".")) {
        delete current[key];
        changed = true;
      } else {
        pending.push(current[key]);
      }
    }
  }

  return changed;
}

function sanitizeRequestBody(req, res, next) {
  if (req.body && typeof req.body === "object" && sanitizeMongoKeys(req.body)) {
    return res.status(400).json({ message: "Request contains unsupported field names." });
  }
  return next();
}

function imageFileFilter(req, file, callback) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
    const label = req.path === "/api/tasks" ? "task image" : "profile photo";
    return callback(httpError(`Upload a JPEG, PNG, or WEBP ${label}.`, 400));
  }
  return callback(null, true);
}

function isValidImageSignature(buffer, declaredType) {
  if (!Buffer.isBuffer(buffer)) return false;
  const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
  const isJpeg = buffer.length >= 3 &&
    buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp = buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
  const contentType = isPng ? "image/png" : isJpeg ? "image/jpeg" : isWebp ? "image/webp" : null;
  return contentType === declaredType;
}

const profilePhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFileFilter,
});
const taskImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 5, fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFileFilter,
});

function uploadToCloudinary(buffer, { folder, transformation }, label, req) {
  const startedAt = performance.now();
  const requestContext = { requestId: req?.id, userId: req?.userId ?? null };
  const hasCloudinaryConfig = [
    process.env.CLOUDINARY_CLOUD_NAME,
    process.env.CLOUDINARY_API_KEY,
    process.env.CLOUDINARY_API_SECRET,
  ].every(Boolean);

  if (!hasCloudinaryConfig) {
    logger.error({
      event: "cloudinary.upload_failed",
      label,
      ...requestContext,
      reason: "not_configured",
      durationMs: Math.round(performance.now() - startedAt),
    }, "Cloudinary upload failed");
    return Promise.reject(httpError(
      "Cloudinary is not configured. Add its cloud name, API key, and API secret to your .env file.",
      503,
    ));
  }

  return new Promise((resolve, reject) => {
    try {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: "image",
          transformation,
        },
        (error, result) => {
          if (error) {
            logger.error({
              event: "cloudinary.upload_failed",
              label,
              ...requestContext,
              durationMs: Math.round(performance.now() - startedAt),
              ...safeErrorFields(error),
            }, "Cloudinary upload failed");
            return reject(httpError(`Cloudinary could not save the ${label}. Please try again.`, 502));
          }
          if (!result?.secure_url || !result.public_id) {
            logger.error({
              event: "cloudinary.upload_failed",
              label,
              ...requestContext,
              reason: "incomplete_result",
              durationMs: Math.round(performance.now() - startedAt),
            }, "Cloudinary upload failed");
            return reject(httpError(`Cloudinary returned an incomplete ${label} result.`, 502));
          }
          return resolve({ url: result.secure_url, publicId: result.public_id });
        },
      );
      stream.end(buffer);
    } catch (error) {
      logger.error({
        event: "cloudinary.upload_failed",
        label,
        ...requestContext,
        durationMs: Math.round(performance.now() - startedAt),
        ...safeErrorFields(error),
      }, "Cloudinary upload failed");
      reject(httpError(`Cloudinary could not save the ${label}. Please try again.`, 502));
    }
  });
}

function uploadProfilePhoto(buffer, req) {
  return uploadToCloudinary(
    buffer,
    {
      folder: "pulseworks/profile-photos",
      transformation: [
        { width: 800, height: 800, crop: "fill", gravity: "face", quality: "auto", fetch_format: "auto" },
      ],
    },
    "profile photo",
    req,
  );
}

function uploadTaskImage(buffer, req) {
  return uploadToCloudinary(
    buffer,
    {
      folder: "pulseworks/task-images",
      transformation: [
        { width: 1600, height: 1600, crop: "limit", quality: "auto", fetch_format: "auto" },
      ],
    },
    "task image",
    req,
  );
}

async function removeCloudinaryUploads(uploads, failureMessage, req) {
  await Promise.all(uploads.map(async ({ publicId }) => {
    const startedAt = performance.now();
    const requestContext = { requestId: req?.id, userId: req?.userId ?? null };
    try {
      const result = await cloudinary.uploader.destroy(publicId);
      if (result.result !== "ok" && result.result !== "not found") {
        logger.error({
          event: "cloudinary.delete_failed",
          operation: failureMessage,
          ...requestContext,
          result: result.result,
          durationMs: Math.round(performance.now() - startedAt),
        }, "Cloudinary delete failed");
      }
    } catch (error) {
      logger.error({
        event: "cloudinary.delete_failed",
        operation: failureMessage,
        ...requestContext,
        durationMs: Math.round(performance.now() - startedAt),
        ...safeErrorFields(error),
      }, "Cloudinary delete failed");
    }
  }));
}

const apiRateLimiter = createRateLimiter(
  600,
  "Too many API requests. Please wait 15 minutes before trying again.",
);
export function createAuthRateLimiter(environment = process.env.NODE_ENV) {
  if (environment === "development") return (_req, _res, next) => next();
  return createRateLimiter(
    10,
    "Too many sign-in or registration attempts. Please wait 15 minutes before trying again.",
  );
}
const authRateLimiter = createAuthRateLimiter();
const aiDraftRateLimiter = createRateLimiter(
  10,
  "You’ve reached the limit of 10 AI drafts per minute. Please try again shortly.",
  60 * 1000,
  (req) => req.userId,
);

app.use("/api", apiRateLimiter);
app.use(express.json({ limit: "1mb" }));
app.use(sanitizeRequestBody);
app.use((req, res, next) => {
  if (!req.path.startsWith("/api/") || req.method !== "POST") return next();
  if (req.path === "/api/auth/logout") return next();
  const contentType = req.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (
    ["/api/auth/register", "/api/tasks", "/api/uploads", "/api/files/upload", "/api/ai/project-plan"].includes(req.path) &&
    contentType === "multipart/form-data"
  ) return next();
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ message: "A JSON object is required." });
  }
  return next();
});

const authenticate = createAuthenticate({ User, RevokedToken, jwtSecret });
const authenticateLogout = createAuthenticate({
  User,
  RevokedToken,
  jwtSecret,
  allowRevoked: true,
});

function serializeTask(task, includeOwner = false, requesterId) {
  const response = {
    id: String(task._id),
    title: task.title,
    description: task.description,
    subtasks: task.subtasks ?? [],
    dueDate: task.dueDate?.toISOString() ?? null,
    priority: ({ low: "Low", normal: "Medium", high: "High" })[task.priority] ?? task.priority,
    status: task.status ?? (task.done ? "Completed" : "Pending"),
    done: (task.status ?? (task.done ? "Completed" : "Pending")) === "Completed",
    category: task.category,
    images: (task.images ?? []).map((image) => ({ url: image.url })),
    createdAt: task.createdAt.toISOString(),
  };

  if (task.assignedTo?.fullName) {
    response.assignee = {
      id: String(task.assignedTo._id),
      fullName: task.assignedTo.fullName,
    };
  }
  if (includeOwner && task.user?.fullName && task.user?.email) {
    response.owner = { fullName: task.user.fullName, email: task.user.email };
  }
  if (requesterId) response.createdByMe = String(task.user?._id ?? task.user) === requesterId;
  if (task.team) response.team = String(task.team._id ?? task.team);

  return response;
}

async function findTaskSummaries(filter, includeOwner = false, requesterId) {
  let query = Task.find(filter)
    .sort({ createdAt: -1 })
    .select("title description subtasks dueDate priority category status done images createdAt user assignedTo team")
    .populate("assignedTo", "fullName");
  if (includeOwner) query = query.populate("user", "fullName email");

  const tasks = await query.lean();
  return tasks.map((task) => serializeTask(task, includeOwner, requesterId));
}

app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  return res.status(connected ? 200 : 503).json({
    database: connected ? "connected" : "disconnected",
  });
});

app.get("/api/health/dependencies", (req, res) => {
  const dependencies = {
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    cloudinary: [
      process.env.CLOUDINARY_CLOUD_NAME,
      process.env.CLOUDINARY_API_KEY,
      process.env.CLOUDINARY_API_SECRET,
    ].every(Boolean) ? "configured" : "not configured",
    gemini: geminiApiKey && geminiModel ? "configured" : "not configured",
    pinecone: isPineconeConfigured() ? "configured" : "not configured",
  };
  const ready = dependencies.database === "connected";
  return res.status(ready ? 200 : 503).json({ dependencies });
});

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

app.post("/api/auth/register", authRateLimiter, profilePhotoUpload.single("profilePhoto"), sanitizeRequestBody, async (req, res, next) => {
  let user;
  let team;
  let uploadedPhoto;
  try {
    const parsed = registrationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: getValidationMessage(parsed.error) });
    }
    if (req.file && !isValidImageSignature(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({ message: "The profile photo does not match its file type." });
    }
    const { fullName, email, password } = parsed.data;
    const configuredCost = Number.parseInt(process.env.BCRYPT_COST ?? "12", 10);
    const bcryptCost = Number.isInteger(configuredCost) && configuredCost >= 10 && configuredCost <= 14
      ? configuredCost
      : 12;

    const passwordHash = await bcrypt.hash(password, bcryptCost);
    user = await User.create({ fullName, email, passwordHash });
    team = await Team.create({
      name: `${fullName.slice(0, 90)}'s team`,
      owner: user._id,
      members: [user._id],
    });
    if (req.file) {
      uploadedPhoto = await uploadProfilePhoto(req.file.buffer, req);
      user.profilePhotoUrl = uploadedPhoto.url;
      user.profilePhotoPublicId = uploadedPhoto.publicId;
      await user.save();
    }
    try {
      await notifyAdminsOfSignup({
        User,
        Notification,
        io: app.get("notificationSocket"),
        fullName,
        email,
      });
    } catch (notificationError) {
      logger.error({
        event: "signup.notifications_failed",
        userId: String(user._id),
        ...safeErrorFields(notificationError),
      }, "Account created but admin signup notifications could not be created");
    }
    const session = await issueAuthSession({
      userId: user.id,
      jwtSecret,
      RefreshToken,
      res,
    });
    return res.status(201).json({
      ...session,
      user: {
        id: String(user._id),
        fullName: user.fullName,
        email: user.email,
        profilePhotoUrl: user.profilePhotoUrl,
        role: getUserRole(user),
      },
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }
    if (team) await Team.deleteOne({ _id: team._id });
    if (user) await User.deleteOne({ _id: user._id });
    if (uploadedPhoto) {
      await removeCloudinaryUploads(
        [{ publicId: uploadedPhoto.publicId }],
        "incomplete_profile_photo",
        req,
      );
    }
    return next(error);
  }
});

app.use(
  "/api/auth",
  createAuthRouter({
    User,
    RevokedToken,
    RefreshToken,
    jwtSecret,
    authenticate,
    authenticateLogout,
    rateLimiter: authRateLimiter,
  }),
);

app.put("/api/auth/profile-photo", authenticate, profilePhotoUpload.single("profilePhoto"), async (req, res, next) => {
  let uploadedPhoto;
  try {
    if (!req.file || !isValidImageSignature(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({ message: "Choose a valid JPEG, PNG, or WEBP profile photo." });
    }
    const user = await User.findById(req.userId).select("+profilePhotoPublicId");
    if (!user) return res.status(401).json({ message: "Your account could not be found. Please log in again." });
    uploadedPhoto = await uploadProfilePhoto(req.file.buffer, req);
    const previousPublicId = user.profilePhotoPublicId;
    user.profilePhotoUrl = uploadedPhoto.url;
    user.profilePhotoPublicId = uploadedPhoto.publicId;
    await user.save();
    if (previousPublicId) {
      await removeCloudinaryUploads(
        [{ publicId: previousPublicId }],
        "replaced_profile_photo",
        req,
      );
    }
    return res.json({
      user: {
        id: String(user._id),
        fullName: user.fullName,
        email: user.email,
        profilePhotoUrl: user.profilePhotoUrl,
        role: getUserRole(user),
      },
    });
  } catch (error) {
    if (uploadedPhoto?.publicId) {
      await removeCloudinaryUploads(
        [{ publicId: uploadedPhoto.publicId }],
        "incomplete_profile_photo",
        req,
      );
    }
    return next(error);
  }
});

app.use("/api/teams", createTeamRouter({ User, Team, authenticate }));
app.use("/api/uploads", createUploadRouter({ Upload, authenticate }));
app.use("/api/files", createFilesRouter({ File, Team, authenticate, rateLimiter: aiDraftRateLimiter }));
app.use("/api/document-qa", createDocumentQaRouter({ File, Team, authenticate, rateLimiter: aiDraftRateLimiter }));
app.use("/api/notifications", createNotificationRouter({ Notification, User, authenticate }));
app.use("/api/ai", createAiRouter({
  authenticate,
  rateLimiter: aiDraftRateLimiter,
  apiKey: geminiApiKey,
  model: geminiModel,
}));

app.get("/api/tasks", authenticate, async (req, res, next) => {
  try {
    const scope = req.query.scope ?? "mine";
    if (!["mine", "created", "assigned", "team"].includes(scope)) {
      return res.status(400).json({ message: "Choose a valid task scope." });
    }
    if (scope === "team" && req.userRole !== "admin") {
      return res.status(403).json({ message: "Only administrators can view team tasks." });
    }
    const teamIds = await Team.find({ members: req.userId }).distinct("_id");
    let filter;
    if (req.userRole === "admin" && scope === "team") {
      filter = { team: { $in: teamIds } };
    } else if (scope === "created") {
      filter = { user: req.userId, team: { $in: teamIds } };
    } else if (scope === "assigned") {
      filter = { assignedTo: req.userId, team: { $in: teamIds } };
    } else {
      filter = {
        team: { $in: teamIds },
        $or: [{ user: req.userId }, { assignedTo: req.userId }],
      };
    }
    const tasks = await findTaskSummaries(filter, req.userRole === "admin", req.userId);
    return res.json({ tasks });
  } catch (error) {
    return next(error);
  }
});

app.use("/api", createEmployeeRouter({ User, Employee, Task, Team, authenticate }));

app.get("/api/admin/tasks", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const teamIds = await Team.find({ members: req.userId }).distinct("_id");
    const tasks = await findTaskSummaries({ team: { $in: teamIds } }, true, req.userId);
    return res.json({ tasks });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/admin/users", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const employees = await User.find({})
      .sort({ fullName: 1 })
      .select("fullName email profilePhotoUrl role isActive")
      .lean();
    return res.json({
      users: employees.map((employee) => ({
        id: String(employee._id),
        fullName: employee.fullName,
        email: employee.email,
        profilePhotoUrl: employee.profilePhotoUrl,
        role: getUserRole(employee),
        isActive: employee.isActive !== false,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

app.patch("/api/admin/users/:id/role", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid user ID." });
    }
    if (req.params.id === req.userId) {
      return res.status(403).json({ message: "You cannot change your own role." });
    }
    const role = req.body?.role;
    if (!["user", "admin"].includes(role) || Object.keys(req.body ?? {}).length !== 1) {
      return res.status(400).json({ message: "Role must be user or admin." });
    }
    const previousUser = await User.findById(req.params.id)
      .select("fullName email role isActive");
    if (!previousUser) return res.status(404).json({ message: "User not found." });
    const roleChanged = getUserRole(previousUser) !== role;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { role } },
      { returnDocument: "after", runValidators: true },
    ).select("fullName email role isActive");
    if (!user) return res.status(404).json({ message: "User not found." });
    if (roleChanged) {
      logger.info({
        event: "user.role_changed",
        requestId: req.id,
        actorUserId: req.userId,
        targetUserId: String(user._id),
        previousRole: getUserRole(previousUser),
        role,
      }, "User role changed");
      req.app.get("notificationSocket")?.in(`user:${String(user._id)}`).disconnectSockets(true);
    }
    return res.json({
      user: {
        id: String(user._id),
        fullName: user.fullName,
        email: user.email,
        role: getUserRole(user),
        isActive: user.isActive !== false,
      },
    });
  } catch (error) {
    return next(error);
  }
});

app.patch("/api/admin/users/:id/status", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid user ID." });
    }
    if (req.params.id === req.userId && req.body?.isActive === false) {
      return res.status(403).json({ message: "You cannot disable your own account." });
    }
    const isActive = req.body?.isActive;
    if (typeof isActive !== "boolean" || Object.keys(req.body ?? {}).length !== 1) {
      return res.status(400).json({ message: "Account status must be enabled or disabled." });
    }
    const previousUser = await User.findById(req.params.id)
      .select("fullName email role isActive");
    if (!previousUser) return res.status(404).json({ message: "User not found." });
    const previousIsActive = previousUser.isActive !== false;
    const statusChanged = previousIsActive !== isActive;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive } },
      { returnDocument: "after", runValidators: true },
    ).select("fullName email role isActive");
    if (!user) return res.status(404).json({ message: "User not found." });
    if (statusChanged) {
      logger.info({
        event: "user.status_changed",
        requestId: req.id,
        actorUserId: req.userId,
        targetUserId: String(user._id),
        previousIsActive,
        isActive,
      }, "User status changed");
    }
    if (!isActive) {
      await revokeUserRefreshTokens(RefreshToken, user._id);
      req.app.get("notificationSocket")?.in(`user:${String(user._id)}`).disconnectSockets(true);
    }
    return res.json({
      user: {
        id: String(user._id),
        fullName: user.fullName,
        email: user.email,
        role: getUserRole(user),
        isActive: user.isActive !== false,
      },
    });
  } catch (error) {
    return next(error);
  }
});

app.patch("/api/admin/users/:id", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid employee ID." });
    }

    const body = req.body ?? {};
    const allowedFields = ["fullName", "email"];
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some((field) => !allowedFields.includes(field))
    ) {
      return res.status(400).json({ message: "Provide a valid employee name or email to update." });
    }

    const updates = {};
    if (Object.prototype.hasOwnProperty.call(body, "fullName")) {
      if (typeof body.fullName !== "string" || !body.fullName.trim() || body.fullName.trim().length > 100) {
        return res.status(400).json({ message: "Enter an employee name of 1 to 100 characters." });
      }
      updates.fullName = body.fullName.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "email")) {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!isValidEmail(email) || email.length > 254) {
        return res.status(400).json({ message: "Enter a valid employee email address." });
      }
      updates.email = email;
    }

    const existingUser = await User.findOne({
      _id: req.params.id,
      role: { $ne: "admin" },
    }).select("email");
    if (!existingUser) return res.status(404).json({ message: "Employee not found." });
    const linkedEmployee = updates.email && updates.email !== existingUser.email
      ? await Employee.findOne({ user: existingUser._id }).select("_id")
      : null;
    if (linkedEmployee && await Employee.exists({
      _id: { $ne: linkedEmployee._id },
      email: updates.email,
    })) {
      return res.status(409).json({ message: "An employee with that email already exists." });
    }

    const employee = await User.findOneAndUpdate(
      { _id: req.params.id, role: { $ne: "admin" } },
      { $set: updates },
      { returnDocument: "after", runValidators: true },
    ).select("fullName email profilePhotoUrl");

    if (!employee) return res.status(404).json({ message: "Employee not found." });
    if (linkedEmployee) {
      try {
        await Employee.updateOne({ _id: linkedEmployee._id }, { $set: { email: updates.email } });
      } catch (error) {
        try {
          await User.updateOne(
            { _id: employee._id, email: updates.email },
            { $set: { email: existingUser.email } },
          );
        } catch (rollbackError) {
          logger.error({
            event: "user.email_sync_rollback_failed",
            actorUserId: req.userId,
            targetUserId: String(employee._id),
            ...safeErrorFields(rollbackError),
          }, "Could not roll back the user email update after employee sync failed");
          throw httpError("The user and linked employee email could not be kept in sync.", 503);
        }
        throw error;
      }
    }
    return res.json({
      user: {
        id: String(employee._id),
        fullName: employee.fullName,
        email: employee.email,
        profilePhotoUrl: employee.profilePhotoUrl,
      },
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }
    return next(error);
  }
});

app.post("/api/tasks", authenticate, taskImageUpload.array("images", 5), sanitizeRequestBody, async (req, res, next) => {
  const uploadedImages = [];
  try {
    const requestBody = { ...(req.body ?? {}) };
    if (typeof requestBody.subtasks === "string") {
      try {
        requestBody.subtasks = JSON.parse(requestBody.subtasks);
      } catch {
        return res.status(400).json({ message: "Task subtasks must be a valid list." });
      }
    }
    const parsed = taskSchema.safeParse(requestBody);
    if (!parsed.success) {
      return res.status(400).json({ message: getValidationMessage(parsed.error) });
    }
    const { title, description, dueDate, category = "work", priority } = parsed.data;
    const assignedToId = parsed.data.assignedTo?.trim() ?? "";
    if (assignedToId && req.userRole !== "admin") {
      return res.status(403).json({ message: "Only administrators can assign or reassign employees." });
    }
    const team = parsed.data.team
      ? await Team.findOne({ _id: parsed.data.team, members: req.userId })
      : await Team.findOne({ members: req.userId }).sort({ createdAt: 1 });
    if (!team) {
      return parsed.data.team
        ? res.status(404).json({ message: "Team not found." })
        : res.status(409).json({ message: "Your account has no team yet. Ask an administrator to add you to a team." });
    }

    let assignee = null;
    if (assignedToId) {
      if (!mongoose.isValidObjectId(assignedToId)) {
        return res.status(400).json({ message: "Choose a valid employee for this task." });
      }
      const [candidate, membership, employee] = await Promise.all([
        User.findOne({ _id: assignedToId, isActive: { $ne: false } }).select("role"),
        Team.exists({ _id: team._id, members: assignedToId }),
        Employee.exists({ user: assignedToId, status: "active" }),
      ]);
      if (!candidate || getUserRole(candidate) !== "user" || !membership || !employee) {
        return res.status(400).json({ message: "Choose an active employee who belongs to the selected team." });
      }
      assignee = candidate;
    }

    let parsedDueDate = null;
    if (dueDate !== undefined && dueDate !== "") {
      parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);
      if (Number.isNaN(parsedDueDate.getTime()) || parsedDueDate.toISOString().slice(0, 10) !== dueDate) {
        return res.status(400).json({ message: "Enter a valid due date." });
      }
    }

    if ((req.files ?? []).some((file) => !isValidImageSignature(file.buffer, file.mimetype))) {
      return res.status(400).json({ message: "An uploaded image does not match its file type." });
    }
    for (const file of req.files ?? []) {
      uploadedImages.push(await uploadTaskImage(file.buffer, req));
    }

    const task = await Task.create({
      user: req.userId,
      assignedTo: assignee?._id ?? null,
      team: team._id,
      title,
      description,
      subtasks: parsed.data.subtasks ?? [],
      dueDate: parsedDueDate,
      priority,
      category,
      status: "Pending",
      images: uploadedImages,
    });
    let warning;
    try {
      await emitTaskEvent(req.app.get("notificationSocket"), "task:created", task, { Team, User });
    } catch (error) {
      logger.error({
        event: "task.realtime_event_failed",
        taskId: String(task._id),
        operation: "created",
        ...safeErrorFields(error),
      }, "Task saved but its realtime event could not be delivered");
      warning = "The task was saved, but its live update could not be delivered.";
    }
    if (assignee && String(assignee._id) !== req.userId) {
      try {
        const notification = await Notification.create({
          user: assignee._id,
          task: task._id,
          message: `You were assigned "${task.title}".`,
        });
        emitNotification(req.app.get("notificationSocket"), notification);
      } catch (error) {
        logger.error({
          event: "task.assignment_notification_failed",
          taskId: String(task._id),
          ...safeErrorFields(error),
        }, "Task saved but assignment notification could not be created");
        warning = warning ?? "The task was saved, but its assignment notification could not be created.";
      }
    }
    return res.status(201).json({ task: { id: task.id }, ...(warning ? { warning } : {}) });
  } catch (error) {
    if (uploadedImages.length > 0) {
      await removeCloudinaryUploads(
        uploadedImages,
        "failed_task_creation",
        req,
      );
    }
    return next(error);
  }
});

app.get("/api/tasks/:id", authenticate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid task ID." });
    }
    const teamIds = await Team.find({ members: req.userId }).distinct("_id");
    const accessFilter = req.userRole === "admin"
      ? { team: { $in: teamIds } }
      : { team: { $in: teamIds }, $or: [{ user: req.userId }, { assignedTo: req.userId }] };
    const task = await Task.findOne({ _id: req.params.id, ...accessFilter })
      .select("title description subtasks dueDate priority category status done images createdAt user assignedTo team")
      .populate("assignedTo", "fullName")
      .populate("user", "fullName email")
      .lean();
    if (!task) return res.status(404).json({ message: "Task not found." });
    return res.json({ task: serializeTask(task, req.userRole === "admin", req.userId) });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/tasks/:id/image", authenticate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid task ID." });
    }
    const teamIds = await Team.find({ members: req.userId }).distinct("_id");
    const accessFilter = req.userRole === "admin"
      ? { team: { $in: teamIds } }
      : { team: { $in: teamIds }, $or: [{ user: req.userId }, { assignedTo: req.userId }] };
    const task = await Task.findOne({ _id: req.params.id, ...accessFilter }).select("images").lean();
    if (!task) return res.status(404).json({ message: "Task not found." });
    const imageIndex = Number.parseInt(req.query.index ?? "0", 10);
    const image = task.images?.[imageIndex];
    if (!Number.isInteger(imageIndex) || imageIndex < 0 || !image?.url) {
      return res.status(404).json({ message: "Task image not found." });
    }
    return res.redirect(302, image.url);
  } catch (error) {
    return next(error);
  }
});

app.patch("/api/tasks/:id", authenticate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid task ID." });
    }

    const body = req.body ?? {};
    const parsed = taskUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({ message: getValidationMessage(parsed.error) });
    }
    const updates = {};
    const values = parsed.data;
    if (values.assignedTo !== undefined && req.userRole !== "admin") {
      return res.status(403).json({ message: "Only administrators can assign or reassign employees." });
    }
    if (values.title !== undefined) updates.title = values.title;
    if (values.description !== undefined) updates.description = values.description;
    if (values.subtasks !== undefined) updates.subtasks = values.subtasks;
    if (values.priority !== undefined) updates.priority = values.priority;
    if (values.category !== undefined) updates.category = values.category;
    if (values.status !== undefined) updates.status = values.status === "done" ? "Completed" : values.status;
    if (values.done !== undefined) updates.status = values.done ? "Completed" : "Pending";
    if (values.dueDate !== undefined) {
      if (values.dueDate === null || values.dueDate === "") {
        updates.dueDate = null;
      } else {
        const parsedDueDate = new Date(`${values.dueDate}T00:00:00.000Z`);
        if (
          Number.isNaN(parsedDueDate.getTime()) ||
          parsedDueDate.toISOString().slice(0, 10) !== values.dueDate
        ) {
          return res.status(400).json({ message: "Enter a valid due date." });
        }
        updates.dueDate = parsedDueDate;
      }
    }

    const teamIds = await Team.find({ members: req.userId }).distinct("_id");
    const taskFilter = { _id: req.params.id, team: { $in: teamIds } };
    const currentTask = await Task.findOne(taskFilter)
      .select("title user assignedTo team status")
      .lean();
    if (!currentTask) return res.status(404).json({ message: "Task not found." });
    const isCreator = String(currentTask.user) === req.userId;
    const isAssignee = String(currentTask.assignedTo) === req.userId;
    if (req.userRole !== "admin" && !isCreator && !isAssignee) {
      return res.status(404).json({ message: "Task not found." });
    }
    if (req.userRole !== "admin" && isAssignee && !isCreator &&
        Object.keys(values).some((field) => field !== "status")) {
      return res.status(403).json({ message: "Assignees may only update task status." });
    }
    if (values.assignedTo !== undefined) {
      if (values.assignedTo === null || values.assignedTo === "") {
        updates.assignedTo = null;
      } else {
        if (!mongoose.isValidObjectId(values.assignedTo)) {
          return res.status(400).json({ message: "Choose a valid employee for this task." });
        }
        const [assignee, membership, employee] = await Promise.all([
          User.findOne({ _id: values.assignedTo, isActive: { $ne: false } }).select("role"),
          Team.exists({ _id: currentTask.team, members: values.assignedTo }),
          Employee.exists({ user: values.assignedTo, status: "active" }),
        ]);
        if (!assignee || getUserRole(assignee) !== "user" || !membership || !employee) {
          return res.status(400).json({ message: "Choose an active employee who belongs to the task team." });
        }
        updates.assignedTo = assignee._id;
      }
    }

    let taskQuery = Task.findOneAndUpdate(
      taskFilter,
      { $set: updates },
      { returnDocument: "after", runValidators: true },
    )
      .select("title description subtasks dueDate priority category status done images createdAt user assignedTo team")
      .populate("assignedTo", "fullName");
    if (req.userRole === "admin") {
      taskQuery = taskQuery.populate("user", "fullName email");
    }
    const task = await taskQuery;

    if (!task) return res.status(404).json({ message: "Task not found." });

    let warning;
    try {
      await emitTaskEvent(req.app.get("notificationSocket"), "task:updated", task, { Team, User });
    } catch (error) {
      logger.error({
        event: "task.realtime_event_failed",
        taskId: String(task._id),
        operation: "updated",
        ...safeErrorFields(error),
      }, "Task updated but its realtime event could not be delivered");
      warning = "The task was updated, but its live update could not be delivered.";
    }
    const notifications = getTaskUpdateNotifications({
      actorId: req.userId,
      currentTask,
      task,
      updates,
    });
    for (const [recipientId, message] of notifications) {
      try {
        const notification = await Notification.create({
          user: recipientId,
          task: task._id,
          message,
        });
        emitNotification(req.app.get("notificationSocket"), notification);
      } catch (error) {
        logger.error({
          event: "task.notification_failed",
          taskId: String(task._id),
          recipientUserId: recipientId,
          ...safeErrorFields(error),
        }, "Task updated but a notification could not be created");
        warning = warning ?? "The task was updated, but one or more notifications could not be created.";
      }
    }
    return res.json({
      task: serializeTask(task, req.userRole === "admin", req.userId),
      ...(warning ? { warning } : {}),
    });
  } catch (error) {
    return next(error);
  }
});

app.delete("/api/tasks/:id", authenticate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid task ID." });
    }
    const teamIds = await Team.find({ members: req.userId }).distinct("_id");
    const task = await Task.findOne({
      _id: req.params.id,
      team: { $in: teamIds },
      ...(req.userRole === "admin" ? {} : { user: req.userId }),
    });
    if (!task) return res.status(404).json({ message: "Task not found." });
    await Task.deleteOne({ _id: task._id });
    logger.info({
      event: "task.deleted",
      requestId: req.id,
      actorUserId: req.userId,
      taskId: String(task._id),
      teamId: String(task.team),
    }, "Task deleted");
    let warning;
    try {
      await emitTaskEvent(req.app.get("notificationSocket"), "task:deleted", task, { Team, User });
    } catch (error) {
      logger.error({
        event: "task.realtime_event_failed",
        taskId: String(task._id),
        operation: "deleted",
        ...safeErrorFields(error),
      }, "Task deleted but its realtime event could not be delivered");
      warning = "The task was deleted, but its live update could not be delivered.";
    }
    const notifications = await Notification.find({ task: task._id }).select("_id user").lean();
    await Notification.deleteMany({ task: task._id });
    for (const notification of notifications) {
      emitNotificationDeleted(req.app.get("notificationSocket"), notification);
    }
    await removeCloudinaryUploads(task.images ?? [], "deleted_task_image", req);
    return res.json({
      message: "Task deleted successfully.",
      ...(warning ? { warning } : {}),
    });
  } catch (error) {
    return next(error);
  }
});

app.use("/api", (_req, res) => res.status(404).json({ message: "API endpoint not found." }));

app.use((error, req, res, next) => {
  const statusCode = error.status || 500;
  const log = statusCode >= 500 ? logger.error.bind(logger) : logger.warn.bind(logger);
  log({
    event: "http.request_failed",
    requestId: req.id,
    method: req.method,
    route: safeRoute(req),
    userId: req.userId ?? null,
    statusCode,
    ...safeErrorFields(error),
  }, "HTTP request failed");
  if (res.headersSent) return next(error);
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ message: "Invalid JSON request body." });
  }
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      const message = req.path === "/api/tasks"
        ? "Each task image must be 5 MB or smaller."
        : req.path === "/api/files/upload"
          ? "Uploaded PDF documents must be 10 MB or smaller."
          : "Uploaded files must be 5 MB or smaller.";
      return res.status(413).json({ message });
    }
    if (req.path === "/api/files/upload") {
      return res.status(400).json({ message: "Upload one PDF document up to 10 MB." });
    }
    if (req.path === "/api/ai/project-plan") {
      return res.status(400).json({ message: "Upload one text-based PDF syllabus up to 5 MB." });
    }
    if (req.path === "/api/uploads") {
      return res.status(400).json({ message: "Upload one PDF, JPEG, PNG, or WEBP file up to 5 MB." });
    }
    if (req.path === "/api/tasks") {
      return res.status(400).json({ message: "Upload up to 5 JPEG, PNG, or WEBP task images." });
    }
    return res.status(400).json({ message: "Only one profile photo can be uploaded." });
  }
  return res.status(error.status || 500).json({
    message: error.status ? error.message : "The server could not complete the request.",
  });
});

export default app;
