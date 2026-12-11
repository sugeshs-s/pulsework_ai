import { once } from "node:events";
import express from "express";
import { createServer } from "node:http";
import { Writable } from "node:stream";
import { expect, test } from "@jest/globals";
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
    expect(output.includes(secret)).toBe(false);
  }
  const record = JSON.parse(output);
  expect(record.password).toBe("[Redacted]");
  expect(record.email).toBe("[Redacted]");
  expect(record.req.body).toBe("[Redacted]");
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

    expect(requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(record.requestId).toBe(requestId);
    expect(record.event).toBe("http.request");
    expect(record.method).toBe("GET");
    expect(record.route).toBe("/tasks/:taskId");
    expect(record.statusCode).toBe(201);
    expect(typeof record.durationMs).toBe("number");
    expect(record.userId).toBe("user-123");
  } finally {
    server.close();
    await once(server, "close");
  }
});
