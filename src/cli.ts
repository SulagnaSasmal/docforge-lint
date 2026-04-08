#!/usr/bin/env node
import { Command } from "commander";
import type { OutputFormat } from "./types.js";
import { DocHealthConfigError, DocHealthBuildError } from "./types.js";
import { runLintCommand } from "./commands/lint.js";
import { runInitCommand } from "./commands/init.js";
import { runStatsCommand } from "./commands/stats.js";
import { runScoreCommand } from "./commands/score.js";
import { runAuthSetCommand, runAuthTestCommand, runAuthStatusCommand, runAuthRemoveCommand } from "./commands/auth.js";
import { runCacheClearCommand, runCacheStatusCommand } from "./commands/cache-cmd.js";
import { runUsageCommand } from "./commands/usage.js";
import { runDriftInitCommand } from "./commands/drift-init.js";
import { runDriftCheckCommand } from "./commands/drift-check.js";
import { runDriftMapCommand } from "./commands/drift-map.js";
import {
  runDriftWatchInstall,
  runDriftWatchUninstall,
  runDriftWatchStatus,
  runDriftWatchOnce
} from "./commands/drift-watch.js";
import { DRIFT_DEFAULTS } from "./config/defaults.js";
import { loadConfig } from "./config/loader.js";
import type { DriftConfig } from "./types.js";

const EXIT = {
  pass: 0,
  lintFail: 1,
  runtimeError: 2,
  configError: 4
} as const;

function handleError(error: unknown): never {
  if (error instanceof DocHealthConfigError) {
    process.stderr.write(`config error: ${error.message}\n`);
    process.exit(EXIT.configError);
  }
  if (error instanceof DocHealthBuildError) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exit(EXIT.runtimeError);
  }
  if (error instanceof Error) {
    process.stderr.write(`error: ${error.message}\n`);
  } else {
    process.stderr.write("An unexpected error occurred.\n");
  }
  process.exit(EXIT.runtimeError);
}

const program = new Command();

program
  .name("dochealth")
  .description("Lint and score Markdown documentation projects")
  .version("0.3.0");

// ── lint ──────────────────────────────────────────────────────────────────────

program
  .command("lint [path]")
  .description("Lint Markdown files and print a scored report")
  .option("--format <format>", "Output format: pretty | json | github | html", "pretty")
  .option("--threshold <number>", "Minimum passing score (overrides config)", parseFloat)
  .option("--fix", "Auto-fix safe issues (terminology swaps only)")
  .option("--rule <name>", "Run only the specified rule (e.g. structural/task-first)")
  .option("--ignore <glob>", "Additional glob pattern to ignore (repeatable)", collect, [] as string[])
  .option("--no-vale", "Skip Vale checks even if Vale is installed")
  .option("--semantic", "Run LLM-powered semantic analysis rules in addition to static rules")
  .option("--config <path>", "Path to config file")
  .action(async (targetPath: string | undefined, opts: {
    format: OutputFormat;
    threshold?: number;
    fix?: boolean;
    rule?: string;
    ignore: string[];
    vale: boolean;
    semantic?: boolean;
    config?: string;
  }) => {
    try {
      const { summary, output } = await runLintCommand(targetPath, {
        format: opts.format as OutputFormat,
        threshold: opts.threshold,
        fix: Boolean(opts.fix),
        rule: opts.rule,
        ignore: opts.ignore,
        vale: opts.vale,
        semantic: opts.semantic,
        config: opts.config
      });
      process.stdout.write(output + "\n");
      process.exit(summary.passed ? EXIT.pass : EXIT.lintFail);
    } catch (error) {
      handleError(error);
    }
  });

// ── init ──────────────────────────────────────────────────────────────────────

program
  .command("init")
  .description("Create starter .dochealth.yml, terminology.yml, and rules/ directory")
  .action(async () => {
    try {
      await runInitCommand();
    } catch (error) {
      handleError(error);
    }
  });

// ── stats ─────────────────────────────────────────────────────────────────────

program
  .command("stats [path]")
  .description("Print project statistics (files, words, topic types, top violated rules)")
  .option("--format <format>", "Output format: pretty | json | html", "pretty")
  .option("--threshold <number>", "Score threshold override", parseFloat)
  .option("--config <path>", "Path to config file")
  .action(async (targetPath: string | undefined, opts: {
    format: OutputFormat;
    threshold?: number;
    config?: string;
  }) => {
    try {
      const { output } = await runStatsCommand(targetPath, {
        format: opts.format as OutputFormat,
        threshold: opts.threshold,
        config: opts.config
      });
      process.stdout.write(output + "\n");
    } catch (error) {
      handleError(error);
    }
  });

// ── score ─────────────────────────────────────────────────────────────────────

program
  .command("score [path]")
  .description("Print only the project score (useful for CI/CD). Exit 0 = pass, 1 = fail")
  .option("--format <format>", "Output format: pretty | json", "pretty")
  .option("--threshold <number>", "Score threshold override", parseFloat)
  .option("--config <path>", "Path to config file")
  .action(async (targetPath: string | undefined, opts: {
    format: OutputFormat;
    threshold?: number;
    config?: string;
  }) => {
    try {
      const { summary, output } = await runScoreCommand(targetPath, {
        format: opts.format as OutputFormat,
        threshold: opts.threshold,
        config: opts.config
      });
      process.stdout.write(output + "\n");
      process.exit(summary.passed ? EXIT.pass : EXIT.lintFail);
    } catch (error) {
      handleError(error);
    }
  });

