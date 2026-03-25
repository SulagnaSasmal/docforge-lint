import path from "node:path";
import { spawnSync } from "node:child_process";
import type { Finding } from "../types.js";

interface ValeAlert {
  Check?: string;
  Message?: string;
  Severity?: string;
  Line?: number;
  Span?: number;
  StartColumn?: number;
}

export interface ValeRunResult {
  findings: Finding[];
  warnings: string[];
  skipped: boolean;
}

function normalizeSeverity(value?: string): "error" | "warning" | "info" {
  if (!value) {
    return "warning";
  }

  const lowered = value.toLowerCase();
  if (lowered === "error") {
    return "error";
  }

  if (lowered === "suggestion" || lowered === "info") {
    return "info";
  }

  return "warning";
}

export function runVale(files: string[], cwd: string, fix: boolean): ValeRunResult {
  if (files.length === 0) {
    return { findings: [], warnings: [], skipped: false };
  }

  const args = ["--output=JSON", ...files.map((filePath) => path.relative(cwd, filePath))];
  if (fix) {
    args.unshift("--fix");
  }

  const result = spawnSync("vale", args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32"
  });

  if (result.error && (result.error as NodeJS.ErrnoException).code === "ENOENT") {
    return {
      findings: [],
      warnings: ["Vale is not installed. Skipping Vale checks and running custom rules only."],
      skipped: true
    };
  }

  const stdout = result.stdout?.trim();
  if (!stdout) {
    return {
      findings: [],
      warnings: result.stderr ? [result.stderr.trim()] : [],
      skipped: false
    };
  }

  try {
    const parsed = JSON.parse(stdout) as Record<string, ValeAlert[]>;
    const findings = Object.entries(parsed).flatMap(([relativeFilePath, alerts]) => {
      const absolutePath = path.resolve(cwd, relativeFilePath);
      const normalizedRelativePath = path.relative(cwd, absolutePath);
      return alerts.map((alert) => ({
        ruleId: alert.Check ?? "vale/unknown",
        message: alert.Message ?? "Vale reported a style issue.",
        severity: normalizeSeverity(alert.Severity),
        filePath: absolutePath,
        relativePath: normalizedRelativePath,
        line: alert.Line ?? 1,
        column: alert.StartColumn ?? 1,
        source: "vale" as const
      }));
    });

    const warnings = result.stderr?.trim() ? [result.stderr.trim()] : [];
    return { findings, warnings, skipped: false };
  } catch {
    return {
      findings: [],
      warnings: ["Vale returned output that could not be parsed. Skipping Vale findings."],
      skipped: false
    };
  }
}