import { env } from "./src/config/env.js";
import { connectDB } from "./src/config/db.js";
import app from "./src/app.js";
import mongoose from "mongoose";
import { startLocationCleanup } from "./src/services/locationService.js";
import { attachTrackingSocket } from "./src/services/trackingSocket.js";
import { startScheduler } from "./src/services/scheduler.js";
import { registerBackgroundJobHandlers } from "./src/services/jobHandlers.js";
import { startJobWorker } from "./src/services/jobQueue.js";
import { closeRedis, isRedisConfigured } from "./src/config/redis.js";
import { flushSpans } from "./src/config/telemetry.js";
import {
  backfillReportDueDates,
  backfillReportTargets,
} from "./src/services/reportBackfill.js";

function logActiveServices(opts: { scheduler: boolean; jobWorker: boolean }) {
  const active: string[] = ["MongoDB", "Core API (/api)"];
  if (env.admin.enabled) active.push("Admin (/api/admin)");
  if (env.smtp.host && env.smtp.from) active.push(`SMTP (${env.smtp.host})`);
  if (env.twilio.accountSid && env.twilio.authToken && env.twilio.phoneNumber)
    active.push("SMS (Twilio)");
  if (isRedisConfigured()) active.push("Redis");
  active.push(env.maps.geoapifyKey ? "Maps (Geoapify + OSM)" : "Maps (OSM)");
  if (
    (env.ai.provider === "anthropic" && env.ai.apiKey) ||
    env.ai.geminiApiKey ||
    env.ai.openaiApiKey
  ) {
    active.push(`AI (${env.ai.provider})`);
  }
  if (
    process.env.WAKEWORD_SERVICE_URL?.trim() &&
    process.env.WAKEWORD_SECRET?.trim()
  ) {
    active.push("Wake-word");
  }
  if (opts.scheduler) active.push("Scheduler");
  if (opts.jobWorker) active.push("Job Worker");
  console.log(`Active services: ${active.join(" | ")}`);
}

connectDB()
  .then(async () => {
    // Link older reports to the account they are about (needed for "Reports about me"). Never blocks startup.
    try {
      const fixed = await backfillReportTargets();
      if (fixed)
        console.log(
          `🔗 Linked ${fixed} older report(s) to the reported account`,
        );
    } catch (err) {
      console.error("[reports] backfill skipped:", err.message);
    }
    // Give older open reports their review deadline. Never blocks startup.
    try {
      const dated = await backfillReportDueDates();
      if (dated)
        console.log(
          `⏱️  Set a review deadline on ${dated} older open report(s)`,
        );
    } catch (err) {
      console.error("[reports] deadline backfill skipped:", err.message);
    }
    startLocationCleanup();
    // Scheduled announcements + JARVIS telemetry retention. Returns null in tests / when disabled.
    const scheduler = startScheduler();
    registerBackgroundJobHandlers();
    const jobWorker =
      process.env.JOB_QUEUE_EMBEDDED === "false" ? null : startJobWorker();
    const server = app.listen(env.port, () => {
      console.log(`🚀 Server running on http://localhost:${env.port}`);
      logActiveServices({
        scheduler: Boolean(scheduler),
        jobWorker: Boolean(jobWorker),
      });
    });
    const io = attachTrackingSocket(server);

    // Cut off clients that send their request too slowly. These limit receiving a request, not the
    // response, so the notification stream stays open. keepAlive outlasts a typical proxy's 60 s.
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    server.requestTimeout = 120_000;

    // Render sends SIGTERM on every deploy: stop taking requests, then close the database.
    const shutdown = (signal) => {
      console.log(`${signal} received, shutting down`);
      io.close();
      server.close(() =>
        Promise.allSettled([
          Promise.resolve(scheduler?.stop()),
          Promise.resolve(jobWorker?.stop()),
          flushSpans(),
        ])
          .then(() => closeRedis())
          .then(() => mongoose.connection.close())
          .finally(() => process.exit(0)),
      );
      setTimeout(() => process.exit(1), 10_000).unref();
    };
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  })
  .catch((err) => {
    console.error("❌ MongoDB error:", err);
    process.exit(1);
  });
