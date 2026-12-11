import { Router } from "express";
import multer from "multer";
import mongoose from "mongoose";
import cloudinary from "../config/cloudinaryConfig.js";
import { EMBEDDING_DIMENSION, isGeminiConfigured } from "../config/aiConfig.js";
import { isPineconeConfigured } from "../config/pineconeConfig.js";
import { extractPDFText, isPdfBuffer } from "../services/pdfExtractor.js";
import { splitIntoChunks } from "../services/textChunkService.js";
import { generateEmbeddings as defaultGenerateEmbeddings } from "../services/embeddingService.js";
import {
  deleteDocumentVectors as defaultDeleteDocumentVectors,
  storeChunks as defaultStoreChunks,
} from "../services/pineconeService.js";
import { authorizeTenantFilter, resolveUploadTenant } from "../services/tenantAccess.js";
import { logger, safeErrorFields } from "../services/logger.js";

const MAX_PDF_BYTES = 10 * 1024 * 1024;

function serializeFile(file) {
  return {
    id: String(file._id),
    filename: file.filename,
    originalName: file.originalName,
    url: file.url,
    size: file.size,
    mimetype: file.mimetype,
    uploaderId: String(file.uploaderId),
    tenantId: String(file.tenantId),
    chunkCount: file.chunkCount ?? 0,
    vectorDimension: file.vectorDimension ?? EMBEDDING_DIMENSION,
    createdAt: file.createdAt,
  };
}

function hasCloudinaryConfig() {
  return [
    process.env.CLOUDINARY_CLOUD_NAME,
    process.env.CLOUDINARY_API_KEY,
    process.env.CLOUDINARY_API_SECRET,
  ].every(Boolean);
}

async function defaultUploadPdfToCloudinary(buffer, originalName) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "pulseworks/files",
        resource_type: "raw",
        use_filename: true,
        unique_filename: true,
        filename_override: originalName,
      },
      (error, result) => {
        if (error || !result?.secure_url || !result?.public_id) {
          const failure = new Error("Cloudinary could not save the PDF document.");
          failure.status = 502;
          return reject(failure);
        }
        return resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    stream.end(buffer);
  });
}

async function defaultRemovePdfFromCloudinary(publicId) {
  await cloudinary.uploader.destroy(publicId, { resource_type: "raw" });
}

