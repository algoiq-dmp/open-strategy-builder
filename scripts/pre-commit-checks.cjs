#!/usr/bin/env node
/**
 * Cross-platform pre-commit typecheck hook.
 *
 * Replaces the previous root `lint-staged` shell commands (`cd frontend && ...`)
 * which fail under Windows hook environments. Runs `tsc --noEmit` through the
 * local TypeScript binary with `node` directly (no shell), only for the side
 * whose source files are staged. Pass `--all` to check both sides.
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");

function stagedFiles() {
  const res = spawnSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], {
    cwd: root,
    encoding: "utf8",
  });
  if (res.status !== 0) {
    process.stderr.write(res.stderr || "pre-commit: could not read staged files\n");
    process.exit(1);
  }
  return (res.stdout || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function runTypecheck(side) {
  const tsc = path.join(root, side, "node_modules", "typescript", "bin", "tsc");
  if (!fs.existsSync(tsc)) {
    process.stderr.write(`pre-commit: ${side}/node_modules/typescript is not installed; run npm install\n`);
    return 1;
  }
  process.stdout.write(`pre-commit: ${side} tsc --noEmit\n`);
  const res = spawnSync(process.execPath, [tsc, "--noEmit"], {
    cwd: path.join(root, side),
    stdio: "inherit",
  });
  return res.status ?? 1;
}

const all = process.argv.includes("--all");
const files = all ? [] : stagedFiles();
const checkFrontend = all || files.some((f) => /^frontend\/src\/.*\.(ts|tsx)$/.test(f));
const checkBackend = all || files.some((f) => /^backend\/src\/.*\.ts$/.test(f));

let failed = false;
if (checkFrontend && runTypecheck("frontend") !== 0) failed = true;
if (checkBackend && runTypecheck("backend") !== 0) failed = true;
process.exit(failed ? 1 : 0);
