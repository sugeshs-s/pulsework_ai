import { Router } from "express";
import multer from "multer";
import mongoose from "mongoose";

function getContentType(buffer) {
  if (!Buffer.isBuffer(buffer)) return false;
  const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp = buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  const isPdf = buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-";
  if (isPng) return "image/png";
  if (isJpeg) return "image/jpeg";
  if (isWebp) return "image/webp";
  if (isPdf) return "application/pdf";
  return null;
}

function serializeUpload(upload) {
  return {
    id: String(upload._id),
    name: upload.name,
    contentType: upload.contentType,
    size: upload.size,
    createdAt: upload.createdAt,
  };
}

export function createUploadRouter({ Upload, authenticate }) {
  const router = Router();
  const uploadFile = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, callback) => {
      if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
        return callback(Object.assign(new Error("Upload a PDF, JPEG, PNG, or WEBP file."), { status: 400 }));
      }
      return callback(null, true);
    },
  });

  router.get("/", authenticate, async (req, res, next) => {
    try {
      const uploads = await Upload.find({ owner: req.userId })
        .sort({ createdAt: -1 })
        .select("-data")
        .lean();
      return res.json({ uploads: uploads.map(serializeUpload) });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/", authenticate, uploadFile.single("file"), async (req, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ message: "Choose a file to upload." });
      const contentType = getContentType(req.file.buffer);
      if (!contentType || contentType !== req.file.mimetype) {
        return res.status(400).json({ message: "The uploaded file does not match an allowed file type." });
      }
      const safeName = req.file.originalname
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .slice(0, 255);
      const upload = await Upload.create({
        owner: req.userId,
        name: safeName || "upload",
        contentType,
        size: req.file.size,
        data: req.file.buffer,
      });
      return res.status(201).json({ upload: serializeUpload(upload) });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/:id/download", authenticate, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "File not found." });
      }
      const upload = await Upload.findOne({ _id: req.params.id, owner: req.userId }).select("+data");
      if (!upload) return res.status(404).json({ message: "File not found." });
      res.set("Content-Type", upload.contentType);
      res.set("X-Content-Type-Options", "nosniff");
      return res.attachment(upload.name).send(upload.data);
    } catch (error) {
      return next(error);
    }
  });

  router.delete("/:id", authenticate, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "File not found." });
      }
      const result = await Upload.deleteOne({ _id: req.params.id, owner: req.userId });
      if (result.deletedCount === 0) return res.status(404).json({ message: "File not found." });
      return res.json({ message: "File deleted successfully." });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
