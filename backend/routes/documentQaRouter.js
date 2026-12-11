import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { isGeminiConfigured } from "../config/aiConfig.js";
import { isPineconeConfigured } from "../config/pineconeConfig.js";
import { generateEmbedding as defaultGenerateEmbedding } from "../services/embeddingService.js";
import { queryDocumentChunks as defaultQueryDocumentChunks } from "../services/pineconeService.js";
import { generateDocumentAnswer as defaultGenerateDocumentAnswer } from "../services/geminiService.js";
import { authorizeTenantFilter } from "../services/tenantAccess.js";
import { getValidationMessage } from "../validators/schemas.js";

const askQuestionSchema = z.object({
  question: z.string().trim().min(1, "Enter a question about your uploaded documents.").max(2000),
  documentId: z.string().trim().optional(),
  attachmentId: z.string().trim().optional(),
  tenantId: z.string().trim().optional(),
}).strict();

export function createDocumentQaRouter({
  File,
  Team,
  authenticate,
  rateLimiter = (_req, _res, next) => next(),
  generateEmbedding = defaultGenerateEmbedding,
  queryDocumentChunks = defaultQueryDocumentChunks,
  generateDocumentAnswer = defaultGenerateDocumentAnswer,
  checkProvidersReady = () => ({
    gemini: isGeminiConfigured(),
    pinecone: isPineconeConfigured(),
  }),
}) {
  const router = Router();

  router.post("/ask", authenticate, rateLimiter, async (req, res, next) => {
    try {
      const parsed = askQuestionSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ message: getValidationMessage(parsed.error) });
      }

      const providers = checkProvidersReady();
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

      const { question, documentId, attachmentId, tenantId } = parsed.data;
      const targetDocumentId = documentId || attachmentId || "";
      const allowedTenantIds = await authorizeTenantFilter(Team, req.userId, tenantId);

      if (allowedTenantIds.length === 0) {
        return res.status(403).json({ message: "No authorized tenant was found for your account." });
      }

      let searchTenantIds = allowedTenantIds;
      if (targetDocumentId) {
        if (!mongoose.isValidObjectId(targetDocumentId)) {
          return res.status(400).json({ message: "Enter a valid document ID." });
        }
        const document = await File.findById(targetDocumentId).select("tenantId").lean();
        if (!document) {
          return res.status(404).json({ message: "Document not found." });
        }
        if (!allowedTenantIds.includes(String(document.tenantId))) {
          return res.status(403).json({ message: "You do not have access to this document." });
        }
        searchTenantIds = [String(document.tenantId)];
      }

      const questionEmbedding = await generateEmbedding(question);
      const matches = await queryDocumentChunks({
        vector: questionEmbedding,
        tenantIds: searchTenantIds,
        documentId: targetDocumentId || undefined,
        topK: 5,
      });

      const validMatches = matches.filter((match) => typeof match?.metadata?.text === "string" && match.metadata.text.trim());
      if (validMatches.length === 0) {
        return res.status(404).json({
          message: "No relevant document content was found for your tenant.",
        });
      }

      const context = validMatches
        .map((match, idx) => {
          const filename = match.metadata.originalName || match.metadata.filename || "document.pdf";
          return `[Excerpt ${idx + 1} — ${filename} (chunk ${match.metadata.chunkIndex ?? idx})]\n${match.metadata.text}`;
        })
        .join("\n\n");

      const answer = await generateDocumentAnswer(question, context);

      return res.json({
        answer,
        retrievedChunks: validMatches.length,
        sources: validMatches.map((match) => ({
          documentId: String(match.metadata.documentId ?? match.metadata.attachmentId ?? ""),
          filename: String(match.metadata.originalName || match.metadata.filename || "document.pdf"),
          chunkIndex: Number(match.metadata.chunkIndex ?? 0),
          score: typeof match.score === "number" ? Number(match.score.toFixed(4)) : null,
        })),
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
