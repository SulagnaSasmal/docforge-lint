import type { LintSummary } from "../types.js";

function escapeMessage(message: string): string {
  return message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A").replace(/,/g, "%2C");
}

export function renderGitHubAnnotations(summary: LintSummary): string {
  const lines: string[] = [];

  for (const file of summary.files) {
    for (const finding of file.findings) {
      lines.push(
        `::${finding.severity} file=${finding.relativePath},line=${finding.line},col=${finding.column},title=${finding.ruleId}::${escapeMessage(finding.message)}`
      );
    }
  }

  lines.push(`DocForge score=${summary.aggregateScore.toFixed(1)} threshold=${summary.threshold}`);
  return lines.join("\n");
}