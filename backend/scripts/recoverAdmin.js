// Super Admin password recovery - operator side.
//
//   cd backend
//   npm run admin:recover                  # issue a single-use recovery token for the Super Admin
//   npm run admin:recover -- --cancel      # invalidate any outstanding token
//   npm run admin:recover -- --yes         # skip the confirmation question (non-interactive use)
//
// Running this requires shell access to the server, which is the proof of ownership. The token is
// printed ONCE, expires in 15 minutes and is stored only as a hash. The Super Admin then opens
// /admin/recover, enters their email, this token, a new password and (when MFA is on) a current
// authenticator code or a recovery code. MFA is never disabled or bypassed and every existing
// session is signed out. Use `npm run admin:unlock` instead when the account is merely locked.
import readline from "node:readline";
import os from "node:os";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import { resolveDbName } from "../src/config/db.js";
import {
  RECOVERY_TTL_MINUTES,
  cancelRecoveryToken,
  issueRecoveryToken,
} from "../src/services/adminRecoveryService.js";

const args = new Set(process.argv.slice(2));

function confirm(question) {
  if (args.has("--yes")) return Promise.resolve(true);
  if (!process.stdin.isTTY) {
    throw new Error("No terminal available. Re-run with --yes to confirm non-interactively.");
  }
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === "yes");
    });
  });
}

async function main() {
  await mongoose.connect(env.mongoUri, { dbName: resolveDbName(), serverSelectionTimeoutMS: 8000 });

  if (args.has("--cancel")) {
    const { cancelled } = await cancelRecoveryToken();
    console.log(cancelled ? "✅ The outstanding recovery token was cancelled." : "ℹ️  There was no outstanding recovery token.");
    return;
  }

  console.log("This issues a single-use recovery token for the Super Admin account.");
  console.log("Any previous unused token is replaced. MFA and sessions are NOT changed until the token is used.\n");
  if (!(await confirm('Type "yes" to continue: '))) {
    console.log("Cancelled. Nothing was changed.");
    return;
  }

  const { token, expiresAt, email, mfaEnabled } = await issueRecoveryToken({ host: os.hostname() });
  console.log(`\n✅ Recovery token for ${email}`);
  console.log("\n    " + token + "\n");
  console.log(`Valid for ${RECOVERY_TTL_MINUTES} minutes (until ${expiresAt.toISOString()}). It is shown only now and cannot be recovered.`);
  console.log("Give it to the Super Admin over a private channel, then they open  /admin/recover");
  console.log(
    mfaEnabled
      ? "They will also need a current authenticator code (or an unused recovery code): MFA stays enforced."
      : "This account has not finished MFA enrolment yet, so no code is asked; MFA enrolment is still required at the next sign-in.",
  );
  console.log("To cancel it early:  npm run admin:recover -- --cancel");
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`❌ ${err?.message || "Unknown error"}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
