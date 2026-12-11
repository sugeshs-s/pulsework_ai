import { once } from "node:events";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { expect, jest, test } from "@jest/globals";
import { createFilesRouter } from "../routes/filesRouter.js";
import { createDocumentQaRouter } from "../routes/documentQaRouter.js";
import { splitIntoChunks } from "../services/textChunkService.js";
import { buildTenantFilter, queryDocumentChunks, storeChunks, deleteDocumentVectors } from "../services/pineconeService.js";
import { createAuthenticate } from "../middleware/authMiddleware.js";
import { createToken } from "../services/tokenRevocation.js";

const JWT_SECRET = "test-jwt-secret-that-is-at-least-32-characters-long";
const userAId = "65a000000000000000000101";
const userBId = "65a000000000000000000102";
const tenantAId = "65a000000000000000000201";
const tenantBId = "65a000000000000000000202";

async function serve(app) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: async () => {
      server.close();
      await once(server, "close");
    },
  };
}

function createInMemoryStores() {
  const teams = [
    { _id: tenantAId, name: "Tenant A", owner: userAId, members: [userAId] },
    { _id: tenantBId, name: "Tenant B", owner: userBId, members: [userBId] },
  ];
  const files = [];
  let seq = 1;

  const wrapQuery = (value) => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => value,
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  });

  const Team = {
    find(filter) {
      const matched = teams.filter((team) => team.members.includes(String(filter.members)));
      return {
        distinct: async () => matched.map((team) => team._id),
      };
    },
    findOne(filter) {
      const match = teams.find((team) => {
        if (filter._id && String(team._id) !== String(filter._id)) return false;
        if (filter.members && !team.members.includes(String(filter.members))) return false;
        return true;
      }) ?? null;
      return wrapQuery(match);
    },
    exists: async (filter) => teams.some((team) => String(team._id) === String(filter._id)),
  };

  const File = {
    async create(doc) {
      const id = `65a00000000000000000030${seq++}`;
      const record = {
        _id: id,
        ...doc,
        createdAt: new Date("2026-12-11T10:00:00.000Z"),
      };
      files.push(record);
      return record;
    },
    find(filter) {
      const allowed = (filter.tenantId?.$in ?? []).map(String);
      const matched = files.filter((file) => allowed.includes(String(file.tenantId)));
      return wrapQuery(matched);
    },
    findById(id) {
      const match = files.find((file) => String(file._id) === String(id)) ?? null;
      return wrapQuery(match);
    },
    async deleteOne(filter) {
      const index = files.findIndex((file) => String(file._id) === String(filter._id));
      if (index === -1) return { deletedCount: 0 };
      files.splice(index, 1);
      return { deletedCount: 1 };
    },
  };

  return { Team, File, files };
}

function createFakeAuth() {
  const User = {
    findById(id) {
      const exists = [userAId, userBId].includes(String(id));
      return {
        select() {
          return {
            lean: async () => (exists ? { _id: id, role: "user", isActive: true } : null),
          };
        },
      };
    },
  };
  const RevokedToken = { exists: async () => null };
  return createAuthenticate({ User, RevokedToken, jwtSecret: JWT_SECRET });
}

test("splitIntoChunks creates overlapping chunks and skips empty input", () => {
  expect(splitIntoChunks("")).toEqual([]);
  const text = `${"A".repeat(120)} ${"B".repeat(120)}`;
  const chunks = splitIntoChunks(text, 150, 30);
  expect(chunks.length).toBeGreaterThanOrEqual(2);
  expect(chunks[0].length).toBeLessThanOrEqual(150);
});

