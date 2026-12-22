#!/usr/bin/env node
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_KILL_GRACE_MS = 2000;
const TIMEOUT_EXIT_CODE = 124;
const SIGNAL_EXIT_CODES = {
  SIGINT: 130,
  SIGTERM: 143,
};

function parsePositiveIntOption(name, raw) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid ${name}: "${raw}" (expected a positive integer).`);
  }
  return value;
}

function parseNonNegativeIntOption(name, raw) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(
      `Invalid ${name}: "${raw}" (expected a non-negative integer).`,
    );
  }
  return value;
}

function readFlagValue(argv, index, flagName) {
  const current = argv[index];
  if (current === flagName) {
    if (index + 1 >= argv.length) {
      throw new Error(`Missing value for ${flagName}.`);
    }
    return { value: argv[index + 1], nextIndex: index + 1 };
  }
  if (current.startsWith(`${flagName}=`)) {
    return { value: current.slice(flagName.length + 1), nextIndex: index };
  }
  return null;
}

/**
 * Parse optional `--concurrency`, `--timeout-ms`, and `--` separator before
 * command strings. Preserves existing usage when no flags are provided.
 */
export function parseRunParallelArgs(argv, env = process.env) {
  let concurrency = env.RUN_PARALLEL_CONCURRENCY
    ? parsePositiveIntOption(
        "RUN_PARALLEL_CONCURRENCY",
        env.RUN_PARALLEL_CONCURRENCY,
      )
    : 0;
  let timeoutMs = env.RUN_PARALLEL_TIMEOUT_MS
    ? parseNonNegativeIntOption(
        "RUN_PARALLEL_TIMEOUT_MS",
        env.RUN_PARALLEL_TIMEOUT_MS,
      )
    : 0;

  const commands = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      commands.push(...argv.slice(i + 1));
      break;
    }
    const concFlag = readFlagValue(argv, i, "--concurrency");
    if (concFlag) {
      concurrency = parsePositiveIntOption("--concurrency", concFlag.value);
      i = concFlag.nextIndex;
      continue;
    }
    const timeoutFlag = readFlagValue(argv, i, "--timeout-ms");
    if (timeoutFlag) {
      timeoutMs = parseNonNegativeIntOption("--timeout-ms", timeoutFlag.value);
      i = timeoutFlag.nextIndex;
      continue;
    }
    commands.push(...argv.slice(i));
    break;
  }

  return { commands, concurrency, timeoutMs };
}

function sendSignalToChild(child, signal) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform !== "win32" && typeof child.pid === "number") {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fall through to direct child.kill if group is already gone.
    }
  }
  try {
    child.kill(signal);
  } catch {
    // Child already exited.
  }
}

function terminateChild(child, signal, killGraceMs = DEFAULT_KILL_GRACE_MS) {
  sendSignalToChild(child, signal);
  const timer = setTimeout(() => {
    sendSignalToChild(child, "SIGKILL");
  }, killGraceMs);
  timer.unref?.();
  return timer;
}

function spawnCommand(command, options = {}) {
  const {
    timeoutMs = 0,
    killGraceMs = DEFAULT_KILL_GRACE_MS,
    signal = null,
    activeChildren = null,
  } = options;

  return new Promise((resolve) => {
    const start = performance.now();
    if (signal?.aborted) {
      resolve({
        command,
        code: SIGNAL_EXIT_CODES[signal.reason] ?? 130,
        stdout: "",
        stderr: "Skipped due to shutdown signal.\n",
        durationMs: 0,
      });
      return;
    }

    const child = spawn(command, {
      shell: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    activeChildren?.add(child);

    const stdoutChunks = [];
    const stderrChunks = [];
    let settled = false;
    let timedOut = false;
    let killTimer = null;
    let timeoutTimer = null;

    const cleanup = () => {
      activeChildren?.delete(child);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);
      if (signal && onAbort) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const finish = (code, extraStderr = "") => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        command,
        code,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: `${Buffer.concat(stderrChunks).toString("utf8")}${extraStderr}`,
        durationMs: performance.now() - start,
        timedOut,
      });
    };

    const onAbort = signal
      ? () => {
          const forwardSignal =
            typeof signal.reason === "string" &&
            signal.reason in SIGNAL_EXIT_CODES
              ? signal.reason
              : "SIGTERM";
          killTimer = terminateChild(child, forwardSignal, killGraceMs);
        }
      : null;

    if (signal && onAbort) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    if (timeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        timedOut = true;
        killTimer = terminateChild(child, "SIGTERM", killGraceMs);
      }, timeoutMs);
      timeoutTimer.unref?.();
    }

    child.stdout?.on("data", (chunk) => stdoutChunks.push(chunk));
    child.stderr?.on("data", (chunk) => stderrChunks.push(chunk));

    child.on("error", (err) => {
      finish(1, `${err.message}\n`);
    });

    child.on("close", (code, closeSignal) => {
      if (timedOut) {
        finish(TIMEOUT_EXIT_CODE, `Command timed out after ${timeoutMs}ms.\n`);
        return;
      }
      if (code === null && closeSignal) {
        finish(SIGNAL_EXIT_CODES[closeSignal] ?? 1);
        return;
      }
      finish(code ?? 1);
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
 * Run commands concurrently with optional concurrency limit, timeout, and
 * abort signal forwarding, buffering output per command.
 */
export async function runCommandsInParallel(
  commands,
  runner = spawnCommand,
  onResult = printCommandResult,
  options = {},
) {
  if (commands.length === 0) {
    return { ok: true, results: [] };
  }
  const requestedConcurrency = options.concurrency ?? 0;
  const workerCount =
    requestedConcurrency > 0
      ? Math.min(requestedConcurrency, commands.length)
      : commands.length;
  const results = new Array(commands.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < commands.length) {
      if (options.signal?.aborted) break;
      const currentIndex = nextIndex;
      nextIndex += 1;
      const command = commands[currentIndex];
      const start = performance.now();
      const raw = await runner(command, options);
      const normalized = {
        command,
        code: raw.code ?? 1,
        stdout: raw.stdout ?? "",
        stderr: raw.stderr ?? "",
        durationMs: raw.durationMs ?? performance.now() - start,
        ...(raw.timedOut ? { timedOut: true } : {}),
      };
      results[currentIndex] = normalized;
      onResult(normalized);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  const completed = results.filter(Boolean);
  const allRan = completed.length === commands.length;

  return {
    ok: allRan && completed.every((result) => result.code === 0),
    results: completed,
  };
}

function registerSignalForwarding(controller, activeChildren) {
  let receivedSignal = null;
  const handlers = new Map();

  for (const sig of ["SIGINT", "SIGTERM"]) {
    const handler = () => {
      if (!receivedSignal) {
        receivedSignal = sig;
        controller.abort(sig);
      }
      for (const child of activeChildren) {
        terminateChild(child, sig);
      }
    };
    handlers.set(sig, handler);
    process.on(sig, handler);
  }

  return {
    getSignal: () => receivedSignal,
    dispose: () => {
      for (const [sig, handler] of handlers) {
        process.off(sig, handler);
      }
    },
  };
}

async function main() {
  let parsed;
  try {
    parsed = parseRunParallelArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }
  if (parsed.commands.length === 0) {
    console.error(
      "Usage: node scripts/run-parallel.mjs [--concurrency N] [--timeout-ms MS] <cmd1> [cmd2 ...]",
    );
    return 1;
  }

  const controller = new AbortController();
  const activeChildren = new Set();
  const signals = registerSignalForwarding(controller, activeChildren);

  try {
    const { ok } = await runCommandsInParallel(
      parsed.commands,
      spawnCommand,
      printCommandResult,
      {
        concurrency: parsed.concurrency,
        timeoutMs: parsed.timeoutMs,
        signal: controller.signal,
        activeChildren,
      },
    );
    const interrupted = signals.getSignal();
    if (interrupted) {
      return SIGNAL_EXIT_CODES[interrupted] ?? 130;
    }
    return ok ? 0 : 1;
  } finally {
    signals.dispose();
  }
}

const __filename = fileURLToPath(import.meta.url);
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  main().then((code) => process.exit(code));
}
