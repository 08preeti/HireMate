import mongoose from "mongoose";
import { connectDB } from "../src/config/db.js";
import { closeRedis } from "../src/config/redis.js";
import { registerBackgroundJobHandlers } from "../src/services/jobHandlers.js";
import { startJobWorker } from "../src/services/jobQueue.js";

async function main() {
  await connectDB();
  registerBackgroundJobHandlers();
  const worker = startJobWorker({ pollMs: Number(process.env.JOB_QUEUE_POLL_MS) || 1_000 });
  console.log("[worker] HireMate background job worker started");

  const shutdown = async (signal: string) => {
    console.log(`[worker] ${signal} received, draining...`);
    await worker?.stop();
    await closeRedis();
    await mongoose.connection.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("[worker] Fatal error:", err);
  process.exit(1);
});
