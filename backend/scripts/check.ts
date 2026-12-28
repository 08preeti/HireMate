import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFile);
const root = path.resolve(currentDirectory, "..");

const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
const result = spawnSync(process.execPath, [tsc, "-p", root], { stdio: "inherit" });

if (result.status !== 0) {
  console.error("TypeScript checks failed.");
  process.exit(1);
}

console.log("All TypeScript files passed type checks.");
