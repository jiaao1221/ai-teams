// This file is intentionally plain JS and loaded at runtime via require() with
// turbopackIgnore so Turbopack never statically traces the fork() call or the
// worker path resolution.
const { fork } = require("child_process");
const path = require("path");
const fs = require("fs");

/**
 * Parse a simple .env file into key-value pairs
 */
function loadEnvFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, "utf-8");
    const env = {};
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();
      if (value) env[key] = value;
    }
    return env;
  } catch { return {}; }
}

/**
 * @param {string | undefined} workerPathOverride
 * @param {object} env
 * @returns {import("child_process").ChildProcess}
 */
function spawnWorker(workerPathOverride, env) {
  const workerPath = workerPathOverride ?? path.join(process.cwd(), "src/lib/agents/worker.ts");
  // Load .env.local so the worker gets API keys that Next.js loaded via its own mechanism
  const dotEnv = loadEnvFile(path.join(process.cwd(), ".env.local"));
  // Merge: dotEnv provides defaults, env overrides — but skip empty string overrides
  const mergedEnv = { ...env };
  for (const [key, value] of Object.entries(dotEnv)) {
    if (!mergedEnv[key]) mergedEnv[key] = value;
  }
  // Use tsx to execute TypeScript worker files directly
  const tsxPath = path.join(process.cwd(), "node_modules/.bin/tsx");
  return fork(workerPath, [], {
    stdio: ["pipe", "pipe", "pipe", "ipc"],
    env: mergedEnv,
    execPath: tsxPath,
  });
}

module.exports = { spawnWorker };
