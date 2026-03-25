#!/usr/bin/env node
import { copyFileSync, cpSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { lintProject } from "./linter/engine.js";
import { renderGitHubAnnotations } from "./reporter/github.js";
import { renderJson } from "./reporter/json.js";
import { renderPrettyReport, renderStats } from "./reporter/terminal.js";
import { DocforgeBuildError, DocforgeConfigError, type OutputFormat } from "./types.js";

const EXIT_CODES = {
  pass: 0,
  lintFail: 1,
  buildError: 2,
  configError: 4
} as const;

function getPackageRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), "..");
}

function printReport(format: OutputFormat, output: ReturnType<typeof renderPrettyReport>): void {
  process.stdout.write(`${output}\n`);
}

function emitSummary(format: OutputFormat, summary: Awaited<ReturnType<typeof lintProject>>): void {
  if (format === "json") {
    printReport(format, renderJson(summary));
    return;
  }

  if (format === "github") {
    printReport(format, renderGitHubAnnotations(summary));
    return;
  }

  printReport(format, renderPrettyReport(summary));
}

function emitStats(format: OutputFormat, summary: Awaited<ReturnType<typeof lintProject>>): void {
  if (format === "json") {
    printReport(format, renderJson(summary));
    return;
  }

  if (format === "github") {
    printReport(format, renderGitHubAnnotations(summary));
    return;
  }

  printReport(format, renderStats(summary));
}

function handleCliError(error: unknown): never {
  if (error instanceof DocforgeConfigError) {
    process.stderr.write(`${error.message}\n`);
    process.exit(EXIT_CODES.configError);
  }

  if (error instanceof DocforgeBuildError) {
    process.stderr.write(`${error.message}\n`);
    process.exit(EXIT_CODES.buildError);
  }

  if (error instanceof Error) {
    process.stderr.write(`${error.message}\n`);
  } else {
    process.stderr.write("Unknown error.\n");
  }

  process.exit(EXIT_CODES.buildError);
}

function initProject(cwd: string): void {
  const packageRoot = getPackageRoot();
  const sourceConfig = path.resolve(packageRoot, "templates", ".docforge.yml");
  const sourceRulesDir = path.resolve(packageRoot, "rules");
  const targetConfig = path.resolve(cwd, ".docforge.yml");
  const targetRulesDir = path.resolve(cwd, "rules");

  if (!existsSync(targetConfig)) {
    copyFileSync(sourceConfig, targetConfig);
  }

  cpSync(sourceRulesDir, targetRulesDir, {
    recursive: true,
    force: false,
    errorOnExist: false
  });

  process.stdout.write(`Initialized DocForge config in ${cwd}\n`);
}

const program = new Command();
program.name("docforge").description("DocForge documentation linting CLI").version("0.1.0");

program
  .command("lint")
  .description("Lint Markdown documentation files and print a scored report")
  .argument("[file]", "Lint a single Markdown file")
  .option("--fix", "Auto-fix safe issues when supported")
  .option("--format <format>", "Output format: pretty, json, github", "pretty")
  .option("--threshold <number>", "Override the configured project score threshold", (value) => Number(value))
  .action(async (file: string | undefined, options: { fix?: boolean; format: OutputFormat; threshold?: number }) => {
    try {
      const summary = await lintProject({
        cwd: process.cwd(),
        filePath: file,
        fix: Boolean(options.fix),
        threshold: options.threshold
      });

      emitSummary(options.format, summary);
      process.exit(summary.passed ? EXIT_CODES.pass : EXIT_CODES.lintFail);
    } catch (error) {
      handleCliError(error);
    }
  });

program
  .command("init")
  .description("Create starter .docforge.yml and rules directory")
  .action(() => {
    try {
      initProject(process.cwd());
    } catch (error) {
      handleCliError(error);
    }
  });

program
  .command("stats")
  .description("Print project stats for pages, words, topic types, and score")
  .option("--format <format>", "Output format: pretty, json, github", "pretty")
  .option("--threshold <number>", "Override the configured project score threshold", (value) => Number(value))
  .action(async (options: { format: OutputFormat; threshold?: number }) => {
    try {
      const summary = await lintProject({
        cwd: process.cwd(),
        fix: false,
        threshold: options.threshold
      });

      emitStats(options.format, summary);
      process.exit(EXIT_CODES.pass);
    } catch (error) {
      handleCliError(error);
    }
  });

program.parseAsync(process.argv).catch(handleCliError);