import {
  EMBEDDING_DIMENSION,
  EMBEDDING_MODEL,
  getGeminiClient,
} from "../config/aiConfig.js";
import { logger, safeErrorFields } from "./logger.js";

function createHttpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Generates a 2048-dimensional Gemini embedding vector for a single text string.
 */
export async function generateEmbedding(text, { client = getGeminiClient() } = {}) {
  if (!client) {
    throw createHttpError(
      "Gemini is not configured. Add GEMINI_API_KEY to your .env file.",
      503,
    );
  }

  try {
    const result = await client.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: text,
      config: {
        outputDimensionality: EMBEDDING_DIMENSION,
      },
    });
    const values = result?.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw createHttpError("Gemini returned an empty embedding vector.", 502);
    }
    return values;
  } catch (error) {
    if (error?.status) throw error;
    logger.error({
      event: "gemini.embedding_failed",
      ...safeErrorFields(error),
    }, "Failed to generate Gemini embedding");
    throw createHttpError("Failed to generate document embeddings. Please try again.", 502);
  }
}

/**
 * Generates embedding vectors for every text chunk sequentially to avoid rate spikes.
 */
export async function generateEmbeddings(chunks, options = {}) {
  const embeddings = [];
  for (const chunk of chunks) {
    const vector = await generateEmbedding(chunk, options);
    embeddings.push(vector);
  }
  return embeddings;
}

export default { generateEmbedding, generateEmbeddings };
