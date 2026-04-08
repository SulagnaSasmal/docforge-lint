import type { LintSummary, OutputFormat } from "../types.js";
import { lintProject } from "../rules/engine.js";
import { renderStats } from "../reporter/terminal.js";
import { renderJson } from "../reporter/json.js";
import { renderGitHubAnnotations } from "../reporter/github-actions.js";
import { renderHtml } from "../reporter/html.js";

export interface StatsOptions {
  format: OutputFormat;
  threshold?: number;
  config?: string;
}

function formatStats(format: OutputFormat, summary: LintSummary): string {
  switch (format) {
    case "json": return renderJson(summary);
    case "github": return renderGitHubAnnotations(summary);
    case "html": return renderHtml(summary);
    default: return renderStats(summary);
  }
}

export async function runStatsCommand(
  targetPath: string | undefined,
  options: StatsOptions,
  cwd = process.cwd()
): Promise<{ summary: LintSummary; output: string }> {
  const summary = await lintProject({
    cwd,
    filePath: targetPath,
    fix: false,
    threshold: options.threshold,
    configPath: options.config
  });

  const output = formatStats(options.format, summary);
  return { summary, output };
}
