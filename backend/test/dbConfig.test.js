import { expect, test } from "@jest/globals";
import { getApiPort, getMongoUri } from "../config/dbConfig.js";

test("uses the hosting platform PORT before the local API_PORT", () => {
  expect(getApiPort({ PORT: "10000", API_PORT: "3001" })).toBe(10000);
});

test("falls back to API_PORT and then the local default", () => {
  expect(getApiPort({ API_PORT: "4000" })).toBe(4000);
  expect(getApiPort({})).toBe(3001);
});

test("uses the configured MongoDB Atlas URI", () => {
  const uri = "mongodb+srv://user:password@example.mongodb.net/pulseworks";
  expect(getMongoUri({ MONGODB_URI: uri })).toBe(uri);
});

test("requires a configured MongoDB URI on hosted production", () => {
  expect(() => getMongoUri({ NODE_ENV: "production" })).toThrow(/MONGODB_URI must be set/);
  expect(() => getMongoUri({ RENDER: "true" })).toThrow(/MONGODB_URI must be set/);
});

test("uses local MongoDB only outside production when no URI is configured", () => {
  expect(getMongoUri({ NODE_ENV: "development" })).toBe("mongodb://127.0.0.1:27017/pulseworks");
});
