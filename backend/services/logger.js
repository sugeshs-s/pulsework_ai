import { randomUUID } from "node:crypto";
import pino from "pino";
import pinoHttp from "pino-http";

const redactedFields = [
  "authorization",
  "*.authorization",
  "headers.authorization",
  "req.headers.authorization",
  "cookie",
  "cookies",
  "*.cookie",
  "*.cookies",
  "headers.cookie",
  "req.headers.cookie",
  "set-cookie",
  "*.set-cookie",
  "headers.set-cookie",
  "res.headers.set-cookie",
  "x-api-key",
  "*.x-api-key",
  "headers.x-api-key",
  "req.headers.x-api-key",
  "x-goog-api-key",
  "*.x-goog-api-key",
  "headers.x-goog-api-key",
  "req.headers.x-goog-api-key",
  "password",
  "*.password",
  "passwordHash",
  "*.passwordHash",
  "token",
  "*.token",
  "access_token",
  "*.access_token",
  "accessToken",
  "*.accessToken",
  "refresh_token",
  "*.refresh_token",
  "refreshToken",
  "*.refreshToken",
  "csrf_token",
  "*.csrf_token",
  "csrfToken",
  "*.csrfToken",
  "apiKey",
  "*.apiKey",
  "api_key",
  "*.api_key",
  "apiSecret",
  "*.apiSecret",
  "api_secret",
  "*.api_secret",
  "GEMINI_API_KEY",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "JWT_SECRET",
  "email",
  "*.email",
  "user.email",
  "req.user.email",
  "data.user.email",
  "result.user.email",
  "file",
  "*.file",
  "files",
  "*.files",
  "content",
  "*.content",
  "data",
  "*.data",
  "buffer",
  "*.buffer",
  "fileContents",
  "*.fileContents",
  "req.body",
  "req.query",
];

function safeCode(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return undefined;
}

export function safeErrorFields(error) {
  return {
    errorType: error instanceof Error ? error.name : typeof error,
    ...(safeCode(error?.code) !== undefined ? { errorCode: safeCode(error.code) } : {}),
  };
}

function safeErrorSerializer(error) {
  return {
    type: error instanceof Error ? error.name : typeof error,
    ...(safeCode(error?.code) !== undefined ? { code: safeCode(error.code) } : {}),
  };
}

export function createLogger({
  level = process.env.LOG_LEVEL || "info",
  environment = process.env.NODE_ENV || "development",
  destination,
} = {}) {
  const options = {
    level,
    redact: { paths: redactedFields, censor: "[Redacted]" },
    serializers: {
      err: safeErrorSerializer,
      error: safeErrorSerializer,
    },
    ...(environment === "development"
      ? {
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true,
              translateTime: "SYS:standard",
              ignore: "pid,hostname",
            },
          },
        }
      : {}),
  };
  return pino(options, destination);
}

export const logger = createLogger();

export function safeRoute(req) {
  if (!req.route) return "unmatched";
  const routePath = typeof req.route.path === "string" ? req.route.path : "unknown";
  return `${req.baseUrl || ""}${routePath}`;
}

export function createHttpLogger(requestLogger = logger) {
  const requestIdMiddleware = pinoHttp({
    logger: requestLogger,
    autoLogging: false,
    genReqId(_req, res) {
      const requestId = randomUUID();
      res.setHeader("X-Request-Id", requestId);
      return requestId;
    },
  });

  return (req, res, next) => {
    const startedAt = performance.now();
    let logged = false;
    const logRequest = (completion) => {
      if (logged) return;
      logged = true;
      const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
      requestLogger[level]({
        event: "http.request",
        requestId: req.id,
        method: req.method,
        route: safeRoute(req),
        statusCode: res.statusCode,
        durationMs: Math.round(performance.now() - startedAt),
        userId: req.userId ?? null,
        completion,
      }, "HTTP request completed");
    };
    res.once("finish", () => logRequest("finished"));
    res.once("close", () => logRequest("closed"));
    requestIdMiddleware(req, res, next);
  };
}

export function logAuthFailure(req, reason, statusCode = 401) {
  logger.warn({
    event: "auth.failure",
    reason,
    requestId: req.id,
    method: req.method,
    route: safeRoute(req),
    statusCode,
  }, "Authentication failed");
}
