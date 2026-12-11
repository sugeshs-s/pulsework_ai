import { createHash, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";

export function createToken(userId, jwtSecret, sessionId) {
  return jwt.sign(
    { sub: userId, jti: randomUUID(), ...(sessionId ? { sid: sessionId } : {}) },
    jwtSecret,
    {
      algorithm: "HS256",
      expiresIn: "5m",
      issuer: "pulseworks-api",
      audience: "pulseworks-client",
    },
  );
}

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export async function revokeToken(RevokedToken, tokenHash, expiresAt) {
  try {
    await RevokedToken.updateOne(
      { tokenHash },
      { $setOnInsert: { expiresAt } },
      { upsert: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    if (!await RevokedToken.exists({ tokenHash })) throw error;
  }
}
