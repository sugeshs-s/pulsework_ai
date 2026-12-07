import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { v2 as cloudinary } from "cloudinary";

const app = express();
const port = Number(process.env.API_PORT || 3001);
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pulseworks";
const jwtSecret = process.env.JWT_SECRET;
const geminiApiKey = process.env["GEMINI-API-KEY"];
const geminiModel = process.env["GEMINI-MODEL"];

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be set to a secret of at least 32 characters.");
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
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

function uploadToCloudinary(buffer, { folder, transformation }, label) {
  const hasCloudinaryConfig = [
    process.env.CLOUDINARY_CLOUD_NAME,
    process.env.CLOUDINARY_API_KEY,
    process.env.CLOUDINARY_API_SECRET,
  ].every(Boolean);

  if (!hasCloudinaryConfig) {
    return Promise.reject(httpError(
      "Cloudinary is not configured. Add its cloud name, API key, and API secret to your .env file.",
      503,
    ));
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        transformation,
      },
      (error, result) => {
        if (error) {
          console.error(`Cloudinary ${label} upload failed:`, error);
          return reject(httpError(`Cloudinary could not save the ${label}. Please try again.`, 502));
        }
        if (!result?.secure_url || !result.public_id) {
          return reject(httpError(`Cloudinary returned an incomplete ${label} result.`, 502));
        }
        return resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    stream.end(buffer);
  });
}

function uploadProfilePhoto(buffer) {
  return uploadToCloudinary(
    buffer,
    {
      folder: "pulseworks/profile-photos",
      transformation: [
        { width: 800, height: 800, crop: "fill", gravity: "face", quality: "auto", fetch_format: "auto" },
      ],
    },
    "profile photo",
  );
}

function uploadTaskImage(buffer) {
  return uploadToCloudinary(
    buffer,
    {
      folder: "pulseworks/task-images",
      transformation: [
        { width: 1600, height: 1600, crop: "limit", quality: "auto", fetch_format: "auto" },
      ],
    },
    "task image",
  );
}

async function removeCloudinaryUploads(uploads, failureMessage) {
  await Promise.all(uploads.map(async ({ publicId }) => {
    try {
      const result = await cloudinary.uploader.destroy(publicId);
      if (result.result !== "ok" && result.result !== "not found") {
        console.error(failureMessage, result);
      }
    } catch (error) {
      console.error(failureMessage, error);
    }
  }));
}

const apiRateLimiter = createRateLimiter(
  120,
  "Too many API requests. Please wait 15 minutes before trying again.",
);
const authRateLimiter = createRateLimiter(
  10,
  "Too many sign-in or registration attempts. Please wait 15 minutes before trying again.",
);
const aiDraftRateLimiter = createRateLimiter(
  10,
  "You’ve reached the limit of 10 AI drafts per minute. Please try again shortly.",
  60 * 1000,
  (req) => req.userId,
);

app.use("/api", apiRateLimiter);
app.use("/api/auth", authRateLimiter);
app.use(express.json({ limit: "16kb" }));
app.use(sanitizeRequestBody);
app.use((req, res, next) => {
  if (!req.path.startsWith("/api/") || req.method !== "POST") return next();
  const contentType = req.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (
    (req.path === "/api/auth/register" || req.path === "/api/tasks") &&
    contentType === "multipart/form-data"
  ) return next();
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ message: "A JSON object is required." });
  }
  return next();
});

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    profilePhotoUrl: { type: String, default: null },
    profilePhotoPublicId: { type: String, default: null, select: false },
  },
  { timestamps: true },
);

const taskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    dueDate: { type: Date, default: null },
    priority: { type: String, enum: ["low", "normal", "high"], default: "normal" },
    category: { type: String, enum: ["wellbeing", "work", "personal", "other"], default: "wellbeing" },
    images: {
      type: [
        new mongoose.Schema(
          {
            url: { type: String, required: true },
            publicId: { type: String, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true },
);

const User = mongoose.model("User", userSchema);
const Task = mongoose.model("Task", taskSchema);

function getUserRole(user) {
  return user.role === "admin" ? "admin" : "user";
}

function serializeTask(task, includeOwner = false) {
  const response = {
    id: String(task._id),
    title: task.title,
    description: task.description,
    dueDate: task.dueDate?.toISOString() ?? null,
    priority: task.priority,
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

  return response;
}

async function findTaskSummaries(filter, includeOwner = false) {
  let query = Task.find(filter)
    .sort({ createdAt: -1 })
    .select("title description dueDate priority category images createdAt user assignedTo")
    .populate("assignedTo", "fullName");
  if (includeOwner) query = query.populate("user", "fullName email");

  const tasks = await query.lean();
  return tasks.map((task) => serializeTask(task, includeOwner));
}

app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  return res.status(connected ? 200 : 503).json({
    database: connected ? "connected" : "disconnected",
  });
});

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function createToken(userId) {
  return jwt.sign({ sub: userId }, jwtSecret, { expiresIn: "7d" });
}

async function authenticate(req, res, next) {
  const authorization = req.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!token) return res.status(401).json({ message: "Please log in to continue." });

  let payload;
  try {
    payload = jwt.verify(token, jwtSecret);
  } catch {
    return res.status(401).json({ message: "Your session has expired. Please log in again." });
  }

  if (typeof payload === "string" || typeof payload.sub !== "string") {
    return res.status(401).json({ message: "Your session is invalid. Please log in again." });
  }

  try {
    const user = await User.findById(payload.sub).select("role").lean();
    if (!user) return res.status(401).json({ message: "Your account could not be found. Please log in again." });

    req.userId = payload.sub;
    req.userRole = getUserRole(user);
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.userRole !== role) {
      return res.status(403).json({ message: "You do not have permission to access this resource." });
    }
    return next();
  };
}

