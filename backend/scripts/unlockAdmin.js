// Clears an admin account lockout (failed-attempt counter and lock timer).
//
//   cd backend
//   npm run admin:unlock                       # unlocks the Super Admin
//   ADMIN_EMAIL=staff@example.com npm run admin:unlock
//
// It changes nothing else: passwords, MFA and sessions are untouched.
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import { resolveDbName } from "../src/config/db.js";
import Admin from "../src/models/Admin.js";

async function main() {
  await mongoose.connect(env.mongoUri, { dbName: resolveDbName(), serverSelectionTimeoutMS: 8000 });

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const filter = email ? { email } : { accountType: "super_admin" };
  const admin = await Admin.findOne(filter).select("email lockedUntil failedLoginAttempts");
  if (!admin) throw new Error(email ? `No admin found with email ${email}.` : "No Super Admin exists yet.");

  const wasLocked = !!admin.lockedUntil && admin.lockedUntil.getTime() > Date.now();
  await Admin.updateOne(
    { _id: admin._id },
    { $set: { failedLoginAttempts: 0 }, $unset: { lockedUntil: "" } },
  );
  console.log(`✅ ${admin.email}: ${wasLocked ? "lockout cleared" : "no active lockout; failed-attempt counter reset"}.`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`❌ Not unlocked: ${err?.message || "Unknown error"}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
