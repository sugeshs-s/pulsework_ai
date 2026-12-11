import mongoose from "mongoose";

const localMongoUri = "mongodb://127.0.0.1:27017/pulseworks";

export function getMongoUri(environment = process.env) {
  const uri = environment.MONGODB_URI?.trim();
  if (uri) return uri;

  if (environment.NODE_ENV === "production" || environment.RENDER === "true") {
    throw new Error("MONGODB_URI must be set to the MongoDB Atlas connection string in production.");
  }

  return localMongoUri;
}

export const mongoUri = process.env.MONGODB_URI?.trim() || localMongoUri;

export function getApiPort(environment = process.env) {
  return Number(environment.PORT || environment.API_PORT || 3001);
}

export const apiPort = getApiPort();

export async function connectDatabase() {
  await mongoose.connect(getMongoUri());
}
