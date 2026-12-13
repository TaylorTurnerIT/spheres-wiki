#!/usr/bin/env node
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

function spawnCommand(command) {
  return new Promise((resolve) => {
    const start = performance.now();
    const child = spawn(command, {
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdoutChunks = [];
    const stderrChunks = [];

    child.stdout?.on("data", (chunk) => stdoutChunks.push(chunk));
    child.stderr?.on("data", (chunk) => stderrChunks.push(chunk));

    child.on("error", (err) => {
      resolve({
        command,
        code: 1,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: `${Buffer.concat(stderrChunks).toString("utf8")}${err.message}\n`,
        durationMs: performance.now() - start,
      });
    });

    child.on("close", (code) => {
      resolve({
        command,
        code: code ?? 1,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        durationMs: performance.now() - start,
      });
    });
  });
}

function printCommandResult(result) {
  const seconds = (result.durationMs / 1000).toFixed(2);
  const status = result.code === 0 ? "PASS" : `FAIL (${result.code})`;
  console.log(`\n=== [${status}] ${result.command} (${seconds}s) ===`);
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
}

/**
 * Run commands concurrently, buffering output per command and reporting each
 * command cleanly once it completes.
 */
export async function runCommandsInParallel(
  commands,
  runner = spawnCommand,
  onResult = printCommandResult,
) {
  const results = await Promise.all(
    commands.map(async (command) => {
      const start = performance.now();
      const raw = await runner(command);
      const normalized = {
        command,
        code: raw.code ?? 1,
        stdout: raw.stdout ?? "",
        stderr: raw.stderr ?? "",
        durationMs: raw.durationMs ?? performance.now() - start,
      };
      onResult(normalized);
      return normalized;
    }),
  );

  return {
    ok: results.every((result) => result.code === 0),
    results,
  };
}

async function main() {
  const commands = process.argv.slice(2);
  if (commands.length === 0) {
    console.error("Usage: node scripts/run-parallel.mjs <cmd1> [cmd2 ...]");
    return 1;
  }
  const { ok } = await runCommandsInParallel(commands);
  return ok ? 0 : 1;
}

const __filename = fileURLToPath(import.meta.url);
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  main().then((code) => process.exit(code));
}
