import assert from "node:assert/strict";
import test from "node:test";
import { getApiPort, getMongoUri } from "../config/dbConfig.js";

test("uses the hosting platform PORT before the local API_PORT", () => {
  assert.equal(getApiPort({ PORT: "10000", API_PORT: "3001" }), 10000);
});

test("falls back to API_PORT and then the local default", () => {
  assert.equal(getApiPort({ API_PORT: "4000" }), 4000);
  assert.equal(getApiPort({}), 3001);
});

test("uses the configured MongoDB Atlas URI", () => {
  const uri = "mongodb+srv://user:password@example.mongodb.net/pulseworks";
  assert.equal(getMongoUri({ MONGODB_URI: uri }), uri);
});

test("requires a configured MongoDB URI on hosted production", () => {
  assert.throws(() => getMongoUri({ NODE_ENV: "production" }), /MONGODB_URI must be set/);
  assert.throws(() => getMongoUri({ RENDER: "true" }), /MONGODB_URI must be set/);
});

test("uses local MongoDB only outside production when no URI is configured", () => {
  assert.equal(getMongoUri({ NODE_ENV: "development" }), "mongodb://127.0.0.1:27017/pulseworks");
});
