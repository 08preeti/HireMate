import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";

const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || "./backups");
const KEEP_DAYS = Math.max(1, Number(process.env.BACKUP_RETENTION_DAYS || 14));

function pruneOldBackups(dir: string) {
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    try {
      const stat = fs.statSync(full);
      if (stat.mtimeMs < cutoff) {
        fs.rmSync(full, { recursive: true, force: true });
        console.log(`[backup] Pruned old backup: ${name}`);
      }
    } catch {
      // ignore
    }
  }
}

async function runFallbackExport(outFile: string) {
  await mongoose.connect(env.mongoUri);
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB database handle unavailable");
  const collections = await db.listCollections().toArray();
  const payload: Record<string, unknown[]> = {};
  for (const col of collections) {
    if (col.name.startsWith("system.")) continue;
    payload[col.name] = await db.collection(col.name).find({}).toArray();
  }
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
  fs.writeFileSync(outFile, gz);
  await mongoose.connection.close();
  console.log(`[backup] Exported ${Object.keys(payload).length} collections to ${outFile}`);
}

async function main() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const archive = path.join(BACKUP_DIR, `hiremate-${stamp}.archive.gz`);

  // Prefer mongodump when installed on the host/runner.
  const res = spawnSync(
    "mongodump",
    [`--uri=${env.mongoUri}`, `--archive=${archive}`, "--gzip"],
    { stdio: "inherit" },
  );

  if (res.status === 0) {
    console.log(`[backup] mongodump completed: ${archive}`);
  } else {
    const jsonGz = path.join(BACKUP_DIR, `hiremate-${stamp}.json.gz`);
    console.warn("[backup] mongodump unavailable or failed; using Mongoose JSON.gz export fallback.");
    await runFallbackExport(jsonGz);
  }
  pruneOldBackups(BACKUP_DIR);
}

main().catch((err) => {
  console.error("[backup] Failed:", err);
  process.exit(1);
});