// ── auth ──────────────────────────────────────────────────────────────────────

const auth = program
  .command("auth")
  .description("Manage API keys for semantic analysis");

auth
  .command("set <api-key>")
  .description("Store an API key in ~/.dochealth/credentials")
  .option("--provider <name>", "Provider: anthropic | openai", "anthropic")
  .action(async (apiKey: string, opts: { provider: string }) => {
    try {
      await runAuthSetCommand(apiKey, opts.provider);
    } catch (error) {
      handleError(error);
    }
  });

auth
  .command("test")
  .description("Validate that the stored API key works")
  .action(async () => {
    try {
      await runAuthTestCommand();
    } catch (error) {
      handleError(error);
    }
  });

auth
  .command("status")
  .description("Show which API key is configured")
  .action(() => {
    runAuthStatusCommand();
  });

auth
  .command("remove")
  .description("Remove the stored API key")
  .action(() => {
    runAuthRemoveCommand();
  });

// ── cache ─────────────────────────────────────────────────────────────────────

const cache = program
  .command("cache")
  .description("Manage the semantic analysis cache (.dochealth-cache/)");

cache
  .command("clear")
  .description("Delete all cached semantic analysis results")
  .action(() => {
    runCacheClearCommand();
  });

cache
  .command("status")
  .description("Show cache size and entry count")
  .action(() => {
    runCacheStatusCommand();
  });

// ── usage ─────────────────────────────────────────────────────────────────────

program
  .command("usage")
  .description("Show cumulative semantic token usage and estimated cost")
  .option("--reset", "Reset the cumulative usage counter")
  .action((opts: { reset?: boolean }) => {
    runUsageCommand(process.cwd(), opts.reset);
  });

// ── drift ─────────────────────────────────────────────────────────────────────

const drift = program
  .command("drift")
  .description("Detect documentation drift: docs that may be out of sync with code");

drift
  .command("init")
  .description("Scan docs and code, build initial doc-to-code mapping (.dochealth-drift.json)")
  .option("--config <path>", "Path to config file")
  .action(async (opts: { config?: string }) => {
    try {
      const cwd = process.cwd();
      const { config } = loadConfig(cwd, undefined, opts.config);
      const driftConfig: DriftConfig = { ...DRIFT_DEFAULTS, ...(config.drift ?? {}) };
      await runDriftInitCommand(cwd, driftConfig);
    } catch (error) {
      handleError(error);
    }
  });

drift
  .command("check")
  .description("Check for drift since a date or commit (default: last check)")
  .option("--since <ref>", "Date (YYYY-MM-DD) or commit hash to check since")
  .option("--format <format>", "Output format: pretty | json | github | html | watch", "pretty")
  .option("--config <path>", "Path to config file")
  .action(async (opts: { since?: string; format?: string; config?: string }) => {
    try {
      const cwd = process.cwd();
      const { config } = loadConfig(cwd, undefined, opts.config);
      const driftConfig: DriftConfig = { ...DRIFT_DEFAULTS, ...(config.drift ?? {}) };
      const { report, output } = await runDriftCheckCommand(cwd, driftConfig, {
        since: opts.since,
        format: (opts.format as "pretty" | "json" | "github" | "html") ?? "pretty"
      });
      process.stdout.write(output + "\n");
      process.exit(report.summary.high > 0 ? 3 : report.summary.total > 0 ? 1 : 0);
    } catch (error) {
      handleError(error);
    }
  });

drift
  .command("map")
  .description("Print the current doc-to-code mapping as a table")
  .option("--config <path>", "Path to config file")
  .action(async (opts: { config?: string }) => {
    try {
      const cwd = process.cwd();
      const { config } = loadConfig(cwd, undefined, opts.config);
      const driftConfig: DriftConfig = { ...DRIFT_DEFAULTS, ...(config.drift ?? {}) };
      runDriftMapCommand(cwd, driftConfig);
    } catch (error) {
      handleError(error);
    }
  });

const driftWatch = drift
  .command("watch")
  .description(
    "Manage a Git post-commit hook that reports drift on every commit. " +
      "Without flags, shows current status."
  )
  .option("--install", "Install drift check as a post-commit hook")
  .option("--uninstall", "Remove the drift post-commit hook")
  .option("--run", "Run a one-shot drift check (used internally by the hook)")
  .option("--config <path>", "Path to config file")
  .action(async (opts: { install?: boolean; uninstall?: boolean; run?: boolean; config?: string }) => {
    try {
      const cwd = process.cwd();
      if (opts.install) {
        runDriftWatchInstall(cwd);
      } else if (opts.uninstall) {
        runDriftWatchUninstall(cwd);
      } else if (opts.run) {
        const { config } = loadConfig(cwd, undefined, opts.config);
        const driftConfig: DriftConfig = { ...DRIFT_DEFAULTS, ...(config.drift ?? {}) };
        await runDriftWatchOnce(cwd, driftConfig);
      } else {
        runDriftWatchStatus(cwd);
      }
    } catch (error) {
      handleError(error);
    }
  });

// ── helpers ───────────────────────────────────────────────────────────────────

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

program.parseAsync(process.argv).catch(handleError);
