import chalk from "chalk";
import Table from "cli-table3";
import type { DriftReport, DriftResult } from "../types.js";

// ── Terminal (pretty) ─────────────────────────────────────────────────────────

function riskColor(level: string): string {
  if (level === "HIGH") return chalk.red(level);
  if (level === "MEDIUM") return chalk.yellow(level);
  return chalk.dim(level);
}

function formatDaysAgo(days: number): string {
  if (days === 999) return chalk.dim("unknown");
  if (days === 0) return chalk.green("today");
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

export function renderDriftPretty(report: DriftReport): string {
  const lines: string[] = [];
  const since = report.since.length > 10 ? report.since.slice(0, 10) : report.since;

  lines.push(chalk.bold.cyan(`DRIFT REPORT (since ${since})`));
  lines.push("─".repeat(50));

  if (report.warnings.length > 0) {
    for (const w of report.warnings) {
      lines.push(chalk.yellow(`⚠  ${w}`));
    }
    lines.push("");
  }

  if (report.results.length === 0) {
    lines.push(chalk.green("✓ No drift detected — all docs are up to date."));
  } else {
    for (const r of report.results) {
      renderDriftResultPretty(r, lines);
    }
  }

  lines.push("");
  const { high, medium, low } = report.summary;
  const parts: string[] = [];
  if (high > 0) parts.push(chalk.red(`${high} HIGH`));
  if (medium > 0) parts.push(chalk.yellow(`${medium} MEDIUM`));
  if (low > 0) parts.push(chalk.dim(`${low} LOW`));

  lines.push(
    report.summary.total === 0
      ? chalk.green("Summary: 0 drift risks")
      : `Summary: ${parts.join(", ")} drift risk${report.summary.total !== 1 ? "s" : ""}`
  );

  return lines.join("\n");
}

function renderDriftResultPretty(r: DriftResult, lines: string[]): void {
  lines.push(
    `${riskColor(r.riskLevel).padEnd(18)} ${chalk.bold(r.docFile)}`
  );

  // Most recent code change info
  const latestFile = r.codeChanges[0];
  if (latestFile) {
    lines.push(
      `  ↳ ${latestFile.file} changed ${formatDaysAgo(r.daysSinceCodeChange)} ` +
        `(${r.commitCount} commit${r.commitCount !== 1 ? "s" : ""})`
    );
    for (const reason of r.reasons.slice(0, 3)) {
      lines.push(`  ↳ ${reason}`);
    }
  }

  const docAge =
    r.daysSinceDocUpdate === 999
      ? "never committed"
      : `${r.daysSinceDocUpdate} days ago`;
  lines.push(
    chalk.dim(
      `  ↳ Doc last updated: ${docAge}`
    )
  );
  lines.push("");
}

// ── JSON ──────────────────────────────────────────────────────────────────────

export function renderDriftJson(report: DriftReport): string {
  return JSON.stringify(report, null, 2);
}

// ── GitHub Actions annotations ────────────────────────────────────────────────

function escapeGhValue(value: string): string {
  return value
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A")
    .replace(/,/g, "%2C")
    .replace(/:/g, "%3A");
}

export function renderDriftGitHub(report: DriftReport): string {
  const lines: string[] = [];

  for (const r of report.results) {
    const level = r.riskLevel === "HIGH" ? "error" : "warning";
    const msg = `Drift risk: ${r.reasons.slice(0, 2).join("; ")}`;
    lines.push(
      `::${level} file=${escapeGhValue(r.docFile)},title=dochealth-drift-${r.riskLevel}::${escapeGhValue(msg)}`
    );
  }

  const { high, medium, low } = report.summary;
  if (report.summary.total === 0) {
    lines.push("::notice title=dochealth-drift::No drift detected");
  } else {
    lines.push(
      `::${high > 0 ? "error" : "warning"} title=dochealth-drift::` +
        escapeGhValue(`${high} HIGH, ${medium} MEDIUM, ${low} LOW drift risks since ${report.since.slice(0, 10)}`)
    );
  }

  return lines.join("\n");
}

// ── One-liner watch summary (used by the git hook) ────────────────────────────

export function renderDriftWatch(report: DriftReport): string {
  const { high, medium, low } = report.summary;
  if (report.summary.total === 0) return "[dochealth drift] ✓ No drift detected";
  const parts: string[] = [];
  if (high > 0) parts.push(`${high} HIGH`);
  if (medium > 0) parts.push(`${medium} MEDIUM`);
  if (low > 0) parts.push(`${low} LOW`);
  return `[dochealth drift] ${parts.join(", ")} — run 'dochealth drift check' for details`;
}
