import path from "node:path";
import { spawnSync } from "node:child_process";
import type { Finding } from "../../types.js";
import { parseValeOutput } from "./parser.js";

export interface ValeRunResult {
  findings: Finding[];
  warnings: string[];
  skipped: boolean;
}

function isValeAvailable(cwd: string): boolean {
  const result = spawnSync("vale", ["--version"], {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32"
  });
  return !result.error;
}

export function runVale(
  files: string[],
  cwd: string,
  fix: boolean
): ValeRunResult {
  if (files.length === 0) {
    return { findings: [], warnings: [], skipped: false };
  }

  if (!isValeAvailable(cwd)) {
    return {
      findings: [],
      warnings: ["Vale is not installed or not in PATH. Skipping Vale checks."],
      skipped: true
    };
  }

  const relativeFiles = files.map((f) => path.relative(cwd, f));
  const args = ["--output=JSON", ...relativeFiles];
  if (fix) args.unshift("--fix");

  const result = spawnSync("vale", args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
    maxBuffer: 10 * 1024 * 1024
  });

  if (result.error) {
    return {
      findings: [],
      warnings: [`Vale process error: ${(result.error as Error).message}`],
      skipped: true
    };
  }

  const stdout = result.stdout?.trim();
  if (!stdout) {
    const warnings = result.stderr?.trim() ? [result.stderr.trim()] : [];
    return { findings: [], warnings, skipped: false };
  }

  return parseValeOutput(stdout, cwd, result.stderr?.trim());
}