test("pineconeService builds mandatory tenant filters and filters results by tenant", async () => {
  expect(() => buildTenantFilter({ tenantIds: [] })).toThrow(/No authorized tenant/);
  expect(buildTenantFilter({ tenantIds: [tenantAId], documentId: "doc-1" })).toEqual({
    tenantId: { $eq: tenantAId },
    documentId: { $eq: "doc-1" },
  });

  const upsertedBatches = [];
  const deletedBatches = [];
  const mockIndex = {
    upsert: async ({ records }) => upsertedBatches.push(records),
    query: async () => ({
      matches: [
        { id: "doc-1-chunk-0", score: 0.91, metadata: { tenantId: tenantAId, text: "Tenant A secret" } },
        { id: "doc-2-chunk-0", score: 0.99, metadata: { tenantId: tenantBId, text: "Cross-tenant leak" } },
      ],
    }),
    deleteMany: async (options) => deletedBatches.push(options),
  };

  await storeChunks({
    chunks: ["Chunk zero"],
    embeddings: [[0.1, 0.2]],
    documentId: "doc-1",
    tenantId: tenantAId,
    filename: "policy.pdf",
    originalName: "policy.pdf",
    uploaderId: userAId,
    index: mockIndex,
  });

  expect(upsertedBatches[0][0]).toMatchObject({
    id: "doc-1-chunk-0",
    metadata: {
      documentId: "doc-1",
      tenantId: tenantAId,
      filename: "policy.pdf",
      chunkIndex: 0,
      text: "Chunk zero",
    },
  });

  const matches = await queryDocumentChunks({
    vector: [0.1, 0.2],
    tenantIds: [tenantAId],
    index: mockIndex,
  });
  expect(matches).toHaveLength(1);
  expect(matches[0].metadata.tenantId).toBe(tenantAId);

  await deleteDocumentVectors({
    documentId: "doc-1",
    tenantId: tenantAId,
    chunkCount: 2,
    index: mockIndex,
  });
  expect(deletedBatches[0]).toEqual({ ids: ["doc-1-chunk-0", "doc-1-chunk-1"] });
});

