import mongoose from "mongoose";
import { env } from "./env.js";
import { seedDevelopmentData } from "../services/devSeedService.js";

mongoose.set("maxTimeMS", 20_000);

export const DEFAULT_DB_NAME = "HireMate";

const RESERVED_DB_NAMES = ["test"];

let memoryServerInstance = null;

export function dbNameFromUri(uri) {
  const match = /^mongodb(?:\+srv)?:\/\/[^/?]*\/([^?]*)/.exec(
    String(uri ?? "").trim(),
  );
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function resolveDbName(uri = env.mongoUri, explicit = env.mongoDbName) {
  const name = (explicit || "").trim() || dbNameFromUri(uri) || DEFAULT_DB_NAME;
  if (RESERVED_DB_NAMES.includes(name.toLowerCase())) {
    throw new Error(
      `Database "${name}" is reserved for automated tests. Use ${DEFAULT_DB_NAME} (set MONGODB_DB_NAME=${DEFAULT_DB_NAME} or put /${DEFAULT_DB_NAME} in MONGODB_URI).`,
    );
  }
  return name;
}

export async function connectDB() {
  const dbName = resolveDbName();

  if (env.isProduction) {
    await mongoose.connect(env.mongoUri, { dbName });
    const actual = mongoose.connection.name;
    if (actual !== dbName) {
      throw new Error(
        `Connected to database "${actual}" but expected "${dbName}"`,
      );
    }
    console.log(`✅ MongoDB connected successfully — Database: ${actual}`);
    return;
  }

  try {
    await mongoose.connect(env.mongoUri, {
      dbName,
      serverSelectionTimeoutMS: 2000,
    });
    const actual = mongoose.connection.name;
    console.log(`✅ MongoDB connected successfully — Database: ${actual}`);
  } catch (err) {
    const isConnRefused =
      err.name === "MongooseServerSelectionError" ||
      err.message?.includes("ECONNREFUSED") ||
      err.message?.includes("connect");

    if (isConnRefused) {
      console.warn(
        "⚠️ Local MongoDB service not reachable on localhost:27017.",
      );
      console.log(
        "⚡ Starting embedded development MongoDB engine (MongoMemoryServer)...",
      );
      try {
        const { MongoMemoryServer } = await import("mongodb-memory-server");
        memoryServerInstance = await MongoMemoryServer.create({
          instance: { dbName },
        });
        const memoryUri = memoryServerInstance.getUri();
        await mongoose.connect(memoryUri, { dbName });
        console.log(
          `✅ Embedded development database connected at ${memoryUri}`,
        );
        await seedDevelopmentData();
        return;
      } catch (memErr) {
        console.error(
          "❌ Failed to start embedded development MongoDB:",
          memErr.message,
        );
      }
    }
    throw err;
  }
}
