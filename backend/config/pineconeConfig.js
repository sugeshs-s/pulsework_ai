import { Pinecone } from "@pinecone-database/pinecone";

export const DEFAULT_PINECONE_INDEX = "pulseworks-vectors-2048";

let cachedKey = "";
let cachedIndexName = "";
let cachedIndex = null;

export function getPineconeIndexName() {
  return process.env.PINECONE_INDEX_NAME?.trim() || DEFAULT_PINECONE_INDEX;
}

export function isPineconeConfigured() {
  return Boolean(process.env.PINECONE_API_KEY?.trim() && getPineconeIndexName());
}

/**
 * Returns a Pinecone index client when configured, or null if PINECONE_API_KEY is missing.
 */
export function getPineconeIndex() {
  const apiKey = process.env.PINECONE_API_KEY?.trim();
  const indexName = getPineconeIndexName();
  if (!apiKey || !indexName) return null;

  if (!cachedIndex || cachedKey !== apiKey || cachedIndexName !== indexName) {
    const client = new Pinecone({ apiKey });
    cachedIndex = client.index({ name: indexName });
    cachedKey = apiKey;
    cachedIndexName = indexName;
  }

  return cachedIndex;
}
