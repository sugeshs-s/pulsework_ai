import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { createServer } from "node:http";
import { Writable } from "node:stream";
import test from "node:test";
import { createHttpLogger, createLogger } from "../services/logger.js";

test("structured logs redact credentials, personal data, and uploaded content", async () => {
  const chunks = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({
    level: "info",
    environment: "production",
    destination,
  });
  const secrets = [
    "bearer-secret",
    "cookie-secret",
    "password-secret",
    "token-secret",
    "access-secret",
    "refresh-secret",
    "csrf-secret",
    "api-key-secret",
    "api-secret",
    "email-secret@example.test",
    "file-content-secret",
    "nested-file-secret",
    "error-message-secret",
  ];

  logger.info({
    authorization: `Bearer ${secrets[0]}`,
    headers: {
      authorization: secrets[0],
      cookie: secrets[1],
      "x-goog-api-key": secrets[7],
    },
    password: secrets[2],
    token: secrets[3],
    accessToken: secrets[4],
    refreshToken: secrets[5],
    csrfToken: secrets[6],
    apiKey: secrets[7],
    apiSecret: secrets[8],
    email: secrets[9],
    fileContents: secrets[10],
    file: { content: secrets[11] },
    err: new Error(secrets[12]),
    req: {
      headers: { cookie: secrets[1] },
      body: { password: secrets[2], email: secrets[9], token: secrets[3] },
    },
  }, "redaction test");

  await new Promise((resolve) => setImmediate(resolve));
  const output = chunks.join("");
  for (const secret of secrets) {
    assert.equal(output.includes(secret), false, `log leaked ${secret}`);
  }
  const record = JSON.parse(output);
  assert.equal(record.password, "[Redacted]");
  assert.equal(record.email, "[Redacted]");
  assert.equal(record.req.body, "[Redacted]");
});

test("HTTP logs contain request ID, route, status, duration, and user ID", async () => {
  const chunks = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const requestLogger = createLogger({
    level: "info",
    environment: "production",
    destination,
  });
  const app = express();
  app.use(createHttpLogger(requestLogger));
  app.get("/tasks/:taskId", (req, res) => {
    req.userId = "user-123";
    res.status(201).end();
  });
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/tasks/task-456`);
    const requestId = response.headers.get("x-request-id");
    await response.arrayBuffer();
    await new Promise((resolve) => setImmediate(resolve));
    const record = JSON.parse(chunks.join(""));

    assert.match(requestId, /^[0-9a-f-]{36}$/i);
    assert.equal(record.requestId, requestId);
    assert.equal(record.event, "http.request");
    assert.equal(record.method, "GET");
    assert.equal(record.route, "/tasks/:taskId");
    assert.equal(record.statusCode, 201);
    assert.equal(typeof record.durationMs, "number");
    assert.equal(record.userId, "user-123");
  } finally {
    server.close();
    await once(server, "close");
  }
});
