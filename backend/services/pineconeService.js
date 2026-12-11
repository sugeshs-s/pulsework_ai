import { getPineconeIndex } from "../config/pineconeConfig.js";
import { logger, safeErrorFields } from "./logger.js";

const UPSERT_BATCH_SIZE = 100;
const DELETE_BATCH_SIZE = 1000;

function createHttpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function resolveIndex(overrideIndex) {
  const index = overrideIndex ?? getPineconeIndex();
  if (!index) {
    throw createHttpError(
      "Pinecone is not configured. Add PINECONE_API_KEY and PINECONE_INDEX_NAME to your .env file.",
      503,
    );
  }
  return index;
}

export function buildTenantFilter({ tenantIds, documentId }) {
  const normalizedTenants = (tenantIds ?? []).map(String).filter(Boolean);
  if (normalizedTenants.length === 0) {
    throw createHttpError("No authorized tenant was found for this request.", 403);
  }

  const filter = {
    tenantId: normalizedTenants.length === 1
      ? { $eq: normalizedTenants[0] }
      : { $in: normalizedTenants },
  };

  if (documentId) {
    filter.documentId = { $eq: String(documentId) };
  }

  return filter;
}

/**
 * Stores chunk vectors and tenant/document metadata in Pinecone.
 */
export async function storeChunks({
  chunks,
  embeddings,
  documentId,
  tenantId,
  filename,
  originalName,
  uploaderId,
  index: overrideIndex,
}) {
  const index = resolveIndex(overrideIndex);
  const docId = String(documentId);
  const tenant = String(tenantId);

  const records = chunks.map((chunk, chunkIndex) => ({
    id: `${docId}-chunk-${chunkIndex}`,
    values: embeddings[chunkIndex],
    metadata: {
      documentId: docId,
      attachmentId: docId,
      tenantId: tenant,
      filename: String(filename),
      originalName: String(originalName || filename),
      uploaderId: String(uploaderId),
      chunkIndex,
      text: chunk,
    },
  }));

  try {
    for (let offset = 0; offset < records.length; offset += UPSERT_BATCH_SIZE) {
      await index.upsert({
        records: records.slice(offset, offset + UPSERT_BATCH_SIZE),
      });
    }
  } catch (error) {
    logger.error({
      event: "pinecone.upsert_failed",
      documentId: docId,
      tenantId: tenant,
      ...safeErrorFields(error),
    }, "Failed to upsert vectors into Pinecone");
    throw createHttpError("Failed to store document vectors in Pinecone.", 502);
  }
}

/**
 * Queries Pinecone similarity search using mandatory tenant metadata filtering.
 */
export async function queryDocumentChunks({
  vector,
  tenantIds,
  documentId,
  topK = 5,
  index: overrideIndex,
}) {
  const index = resolveIndex(overrideIndex);
  const filter = buildTenantFilter({ tenantIds, documentId });
  const allowedTenants = new Set((tenantIds ?? []).map(String));

  try {
    const response = await index.query({
      vector,
      topK,
      filter,
      includeMetadata: true,
    });

    const matches = (response?.matches ?? []).filter((match) =>
      allowedTenants.has(String(match?.metadata?.tenantId ?? "")),
    );
    return matches;
  } catch (error) {
    if (error?.status) throw error;
    logger.error({
      event: "pinecone.query_failed",
      documentId: documentId ? String(documentId) : null,
      ...safeErrorFields(error),
    }, "Failed to query Pinecone vectors");
    throw createHttpError("Failed to search document vectors in Pinecone.", 502);
  }
}

/**
 * Deletes all Pinecone vectors associated with a document.
 */
export async function deleteDocumentVectors({
  documentId,
  tenantId,
  chunkCount,
  index: overrideIndex,
}) {
  const index = resolveIndex(overrideIndex);
  const docId = String(documentId);

  try {
    if (Number.isInteger(chunkCount) && chunkCount > 0) {
      const ids = Array.from({ length: chunkCount }, (_, i) => `${docId}-chunk-${i}`);
      for (let offset = 0; offset < ids.length; offset += DELETE_BATCH_SIZE) {
        await index.deleteMany({
          ids: ids.slice(offset, offset + DELETE_BATCH_SIZE),
        });
      }
      return;
    }

    await index.deleteMany({
      filter: {
        documentId: { $eq: docId },
        tenantId: { $eq: String(tenantId) },
      },
    });
  } catch (error) {
    logger.error({
      event: "pinecone.delete_failed",
      documentId: docId,
      tenantId: String(tenantId),
      ...safeErrorFields(error),
    }, "Failed to delete vectors from Pinecone");
    throw createHttpError("Failed to delete document vectors from Pinecone.", 502);
  }
}

export default {
  buildTenantFilter,
  storeChunks,
  queryDocumentChunks,
  deleteDocumentVectors,
};
