import chalk from "chalk";
import Table from "cli-table3";
import type { FileLintResult, LintSummary } from "../types.js";

function colorScore(score: number): string {
  if (score >= 90) return chalk.green(score.toFixed(1));
  if (score >= 80) return chalk.yellow(score.toFixed(1));
  return chalk.red(score.toFixed(1));
}

function colorSeverity(severity: string): string {
  if (severity === "error") return chalk.red("error");
  if (severity === "warning") return chalk.yellow("warning");
  return chalk.blue("suggestion");
}

export function renderPrettyReport(summary: LintSummary): string {
  const lines: string[] = [];

  lines.push(chalk.bold.cyan("dochealth lint report"));
  lines.push("─".repeat(50));
  lines.push(
    `Score  : ${colorScore(summary.aggregateScore)} / 100  (threshold ${summary.threshold})`
  );
  lines.push(`Status : ${summary.passed ? chalk.green("PASS") : chalk.red("FAIL")}`);
  lines.push(`Files  : ${summary.stats.totalFiles}   Words: ${summary.stats.totalWords}`);

  if (summary.usedDefaultConfig) {
    lines.push(chalk.dim("Config : using built-in defaults (no .dochealth.yml found)"));
  } else if (summary.configPath) {
    lines.push(chalk.dim(`Config : ${summary.configPath}`));
  }

  if (summary.warnings.length > 0) {
    lines.push("");
    for (const w of summary.warnings) {
      lines.push(chalk.yellow(`⚠  ${w}`));
    }
  }

  // Per-file table
  lines.push("");
  const fileTable = new Table({
    head: [chalk.bold("File"), chalk.bold("Type"), chalk.bold("Words"), chalk.bold("Issues"), chalk.bold("Score")],
    colWidths: [40, 12, 8, 8, 8]
  });

  for (const file of summary.files) {
    fileTable.push([
      file.relativePath.length > 38 ? "…" + file.relativePath.slice(-37) : file.relativePath,
      file.topicType ?? "-",
      String(file.wordCount),
      String(file.findings.length),
      colorScore(file.score)
    ]);
  }
  lines.push(fileTable.toString());

  // Findings list
  const allFindings = summary.files.flatMap((f) => f.findings);
  if (allFindings.length > 0) {
    lines.push("");
    lines.push(chalk.bold("Findings"));
    lines.push("─".repeat(50));
    for (const finding of allFindings) {
      const loc = `${finding.relativePath}:${finding.line}:${finding.column}`;
      lines.push(
        `${colorSeverity(finding.severity).padEnd(18)} ${chalk.dim(loc)}  [${finding.ruleId}]`
      );
      lines.push(`  ${finding.message}`);
      if (finding.suggestion) {
        lines.push(chalk.dim(`  → ${finding.suggestion}`));
      }
    }
  }

  lines.push("");
  lines.push(
    summary.passed
      ? chalk.green(`✓ Score ${summary.aggregateScore.toFixed(1)} meets threshold ${summary.threshold}`)
      : chalk.red(`✗ Score ${summary.aggregateScore.toFixed(1)} is below threshold ${summary.threshold}`)
  );

  return lines.join("\n");
}

export function renderScoreSummary(summary: LintSummary): string {
  const lines: string[] = [];
  lines.push(chalk.bold("dochealth score"));
  lines.push("─".repeat(30));
  lines.push(`Score     : ${colorScore(summary.aggregateScore)} / 100`);
  lines.push(`Threshold : ${summary.threshold}`);
  lines.push(`Files     : ${summary.stats.totalFiles}`);
  lines.push(
    `Status    : ${summary.passed ? chalk.green("PASS") : chalk.red("FAIL")}`
  );
  return lines.join("\n");
}

export function renderStats(summary: LintSummary): string {
  const lines: string[] = [];
  lines.push(chalk.bold.cyan("dochealth stats"));
  lines.push("─".repeat(50));
  lines.push(`Total files  : ${summary.stats.totalFiles}`);
  lines.push(`Total words  : ${summary.stats.totalWords}`);
  lines.push(`Average score: ${colorScore(summary.aggregateScore)}`);
  lines.push("");

  // Files by topic_type
  const topicTable = new Table({ head: [chalk.bold("Topic Type"), chalk.bold("Files")] });
  const topics = Object.entries(summary.stats.filesByTopicType);
  if (topics.length === 0) {
    topicTable.push(["(no topic_type set)", String(summary.stats.totalFiles)]);
  } else {
    for (const [topic, count] of Object.entries(summary.stats.filesByTopicType)) {
      topicTable.push([topic, String(count)]);
    }
  }
  lines.push(topicTable.toString());
  lines.push("");

  // Top violated rules
  if (summary.stats.topViolatedRules.length > 0) {
    lines.push(chalk.bold("Top violated rules"));
    const ruleTable = new Table({ head: [chalk.bold("Rule"), chalk.bold("Count")] });
    for (const { ruleId, count } of summary.stats.topViolatedRules) {
      ruleTable.push([ruleId, String(count)]);
    }
    lines.push(ruleTable.toString());
    lines.push("");
  }

  // Lowest scoring files
  if (summary.stats.lowestScoringFiles.length > 0) {
    lines.push(chalk.bold("Lowest scoring files"));
    const lowTable = new Table({
      head: [chalk.bold("File"), chalk.bold("Score"), chalk.bold("Issues")]
    });
    for (const file of summary.stats.lowestScoringFiles) {
      lowTable.push([
        file.relativePath.length > 45 ? "…" + file.relativePath.slice(-44) : file.relativePath,
        colorScore(file.score),
        String(file.findings.length)
      ]);
    }
    lines.push(lowTable.toString());
    lines.push("");
  }

  // Severity breakdown
  const sevTable = new Table({ head: [chalk.bold("Severity"), chalk.bold("Count")] });
  sevTable.push(["error", String(summary.stats.findingsBySeverity.error)]);
  sevTable.push(["warning", String(summary.stats.findingsBySeverity.warning)]);
  sevTable.push(["suggestion", String(summary.stats.findingsBySeverity.suggestion)]);
  lines.push(sevTable.toString());

  return lines.join("\n");
}