app.post("/api/auth/register", profilePhotoUpload.single("profilePhoto"), sanitizeRequestBody, async (req, res, next) => {
  let user;
  let uploadedPhoto;
  try {
    const fullName = typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";

    if (!fullName || fullName.length > 100) {
      return res.status(400).json({ message: "Enter a name of 1 to 100 characters." });
    }
    if (!isValidEmail(email) || email.length > 254) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ message: "Password must be between 8 and 72 characters." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    user = await User.create({ fullName, email, passwordHash });
    if (req.file) {
      uploadedPhoto = await uploadProfilePhoto(req.file.buffer);
      user.profilePhotoUrl = uploadedPhoto.url;
      user.profilePhotoPublicId = uploadedPhoto.publicId;
      await user.save();
    }
    return res.status(201).json({
      token: createToken(user.id),
      user: {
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
    if (user) await User.deleteOne({ _id: user._id });
    if (uploadedPhoto) {
      try {
        await cloudinary.uploader.destroy(uploadedPhoto.publicId);
      } catch (cleanupError) {
        console.error("Could not remove an incomplete profile photo upload:", cleanupError);
      }
    }
    return next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const user = await User.findOne({ email }).select("+passwordHash");

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: "The email or password is incorrect." });
    }

    return res.json({
      token: createToken(user.id),
      user: {
        fullName: user.fullName,
        email: user.email,
        profilePhotoUrl: user.profilePhotoUrl,
        role: getUserRole(user),
      },
    });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/ai/task-draft", authenticate, aiDraftRateLimiter, async (req, res, next) => {
  const prompt = typeof req.body.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt || prompt.length > 1000) {
    return res.status(400).json({ message: "Describe your task idea in 1 to 1000 characters." });
  }
  if (!geminiApiKey || !geminiModel) {
    return res.status(503).json({ message: "Gemini is not configured. Add its API key and model to the server .env file." });
  }

  try {
    const modelName = geminiModel.replace(/^models\//, "");
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiApiKey,
        },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: `Create one clear, achievable task based on this idea. Return only a JSON object with string fields "title" and "description". The title must be at most 160 characters and the description at most 2000 characters.\n\nIdea: ${prompt}`,
            }],
          }],
          generationConfig: { responseMimeType: "application/json" },
        }),
    });

    if (!response.ok) {
      console.error(`Gemini task draft request failed with HTTP ${response.status}.`);
      if (response.status === 403) {
        return res.status(502).json({
          message: "Gemini access is blocked for this Google project. Enable Gemini API billing or use an API key from a project with billing enabled.",
          },
        );
      }
      return res.status(502).json({ message: "Gemini could not draft a task. Please try again." });
    }

    const result = await response.json();
    const text = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();
    let draft;
    try {
      draft = JSON.parse(text);
    } catch {
      return res.status(502).json({ message: "Gemini returned an invalid task draft. Please try again." });
    }
    if (
      !draft ||
      typeof draft !== "object" ||
      Array.isArray(draft) ||
      typeof draft.title !== "string" ||
      !draft.title.trim() ||
      draft.title.trim().length > 160 ||
      typeof draft.description !== "string" ||
      draft.description.length > 2000
    ) {
      return res.status(502).json({ message: "Gemini returned an invalid task draft. Please try again." });
    }

    return res.json({ title: draft.title.trim(), description: draft.description.trim() });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/tasks", authenticate, async (req, res, next) => {
  try {
    const tasks = await findTaskSummaries({
      $or: [{ user: req.userId }, { assignedTo: req.userId }],
    });
    return res.json({ tasks });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/assignable-users", authenticate, async (req, res, next) => {
  try {
    const employees = await User.find({
      $or: [{ role: "user" }, { role: { $exists: false } }],
    })
      .sort({ fullName: 1 })
      .select("fullName")
      .lean();
    return res.json({
      users: employees.map((employee) => ({
        id: String(employee._id),
        fullName: employee.fullName,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/admin/tasks", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const tasks = await findTaskSummaries({}, true);
    return res.json({ tasks });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/admin/users", authenticate, requireRole("admin"), async (req, res, next) => {
  try {
    const employees = await User.find({
      $or: [{ role: "user" }, { role: { $exists: false } }],
    })
      .sort({ fullName: 1 })
      .select("fullName email profilePhotoUrl")
      .lean();
    return res.json({
      users: employees.map((employee) => ({
        id: String(employee._id),
        fullName: employee.fullName,
        email: employee.email,
        profilePhotoUrl: employee.profilePhotoUrl,
      })),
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

    const employee = await User.findOneAndUpdate(
      { _id: req.params.id, role: { $ne: "admin" } },
      { $set: updates },
      { new: true, runValidators: true },
    ).select("fullName email profilePhotoUrl");

    if (!employee) return res.status(404).json({ message: "Employee not found." });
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
    const body = req.body ?? {};
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const { dueDate, priority = "normal", category = "wellbeing" } = body;
    const assignedToId = typeof body.assignedTo === "string" ? body.assignedTo.trim() : "";

    if (!title || title.length > 160) {
      return res.status(400).json({ message: "Enter a task title of 1 to 160 characters." });
    }
    if (description.length > 2000) {
      return res.status(400).json({ message: "Task description must be 2000 characters or fewer." });
    }
    if (!["low", "normal", "high"].includes(priority)) {
      return res.status(400).json({ message: "Choose a valid task priority." });
    }
    if (!["wellbeing", "work", "personal", "other"].includes(category)) {
      return res.status(400).json({ message: "Choose a valid task category." });
    }
    if (
      body.assignedTo !== undefined &&
      body.assignedTo !== "" &&
      (typeof body.assignedTo !== "string" || !mongoose.isValidObjectId(assignedToId))
    ) {
      return res.status(400).json({ message: "Choose a valid employee for this task." });
    }

    let assignee = null;
    if (assignedToId) {
      assignee = await User.findById(assignedToId).select("role");
      if (!assignee || getUserRole(assignee) !== "user") {
        return res.status(400).json({ message: "Choose an existing employee for this task." });
      }
    }

    let parsedDueDate = null;
    if (dueDate !== undefined && dueDate !== "") {
      if (typeof dueDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
        return res.status(400).json({ message: "Enter a valid due date." });
      }
      parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);
      if (Number.isNaN(parsedDueDate.getTime()) || parsedDueDate.toISOString().slice(0, 10) !== dueDate) {
        return res.status(400).json({ message: "Enter a valid due date." });
      }
    }

    for (const file of req.files ?? []) {
      uploadedImages.push(await uploadTaskImage(file.buffer));
    }

    const task = await Task.create({
      user: req.userId,
      assignedTo: assignee?._id ?? null,
      title,
      description,
      dueDate: parsedDueDate,
      priority,
      category,
      images: uploadedImages,
    });
    return res.status(201).json({ task: { id: task.id } });
  } catch (error) {
    if (uploadedImages.length > 0) {
      await removeCloudinaryUploads(
        uploadedImages,
        "Could not remove task images after a failed task creation:",
      );
    }
    return next(error);
  }
});

app.patch("/api/tasks/:id", authenticate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Enter a valid task ID." });
    }

    const body = req.body ?? {};
    const allowedFields = ["title", "description", "dueDate", "priority", "category", "assignedTo"];
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some((field) => !allowedFields.includes(field))
    ) {
      return res.status(400).json({ message: "Provide at least one valid task field to update." });
    }

    const updates = {};
    if (Object.prototype.hasOwnProperty.call(body, "title")) {
      if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 160) {
        return res.status(400).json({ message: "Enter a task title of 1 to 160 characters." });
      }
      updates.title = body.title.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "description")) {
      if (typeof body.description !== "string" || body.description.length > 2000) {
        return res.status(400).json({ message: "Task description must be 2000 characters or fewer." });
      }
      updates.description = body.description.trim();
    }
    if (Object.prototype.hasOwnProperty.call(body, "priority")) {
      if (!["low", "normal", "high"].includes(body.priority)) {
        return res.status(400).json({ message: "Choose a valid task priority." });
      }
      updates.priority = body.priority;
    }
    if (Object.prototype.hasOwnProperty.call(body, "category")) {
      if (!["wellbeing", "work", "personal", "other"].includes(body.category)) {
        return res.status(400).json({ message: "Choose a valid task category." });
      }
      updates.category = body.category;
    }
    if (Object.prototype.hasOwnProperty.call(body, "dueDate")) {
      if (body.dueDate === null || body.dueDate === "") {
        updates.dueDate = null;
      } else {
        if (typeof body.dueDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)) {
          return res.status(400).json({ message: "Enter a valid due date." });
        }
        const parsedDueDate = new Date(`${body.dueDate}T00:00:00.000Z`);
        if (
          Number.isNaN(parsedDueDate.getTime()) ||
          parsedDueDate.toISOString().slice(0, 10) !== body.dueDate
        ) {
          return res.status(400).json({ message: "Enter a valid due date." });
        }
        updates.dueDate = parsedDueDate;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "assignedTo")) {
      if (body.assignedTo === null || body.assignedTo === "") {
        updates.assignedTo = null;
      } else {
        if (typeof body.assignedTo !== "string" || !mongoose.isValidObjectId(body.assignedTo)) {
          return res.status(400).json({ message: "Choose a valid employee for this task." });
        }
        const assignee = await User.findById(body.assignedTo).select("role");
        if (!assignee || getUserRole(assignee) !== "user") {
          return res.status(400).json({ message: "Choose an existing employee for this task." });
        }
        updates.assignedTo = assignee._id;
      }
    }

    const taskFilter = req.userRole === "admin"
      ? { _id: req.params.id }
      : {
        _id: req.params.id,
        $or: [{ user: req.userId }, { assignedTo: req.userId }],
      };
    let taskQuery = Task.findOneAndUpdate(
      taskFilter,
      { $set: updates },
      { new: true, runValidators: true },
    )
      .select("title description dueDate priority category images createdAt user assignedTo")
      .populate("assignedTo", "fullName");
    if (req.userRole === "admin") {
      taskQuery = taskQuery.populate("user", "fullName email");
    }
    const task = await taskQuery;

    if (!task) return res.status(404).json({ message: "Task not found." });

    return res.json({ task: serializeTask(task, req.userRole === "admin") });
  } catch (error) {
    return next(error);
  }
});

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ message: "Invalid JSON request body." });
  }
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      const message = req.path === "/api/tasks"
        ? "Each task image must be 5 MB or smaller."
        : "Profile photos must be 5 MB or smaller.";
      return res.status(413).json({ message });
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

try {
  await mongoose.connect(mongoUri);
  app.listen(port, () => {
    console.log(`PulseWorks API listening on http://localhost:${port}`);
  });
} catch (error) {
  console.error("Could not connect to MongoDB:", error);
  process.exitCode = 1;
}
