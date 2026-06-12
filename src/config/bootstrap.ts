import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execa } from "execa";
import type { RuntimePaths, TwinnyConfig } from "../types.js";
import { createRuntimePaths } from "./paths.js";
import { writeTwinnyAuthFile, writeTwinnyConfig, writeTwinnyHomeRandom } from "./loader.js";

export interface BootstrapTwinnyHomeOptions {
  overwriteConfig?: boolean;
  overwriteAuth?: boolean;
}

export interface BootstrapTwinnyHomeResult {
  paths: RuntimePaths;
  wroteConfig: boolean;
  wroteAuth: boolean;
  wroteHomeRandom: boolean;
}

export function generateTwinnyHomeRandom(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

export async function bootstrapTwinnyHome(
  config: TwinnyConfig,
  options: BootstrapTwinnyHomeOptions = {}
): Promise<BootstrapTwinnyHomeResult> {
  const paths = createRuntimePaths(config.home);
  await ensureTwinnyHomeDirectories(paths);

  let wroteHomeRandom = false;
  if (!(await pathExists(paths.homeRandomFile))) {
    await writeTwinnyHomeRandom(config.homeIdentity.random, paths.homeRandomFile);
    wroteHomeRandom = true;
  }

  let wroteAuth = false;
  if (options.overwriteAuth || !(await pathExists(paths.authFile))) {
    await writeTwinnyAuthFile(config.auth, paths.authFile);
    wroteAuth = true;
  }

  let wroteConfig = false;
  if (options.overwriteConfig || !(await pathExists(paths.configFile))) {
    await writeTwinnyConfig(config, paths.configFile);
    wroteConfig = true;
  }

  return {
    paths,
    wroteConfig,
    wroteAuth,
    wroteHomeRandom
  };
}

export async function ensureTwinnyHomeDirectories(paths: RuntimePaths): Promise<void> {
  // Some environments expose writable home paths that work in the shell but
  // intermittently fail with ENOENT through Node's fs.mkdir. Fall back to the
  // platform mkdir when that happens so installation can proceed.
  await ensureDirectory(paths.home);
  await ensureDirectory(paths.sqliteDir);
  await ensureDirectory(paths.workspacesDir);
  await ensureDirectory(paths.runtimeDir);
}

async function ensureDirectory(dirPath: string): Promise<void> {
  try {
    await fs.mkdir(dirPath, { recursive: true });
    return;
  } catch (error) {
    if (!isNodeError(error, "ENOENT")) {
      throw error;
    }
  }

  await execa("mkdir", ["-p", dirPath]);
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch (error) {
    if (isNodeError(error, "ENOENT")) {
      return false;
    }
    throw error;
  }
}

function isNodeError(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === code;
}
