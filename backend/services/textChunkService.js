/**
 * Splits extracted document text into overlapping chunks for embedding and retrieval.
 */
export function splitIntoChunks(text, chunkSize = 2000, overlap = 200) {
  if (typeof text !== "string" || !text.trim()) {
    return [];
  }
  const safeChunkSize = Math.max(100, Number(chunkSize) || 2000);
  const safeOverlap = Math.min(Math.max(0, Number(overlap) || 0), safeChunkSize - 1);
  const step = safeChunkSize - safeOverlap;

  const chunks = [];
  for (let start = 0; start < text.length; start += step) {
    const chunk = text.slice(start, start + safeChunkSize).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    if (start + safeChunkSize >= text.length) {
      break;
    }
  }
  return chunks;
}

export default splitIntoChunks;
