import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { execa } from "execa";
import { readConfigStatus } from "../config/index.js";
import { readTwinnyLockMetadata } from "../lock/index.js";
import { waitForRuntimeLockRelease } from "./lock.js";

export interface ManualServiceCommandOptions {
  home?: string;
  env?: NodeJS.ProcessEnv;
}

interface ManualServiceRuntime {
  home: string;
  logsDir: string;
  statusFile: string;
  lockFile: string;
  logFile: string;
}

export function manualServiceUnavailableMessage(): string {
  return [
    "Twinny managed service is not available in this WSL2 environment because systemd user services are not enabled.",
    "Twinny will use a detached foreground runner instead of a systemd user service."
  ].join(" ");
}

export async function installManualService(options: ManualServiceCommandOptions = {}): Promise<void> {
  const runtime = await resolveManualServiceRuntime(options);
  await fsp.mkdir(runtime.logsDir, { recursive: true });
  console.log(`${manualServiceUnavailableMessage()} Logs: ${runtime.logFile}`);
}

export async function uninstallManualService(options: ManualServiceCommandOptions = {}): Promise<void> {
  await stopManualService(options, { quiet: true });
  console.log("Removed Twinny detached foreground runner state for this environment.");
}

export async function startManualService(options: ManualServiceCommandOptions = {}): Promise<void> {
  const runtime = await resolveManualServiceRuntime(options);
  const running = await readRunningPid(runtime);
  if (running) {
    console.log(`Twinny detached foreground runner is already running (pid ${running}).`);
    return;
  }

  await cleanupStaleRuntimeArtifacts(runtime);
  await fsp.mkdir(runtime.logsDir, { recursive: true });
  if (!fs.existsSync(runtime.logFile)) {
    await fsp.writeFile(runtime.logFile, "", "utf8");
  }

  const logFd = fs.openSync(runtime.logFile, "a");
  try {
    const child = spawn(resolveManualCommand(), resolveManualArgs(), {
      cwd: runtime.home,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: {
        ...process.env,
        ...options.env,
        TWINNY_HOME: runtime.home
      }
    });
    child.unref();
    console.log(`Started Twinny detached foreground runner (pid ${child.pid ?? "unknown"}). Logs: ${runtime.logFile}`);
  } finally {
    fs.closeSync(logFd);
  }
}

export async function stopManualService(
  options: ManualServiceCommandOptions = {},
  internalOptions: { quiet?: boolean } = {}
): Promise<void> {
  const runtime = await resolveManualServiceRuntime(options);
  const pid = await readRunningPid(runtime);
  if (!pid) {
    await cleanupStaleRuntimeArtifacts(runtime);
    if (!internalOptions.quiet) {
      console.log("Twinny detached foreground runner is not running.");
    }
    return;
  }

  process.kill(pid, "SIGTERM");
  await waitForRuntimeLockRelease({ home: runtime.home });
  await cleanupStaleRuntimeArtifacts(runtime);
  if (!internalOptions.quiet) {
    console.log(`Stopped Twinny detached foreground runner (pid ${pid}).`);
  }
}

export async function restartManualService(options: ManualServiceCommandOptions = {}): Promise<void> {
  await stopManualService(options, { quiet: true });
  await startManualService(options);
}

export async function statusManualService(options: ManualServiceCommandOptions = {}): Promise<void> {
  const runtime = await resolveManualServiceRuntime(options);
  const pid = await readRunningPid(runtime);
  if (!pid) {
    await cleanupStaleRuntimeArtifacts(runtime);
    console.log(`${manualServiceUnavailableMessage()} Twinny detached foreground runner is not running. Logs: ${runtime.logFile}`);
    return;
  }

  const status = await readStatusFile(runtime.statusFile);
  console.log(
    [
      manualServiceUnavailableMessage(),
      `Twinny detached foreground runner is running (pid ${pid}).`,
      status ? `ready=${String(status.ready)} updatedAt=${String(status.updatedAt ?? "")}` : "status=unknown",
      `Logs: ${runtime.logFile}`
    ].join(" ")
  );
}

export async function tailManualServiceLogs(options: ManualServiceCommandOptions = {}): Promise<void> {
  const runtime = await resolveManualServiceRuntime(options);
  await fsp.mkdir(runtime.logsDir, { recursive: true });
  if (!fs.existsSync(runtime.logFile)) {
    await fsp.writeFile(runtime.logFile, "", "utf8");
  }
  await execa("tail", ["-n", "80", "-f", runtime.logFile], { stdio: "inherit" });
}

async function resolveManualServiceRuntime(options: ManualServiceCommandOptions = {}): Promise<ManualServiceRuntime> {
  const status = await readConfigStatus({ home: options.home });
  if (!status.complete || !status.config) {
    throw new Error(`Twinny home is not configured. Issues: ${status.issues.join("; ")}`);
  }
  return {
    home: status.paths.home,
    logsDir: status.paths.logsDir,
    statusFile: status.paths.statusFile,
    lockFile: status.paths.lockFile,
    logFile: path.join(status.paths.logsDir, "twinny-run.out")
  };
}

async function readRunningPid(runtime: ManualServiceRuntime): Promise<number | undefined> {
  const status = await readStatusFile(runtime.statusFile);
  if (typeof status?.pid === "number" && isPidRunning(status.pid)) {
    return status.pid;
  }

  const lockMetadata = await readTwinnyLockMetadata({ lockFile: runtime.lockFile }, { stale: 30_000 });
  if (typeof lockMetadata?.pid === "number" && isPidRunning(lockMetadata.pid)) {
    return lockMetadata.pid;
  }
  return undefined;
}

async function readStatusFile(statusFile: string): Promise<Record<string, unknown> | undefined> {
  try {
    const raw = await fsp.readFile(statusFile, "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parsed;
  } catch (error) {
    if (isNodeError(error, "ENOENT")) {
      return undefined;
    }
    throw error;
  }
}

async function cleanupStaleRuntimeArtifacts(runtime: ManualServiceRuntime): Promise<void> {
  if (await readRunningPid(runtime)) {
    return;
  }
  await Promise.all([
    fsp.rm(`${runtime.lockFile}.lock`, { recursive: true, force: true }),
    fsp.rm(runtime.statusFile, { force: true })
  ]);
}

function resolveManualCommand(): string {
  return process.execPath;
}

function resolveManualArgs(): string[] {
  const entrypoint = process.argv[1];
  if (!entrypoint) {
    throw new Error("Unable to determine Twinny CLI entrypoint for detached foreground runner.");
  }
  return [entrypoint, "run"];
}

function isPidRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error.code === "ESRCH" || error.code === "EPERM")) {
      return error.code === "EPERM";
    }
    throw error;
  }
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === code);
}
