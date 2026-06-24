import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import type { RuntimePaths } from "../types.js";

export const DEFAULT_TWINNY_HOME = "~/.twinny";

export interface ResolveHomeOptions {
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
}

export function expandHomePath(input: string, homeDir = os.homedir()): string {
  if (input === "~") {
    return homeDir;
  }
  if (input.startsWith("~/")) {
    return path.join(homeDir, input.slice(2));
  }
  if (input.startsWith("~\\")) {
    return path.join(homeDir, input.slice(2));
  }
  return input;
}

export function resolveTwinnyHome(options: ResolveHomeOptions = {}): string {
  const env = options.env ?? process.env;
  const rawHome = env.TWINNY_HOME?.trim() || resolvePreferredTwinnyHome(env, options.homeDir) || DEFAULT_TWINNY_HOME;
  return path.resolve(expandHomePath(rawHome, options.homeDir));
}

export function createRuntimePaths(home = resolveTwinnyHome()): RuntimePaths {
  const resolvedHome = path.resolve(expandHomePath(home));
  const sqliteDir = path.join(resolvedHome, "sqlite");
  const runtimeDir = path.join(resolvedHome, "runtime");

  return {
    home: resolvedHome,
    configFile: path.join(resolvedHome, "config.toml"),
    authFile: path.join(resolvedHome, "auth.json"),
    homeRandomFile: path.join(runtimeDir, "home-random"),
    secretsFile: path.join(runtimeDir, "secrets.json"),
    sqliteDir,
    sqliteFile: path.join(sqliteDir, "twinny.db"),
    workspacesDir: path.join(resolvedHome, "workspaces"),
    runtimeDir,
    larkAssetsFile: path.join(runtimeDir, "lark-assets.json"),
    larkCliProfileFile: path.join(resolvedHome, "lark-cli-profile.json"),
    lockFile: path.join(runtimeDir, "twinny.lock"),
    statusFile: path.join(runtimeDir, "status.json"),
    logsDir: resolveLogsDir()
  };
}

function resolveLogsDir(): string {
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Logs", "twinny");
  }
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA?.trim() || path.join(os.homedir(), "AppData", "Local"), "Twinny", "logs");
  }
  return path.join(process.env.XDG_STATE_HOME?.trim() || path.join(os.homedir(), ".local", "state"), "twinny", "logs");
}

export function resolveBundledLogoPath(): string {
  return fileURLToPath(new URL("../../configs/logo.png", import.meta.url));
}

export function resolveBundledBannerPath(): string {
  return fileURLToPath(new URL("../../configs/banner.png", import.meta.url));
}

function resolvePreferredTwinnyHome(env: NodeJS.ProcessEnv, homeDir = os.homedir()): string | undefined {
  const candidates = [
    DEFAULT_TWINNY_HOME,
    "~/.twinny-trae",
    "~/.twinny-trae-4",
    "~/.twinny-trae-3"
  ]
    .map((value) => path.resolve(expandHomePath(value, homeDir)))
    .filter((value, index, list) => list.indexOf(value) === index);

  const existing = candidates
    .map((candidate) => ({ candidate, score: twinnyHomeScore(candidate) }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || right.candidate.localeCompare(left.candidate));

  if (existing.length > 0) {
    return existing[0].candidate;
  }

  const workspaceHome = path.join(path.resolve(homeDir, ".."), path.basename(homeDir));
  if (workspaceHome !== homeDir) {
    const workspaceCandidate = path.join(workspaceHome, ".twinny-trae-4");
    if (twinnyHomeScore(workspaceCandidate) > 0) {
      return workspaceCandidate;
    }
  }

  if (env.HOME && env.HOME !== homeDir) {
    const envCandidate = path.join(path.resolve(env.HOME), ".twinny-trae-4");
    if (twinnyHomeScore(envCandidate) > 0) {
      return envCandidate;
    }
  }

  return undefined;
}

function twinnyHomeScore(home: string): number {
  let score = 0;
  if (fs.existsSync(path.join(home, "config.toml"))) {
    score += 4;
  }
  if (fs.existsSync(path.join(home, "auth.json"))) {
    score += 3;
  }
  if (fs.existsSync(path.join(home, "runtime", "status.json"))) {
    score += 2;
  }
  if (fs.existsSync(path.join(home, "runtime", "twinny.lock"))) {
    score += 1;
  }
  return score;
}
