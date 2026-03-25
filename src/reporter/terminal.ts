import chalk from "chalk";
import Table from "cli-table3";
import type { LintSummary } from "../types.js";

function colorScore(score: number): string {
  if (score >= 90) {
    return chalk.green(score.toFixed(1));
  }

  if (score >= 80) {
    return chalk.yellow(score.toFixed(1));
  }

  return chalk.red(score.toFixed(1));
}

function colorSeverity(severity: string): string {
  if (severity === "error") {
    return chalk.red(severity);
  }

  if (severity === "warning") {
    return chalk.yellow(severity);
  }

  return chalk.blue(severity);
}

export function renderPrettyReport(summary: LintSummary): string {
  const lines: string[] = [];
  lines.push(chalk.bold("DocForge Lint Report"));
  lines.push(`Score: ${colorScore(summary.aggregateScore)} / 100 (threshold ${summary.threshold})`);
  lines.push(`Pages: ${summary.stats.pages}  Words: ${summary.stats.words}`);

  if (summary.warnings.length > 0) {
    lines.push("");
    lines.push(chalk.yellow("Warnings"));
    for (const warning of summary.warnings) {
      lines.push(`- ${warning}`);
    }
  }

  const fileTable = new Table({
    head: ["File", "Topic", "Words", "Findings", "Score"]
  });

  for (const file of summary.files) {
    fileTable.push([
      file.relativePath,
      file.topicType ?? "-",
      String(file.wordCount),
      String(file.findings.length),
      colorScore(file.score)
    ]);
  }

  lines.push("");
  lines.push(fileTable.toString());

  const allFindings = summary.files.flatMap((file) => file.findings);
  if (allFindings.length > 0) {
    lines.push("");
    lines.push(chalk.bold("Findings"));
    for (const finding of allFindings) {
      lines.push(
        `${colorSeverity(finding.severity)} ${finding.relativePath}:${finding.line}:${finding.column} ${finding.ruleId} ${finding.message}`
      );
    }
  }

  return lines.join("\n");
}

export function renderStats(summary: LintSummary): string {
  const topicTable = new Table({
    head: ["Topic Type", "Pages"]
  });

  const topics = Object.entries(summary.stats.topicTypes);
  if (topics.length === 0) {
    topicTable.push(["-", "0"]);
  } else {
    for (const [topic, count] of topics) {
      topicTable.push([topic, String(count)]);
    }
  }

  const severityTable = new Table({
    head: ["Severity", "Count"]
  });
  severityTable.push(["error", String(summary.stats.findingsBySeverity.error)]);
  severityTable.push(["warning", String(summary.stats.findingsBySeverity.warning)]);
  severityTable.push(["info", String(summary.stats.findingsBySeverity.info)]);

  return [
    chalk.bold("DocForge Project Stats"),
    `Pages: ${summary.stats.pages}`,
    `Words: ${summary.stats.words}`,
    `Aggregate score: ${colorScore(summary.aggregateScore)}`,
    "",
    topicTable.toString(),
    "",
    severityTable.toString()
  ].join("\n");
}