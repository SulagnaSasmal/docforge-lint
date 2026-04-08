import type { LintSummary } from "../types.js";

function escapeGhValue(value: string): string {
  return value
    .replace(/%/g, "%25")
    .replace(/\r/g, "%0D")
    .replace(/\n/g, "%0A")
    .replace(/,/g, "%2C")
    .replace(/:/g, "%3A");
}

export function renderGitHubAnnotations(summary: LintSummary): string {
  const lines: string[] = [];

  for (const file of summary.files) {
    for (const finding of file.findings) {
      const level = finding.severity === "error" ? "error" : "warning";
      lines.push(
        `::${level} file=${escapeGhValue(finding.relativePath)},line=${finding.line},col=${finding.column},title=${escapeGhValue(finding.ruleId)}::${escapeGhValue(finding.message)}`
      );
    }
  }

  const status = summary.passed ? "passed" : "failed";
  lines.push(
    `::notice title=dochealth::Score ${summary.aggregateScore.toFixed(1)}/${summary.threshold} — ${status}`
  );

  return lines.join("\n");
}