export function createFilesRouter({
  File,
  Team,
  authenticate,
  rateLimiter = (_req, _res, next) => next(),
  extractPdf = extractPDFText,
  chunkText = splitIntoChunks,
  generateEmbeddings = defaultGenerateEmbeddings,
  storeChunks = defaultStoreChunks,
  deleteDocumentVectors = defaultDeleteDocumentVectors,
  uploadPdfToCloudinary = defaultUploadPdfToCloudinary,
  removePdfFromCloudinary = defaultRemovePdfFromCloudinary,
  checkProvidersReady = () => ({
    cloudinary: hasCloudinaryConfig(),
    gemini: isGeminiConfigured(),
    pinecone: isPineconeConfigured(),
  }),
}) {
  const router = Router();
  const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fileSize: MAX_PDF_BYTES },
    fileFilter: (_req, file, callback) => {
      if (file.mimetype !== "application/pdf") {
        return callback(Object.assign(new Error("Only PDF files are supported."), { status: 400 }));
      }
      return callback(null, true);
    },
  });

  router.get("/", authenticate, async (req, res, next) => {
    try {
      const tenantIds = await authorizeTenantFilter(Team, req.userId, req.query?.tenantId);
      if (tenantIds.length === 0) {
        return res.json({ files: [] });
      }
      const files = await File.find({ tenantId: { $in: tenantIds } })
        .sort({ createdAt: -1 })
        .lean();
      return res.json({ files: files.map(serializeFile) });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/upload", authenticate, rateLimiter, pdfUpload.single("file"), async (req, res, next) => {
    let uploadedCloudFile = null;
    let savedFile = null;
    try {
      if (!req.file) {
        return res.status(400).json({ message: "Choose a PDF file to upload." });
      }
      if (req.file.mimetype !== "application/pdf" || !isPdfBuffer(req.file.buffer)) {
        return res.status(400).json({ message: "Upload a valid PDF document." });
      }

      const providers = checkProvidersReady();
      if (!providers.cloudinary) {
        return res.status(503).json({
          message: "Cloudinary is not configured. Add its cloud name, API key, and API secret to your .env file.",
        });
      }
      if (!providers.gemini) {
        return res.status(503).json({
          message: "Gemini is not configured. Add GEMINI_API_KEY to your .env file.",
        });
      }
      if (!providers.pinecone) {
        return res.status(503).json({
          message: "Pinecone is not configured. Add PINECONE_API_KEY and PINECONE_INDEX_NAME to your .env file.",
        });
      }

      const tenantId = await resolveUploadTenant(Team, req.userId, req.body?.tenantId);
      const safeOriginalName = req.file.originalname
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .slice(0, 255) || "document.pdf";

      const extractedText = await extractPdf(req.file.buffer);
      const chunks = chunkText(extractedText);
      if (chunks.length === 0) {
        return res.status(400).json({ message: "No readable text chunks could be created from this PDF." });
      }

      const embeddings = await generateEmbeddings(chunks);
      if (embeddings.length !== chunks.length) {
        return res.status(502).json({ message: "Embedding count does not match chunk count." });
      }

      uploadedCloudFile = await uploadPdfToCloudinary(req.file.buffer, safeOriginalName);

      savedFile = await File.create({
        filename: safeOriginalName,
        originalName: safeOriginalName,
        url: uploadedCloudFile.url,
        publicId: uploadedCloudFile.publicId,
        size: req.file.size,
        mimetype: req.file.mimetype,
        uploaderId: req.userId,
        tenantId,
        chunkCount: chunks.length,
        vectorDimension: embeddings[0]?.length || EMBEDDING_DIMENSION,
      });

      await storeChunks({
        chunks,
        embeddings,
        documentId: savedFile._id,
        tenantId,
        filename: safeOriginalName,
        originalName: safeOriginalName,
        uploaderId: req.userId,
      });

      return res.status(201).json({
        message: "File uploaded and indexed successfully.",
        file: serializeFile(savedFile),
        indexing: {
          totalChunks: chunks.length,
          totalEmbeddings: embeddings.length,
          vectorDimension: savedFile.vectorDimension,
        },
      });
    } catch (error) {
      if (savedFile?._id) {
        try {
          await File.deleteOne({ _id: savedFile._id });
        } catch (cleanupError) {
          logger.error({
            event: "files.mongo_rollback_failed",
            fileId: String(savedFile._id),
            ...safeErrorFields(cleanupError),
          }, "Failed to roll back MongoDB file record");
        }
      }
      if (uploadedCloudFile?.publicId) {
        try {
          await removePdfFromCloudinary(uploadedCloudFile.publicId);
        } catch (cleanupError) {
          logger.error({
            event: "files.cloudinary_rollback_failed",
            publicId: uploadedCloudFile.publicId,
            ...safeErrorFields(cleanupError),
          }, "Failed to clean up Cloudinary file after indexing failure");
        }
      }
      return next(error);
    }
  });

  router.delete("/:id", authenticate, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Enter a valid file ID." });
      }

      const file = await File.findById(req.params.id);
      if (!file) {
        return res.status(404).json({ message: "Document not found." });
      }

      const allowedTenantIds = await authorizeTenantFilter(Team, req.userId);
      if (!allowedTenantIds.includes(String(file.tenantId))) {
        return res.status(403).json({ message: "You do not have permission to access this document." });
      }
      if (req.userRole !== "admin" && String(file.uploaderId) !== req.userId) {
        return res.status(403).json({ message: "Only the uploader or an administrator can delete this document." });
      }

      await deleteDocumentVectors({
        documentId: file._id,
        tenantId: file.tenantId,
        chunkCount: file.chunkCount,
      });

      try {
        await removePdfFromCloudinary(file.publicId);
      } catch (cloudError) {
        logger.error({
          event: "files.cloudinary_delete_failed",
          fileId: String(file._id),
          publicId: file.publicId,
          ...safeErrorFields(cloudError),
        }, "Failed to delete PDF from Cloudinary");
      }

      await File.deleteOne({ _id: file._id });
      return res.json({ message: "Document and associated vectors deleted successfully." });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
