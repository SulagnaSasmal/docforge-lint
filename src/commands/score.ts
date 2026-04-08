import type { LintSummary, OutputFormat } from "../types.js";
import { lintProject } from "../rules/engine.js";
import { renderScoreSummary } from "../reporter/terminal.js";
import { renderJson } from "../reporter/json.js";

export interface ScoreOptions {
  format: OutputFormat;
  threshold?: number;
  config?: string;
}

function formatScore(format: OutputFormat, summary: LintSummary): string {
  if (format === "json") return renderJson(summary);
  return renderScoreSummary(summary);
}

export async function runScoreCommand(
  targetPath: string | undefined,
  options: ScoreOptions,
  cwd = process.cwd()
): Promise<{ summary: LintSummary; output: string }> {
  const summary = await lintProject({
    cwd,
    filePath: targetPath,
    fix: false,
    threshold: options.threshold,
    configPath: options.config
  });

  const output = formatScore(options.format, summary);
  return { summary, output };
}
