// This file is intentionally plain JS and loaded at runtime via require() with
// turbopackIgnore so Turbopack never statically traces the fork() call or the
// worker path resolution.
const { fork } = require("child_process");
const path = require("path");

/**
 * @param {string | undefined} workerPathOverride
 * @param {object} env
 * @returns {import("child_process").ChildProcess}
 */
function spawnWorker(workerPathOverride, env) {
  const workerPath = workerPathOverride ?? path.join(process.cwd(), "src/lib/agents/worker.ts");
  // Use tsx to execute TypeScript worker files directly
  const tsxPath = path.join(process.cwd(), "node_modules/.bin/tsx");
  return fork(workerPath, [], {
    stdio: ["pipe", "pipe", "pipe", "ipc"],
    env,
    execPath: tsxPath,
  });
}

module.exports = { spawnWorker };