test("document upload, tenant isolation, RAG Q&A, deletion, auth, and rate limiting", async () => {
  const { Team, File } = createInMemoryStores();
  const authenticate = createFakeAuth();
  const vectorStore = [];
  const removedCloudinaryIds = [];

  const mockPineconeIndex = {
    upsert: async ({ records }) => {
      vectorStore.push(...records);
    },
    query: async ({ filter }) => {
      const allowedTenants = filter.tenantId?.$eq
        ? [filter.tenantId.$eq]
        : (filter.tenantId?.$in ?? []);
      const docFilter = filter.documentId?.$eq;
      const matches = vectorStore
        .filter((record) => allowedTenants.includes(record.metadata.tenantId))
        .filter((record) => (!docFilter || record.metadata.documentId === docFilter))
        .map((record) => ({
          id: record.id,
          score: 0.93,
          metadata: record.metadata,
        }));
      return { matches };
    },
    deleteMany: async ({ ids }) => {
      for (const id of ids ?? []) {
        const idx = vectorStore.findIndex((record) => record.id === id);
        if (idx !== -1) vectorStore.splice(idx, 1);
      }
    },
  };

  const mockGenerateEmbeddings = jest.fn(async (chunks) => chunks.map(() => [0.25, 0.75]));
  const mockGenerateEmbedding = jest.fn(async () => [0.25, 0.75]);
  const mockGenerateAnswer = jest.fn(async (question, context) =>
    `Grounded answer for "${question}" from: ${context.slice(0, 40)}`,
  );

  const qaRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 3,
    keyGenerator: (req) => req.userId,
    handler: (_req, res) => res.status(429).json({ message: "Too many AI requests." }),
  });

  const app = express();
  app.use(express.json());
  app.use("/api/files", createFilesRouter({
    File,
    Team,
    authenticate,
    extractPdf: async (buffer) => {
      const text = buffer.toString("utf8");
      if (!text.includes("CONTENT:")) {
        throw Object.assign(new Error("No readable text was found in the uploaded PDF."), { status: 400 });
      }
      return text;
    },
    generateEmbeddings: mockGenerateEmbeddings,
    storeChunks: (params) => storeChunks({ ...params, index: mockPineconeIndex }),
    deleteDocumentVectors: (params) => deleteDocumentVectors({ ...params, index: mockPineconeIndex }),
    uploadPdfToCloudinary: async () => ({
      url: "https://res.cloudinary.com/demo/raw/upload/handbook.pdf",
      publicId: "pulseworks/files/handbook",
    }),
    removePdfFromCloudinary: async (publicId) => {
      removedCloudinaryIds.push(publicId);
    },
    checkProvidersReady: () => ({ cloudinary: true, gemini: true, pinecone: true }),
  }));

  app.use("/api/document-qa", createDocumentQaRouter({
    File,
    Team,
    authenticate,
    rateLimiter: qaRateLimiter,
    generateEmbedding: mockGenerateEmbedding,
    queryDocumentChunks: (params) => queryDocumentChunks({ ...params, index: mockPineconeIndex }),
    generateDocumentAnswer: mockGenerateAnswer,
    checkProvidersReady: () => ({ gemini: true, pinecone: true }),
  }));

  app.use((error, _req, res, _next) => {
    res.status(error.status || 500).json({ message: error.message });
  });

  const server = await serve(app);
  const tokenA = createToken(userAId, JWT_SECRET);
  const tokenB = createToken(userBId, JWT_SECRET);

  try {
    // 1. Unauthenticated access is rejected
    const unauthRes = await fetch(`${server.url}/api/files`);
    expect(unauthRes.status).toBe(401);

    // 2. Non-PDF upload is rejected
    const badForm = new FormData();
    badForm.append("file", new Blob(["not a pdf"], { type: "text/plain" }), "notes.txt");
    const badUpload = await fetch(`${server.url}/api/files/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: badForm,
    });
    expect(badUpload.status).toBe(400);

    // 3. User A uploads valid PDF
    const goodForm = new FormData();
    goodForm.append(
      "file",
      new Blob(["%PDF-1.7\nCONTENT: Project kickoff is scheduled for October 12."], { type: "application/pdf" }),
      "handbook.pdf",
    );
    const uploadRes = await fetch(`${server.url}/api/files/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: goodForm,
    });
    expect(uploadRes.status).toBe(201);
    const uploadBody = await uploadRes.json();
    expect(uploadBody.file.tenantId).toBe(tenantAId);
    expect(uploadBody.file.uploaderId).toBe(userAId);
    expect(uploadBody.indexing.totalChunks).toBe(1);
    expect(vectorStore).toHaveLength(1);

    const docId = uploadBody.file.id;

    // 4. Tenant isolation on GET /api/files
    const filesARes = await fetch(`${server.url}/api/files`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(filesARes.status).toBe(200);
    expect((await filesARes.json()).files).toHaveLength(1);

    const filesBRes = await fetch(`${server.url}/api/files`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(filesBRes.status).toBe(200);
    expect((await filesBRes.json()).files).toHaveLength(0);

    // 5. Tenant isolation on POST /api/document-qa/ask
    const crossTenantAsk = await fetch(`${server.url}/api/document-qa/ask`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenB}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ question: "When is kickoff?", documentId: docId }),
    });
    expect(crossTenantAsk.status).toBe(403);

    // 6. User A asks a question and receives RAG answer + sources
    const askRes = await fetch(`${server.url}/api/document-qa/ask`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ question: "When is project kickoff?", documentId: docId }),
    });
    expect(askRes.status).toBe(200);
    const askBody = await askRes.json();
    expect(askBody.retrievedChunks).toBe(1);
    expect(askBody.sources[0].documentId).toBe(docId);
    expect(askBody.answer).toMatch(/Grounded answer/);

    // 7. Rate limit enforces 429 on User A after limit is exceeded
    await fetch(`${server.url}/api/document-qa/ask`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Second question", documentId: docId }),
    });
    await fetch(`${server.url}/api/document-qa/ask`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Third question", documentId: docId }),
    });
    const rateLimitedRes = await fetch(`${server.url}/api/document-qa/ask`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Fourth question", documentId: docId }),
    });
    expect(rateLimitedRes.status).toBe(429);

    // 8. Cross-tenant delete is denied
    const crossDeleteRes = await fetch(`${server.url}/api/files/${docId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossDeleteRes.status).toBe(403);

    // 9. Owner deletes document, Pinecone vectors, and Cloudinary asset
    const deleteRes = await fetch(`${server.url}/api/files/${docId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(deleteRes.status).toBe(200);
    expect(vectorStore).toHaveLength(0);
    expect(removedCloudinaryIds).toEqual(["pulseworks/files/handbook"]);
  } finally {
    await server.close();
  }
});
