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
  const workerPath = workerPathOverride ?? path.join(__dirname, "worker.js");
  return fork(workerPath, [], {
    stdio: ["pipe", "pipe", "pipe", "ipc"],
    env,
  });
}

module.exports = { spawnWorker };
