import path from "node:path";
import type { Finding, Severity } from "../../types.js";
import type { ValeRunResult } from "./runner.js";

interface ValeAlert {
  Check?: string;
  Message?: string;
  Severity?: string;
  Line?: number;
  StartColumn?: number;
}

function normalizeSeverity(value?: string): Severity {
  if (!value) return "warning";
  const lower = value.toLowerCase();
  if (lower === "error") return "error";
  if (lower === "suggestion") return "suggestion";
  return "warning";
}

export function parseValeOutput(
  stdout: string,
  cwd: string,
  stderr?: string
): ValeRunResult {
  try {
    const parsed = JSON.parse(stdout) as Record<string, ValeAlert[]>;
    const findings: Finding[] = Object.entries(parsed).flatMap(([relPath, alerts]) => {
      const absolutePath = path.resolve(cwd, relPath);
      const normalizedRelPath = path.relative(cwd, absolutePath);
      return alerts.map((alert) => ({
        ruleId: alert.Check ?? "vale/unknown",
        message: alert.Message ?? "Vale reported a style issue.",
        severity: normalizeSeverity(alert.Severity),
        filePath: absolutePath,
        relativePath: normalizedRelPath,
        line: alert.Line ?? 1,
        column: alert.StartColumn ?? 1,
        source: "vale" as const
      }));
    });

    const warnings = stderr ? [stderr] : [];
    return { findings, warnings, skipped: false };
  } catch {
    return {
      findings: [],
      warnings: ["Vale returned output that could not be parsed. Skipping Vale findings."],
      skipped: true
    };
  }
}
