import readline from "node:readline";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import { resolveDbName } from "../src/config/db.js";
import { provisionSuperAdmin } from "../src/services/adminProvisioningService.js";
import { HttpError } from "../src/utils/httpError.js";

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl: any = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    rl.stdoutMuted = false;
    const original = rl._writeToOutput?.bind(rl);
    rl._writeToOutput = (text) => {
      if (!rl.stdoutMuted) (original ?? ((t) => rl.output.write(t)))(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    rl.stdoutMuted = hidden;
  });
}

async function readCredentials() {
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  let name = process.env.SUPER_ADMIN_NAME?.trim();
  let email = process.env.SUPER_ADMIN_EMAIL?.trim();
  let password = process.env.SUPER_ADMIN_PASSWORD;

  if ((!name || !email || !password) && !interactive)
    throw new Error(
      "No terminal available. Set SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD, or run this in an interactive terminal.",
    );

  if (!name) name = ((await ask("Super Admin name: ")) as any).trim();
  if (!email) email = ((await ask("Super Admin email: ")) as any).trim();
  if (!password) {
    password = (await ask(
      "Password (min 12 chars, mixed case, number, symbol): ",
      { hidden: true },
    ) as any);
    const confirm = await ask("Confirm password: ", { hidden: true });
    if (password !== confirm) throw new Error("Passwords do not match.");
  }
  return { name, email, password };
}

async function main() {
  const credentials = await readCredentials();

  const dbName = resolveDbName();
  await mongoose.connect(env.mongoUri, {
    dbName,
    serverSelectionTimeoutMS: 8000,
  });

  const admin = await provisionSuperAdmin(credentials);

  console.log("✅ Super Admin created.");
  console.log(`   Name:  ${admin.name}`);
  console.log(`   Email: ${admin.email}`);
  console.log(
    "   Next:  sign in at /admin/login — you will be asked to set up MFA (required).",
  );
  if (process.env.SUPER_ADMIN_PASSWORD)
    console.log(
      "   Tip:   remove SUPER_ADMIN_PASSWORD from your environment now.",
    );
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    const message =
      err instanceof HttpError
        ? err.message
        : err?.name?.startsWith("Mongo")
          ? `Could not reach MongoDB (${err.name}). Check MONGODB_URI.`
          : err?.message || "Unknown error";
    console.error(`❌ Super Admin was NOT created: ${message}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
