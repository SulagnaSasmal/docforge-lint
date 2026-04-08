import { writeFileSync } from "node:fs";
import path from "node:path";
import type { LintSummary, OutputFormat } from "../types.js";
import { lintProject } from "../rules/engine.js";
import { renderPrettyReport } from "../reporter/terminal.js";
import { renderJson } from "../reporter/json.js";
import { renderGitHubAnnotations } from "../reporter/github-actions.js";
import { renderHtml } from "../reporter/html.js";

export interface LintOptions {
  format: OutputFormat;
  threshold?: number;
  fix: boolean;
  rule?: string;
  ignore?: string[];
  vale: boolean; // false = --no-vale
  semantic?: boolean;
  config?: string;
}

function formatReport(format: OutputFormat, summary: LintSummary): string {
  switch (format) {
    case "json": return renderJson(summary);
    case "github": return renderGitHubAnnotations(summary);
    case "html": return renderHtml(summary);
    default: return renderPrettyReport(summary);
  }
}

export async function runLintCommand(
  targetPath: string | undefined,
  options: LintOptions,
  cwd = process.cwd()
): Promise<{ summary: LintSummary; output: string }> {
  const summary = await lintProject({
    cwd,
    filePath: targetPath ? path.resolve(cwd, targetPath) : undefined,
    fix: options.fix,
    threshold: options.threshold,
    format: options.format,
    rule: options.rule,
    ignoreGlobs: options.ignore,
    noVale: !options.vale,
    semantic: options.semantic,
    configPath: options.config
  });

  const output = formatReport(options.format, summary);
  return { summary, output };
}

export function writeLintOutput(
  output: string,
  format: OutputFormat,
  outFile?: string
): void {
  if (outFile) {
    writeFileSync(outFile, output, "utf8");
  } else {
    process.stdout.write(output + "\n");
  }
}
