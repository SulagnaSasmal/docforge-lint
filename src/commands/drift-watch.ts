import { writeFileSync, readFileSync, chmodSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import chalk from "chalk";
import type { DriftConfig } from "../types.js";
import { runDriftCheck } from "../drift/runner.js";

const HOOK_MARKER = "# dochealth-drift-watch";
const HOOK_PATH = ".git/hooks/post-commit";

// ── Hook install / uninstall ──────────────────────────────────────────────────

export function runDriftWatchInstall(cwd: string): void {
  const hookFile = resolve(cwd, HOOK_PATH);
  const hookDir = resolve(cwd, ".git/hooks");

  if (!existsSync(resolve(cwd, ".git"))) {
    process.stderr.write("error: not a git repository (or .git not found)\n");
    process.exit(2);
  }

  if (!existsSync(hookDir)) mkdirSync(hookDir, { recursive: true });

  let existing = "";
  if (existsSync(hookFile)) {
    existing = readFileSync(hookFile, "utf-8");
    if (existing.includes(HOOK_MARKER)) {
      process.stdout.write(chalk.yellow("drift watch hook already installed.\n"));
      return;
    }
  }

  const hook =
    existing ||
    "#!/bin/sh\n" +
    existing +
    `\n${HOOK_MARKER}\ndochealth drift check --since HEAD~1 --format watch 2>/dev/null || true\n`;

  writeFileSync(hookFile, hook, "utf-8");
  try {
    chmodSync(hookFile, 0o755);
  } catch { /* Windows — chmod ignored */ }

  process.stdout.write(
    chalk.green("✓ drift watch hook installed at .git/hooks/post-commit\n") +
      "  On every commit, dochealth will check for drift against HEAD~1.\n"
  );
}

export function runDriftWatchUninstall(cwd: string): void {
  const hookFile = resolve(cwd, HOOK_PATH);

  if (!existsSync(hookFile)) {
    process.stdout.write("No post-commit hook found.\n");
    return;
  }

  const content = readFileSync(hookFile, "utf-8");
  if (!content.includes(HOOK_MARKER)) {
    process.stdout.write("drift watch hook not installed.\n");
    return;
  }

  // Remove the hook lines (from marker to end of that block)
  const cleaned = content
    .split("\n")
    .reduce<{ lines: string[]; skip: boolean }>(
      (acc, line) => {
        if (line.startsWith(HOOK_MARKER)) return { lines: acc.lines, skip: true };
        if (acc.skip && line.startsWith("#")) return acc; // skip adjacent comments
        return { lines: [...acc.lines, line], skip: false };
      },
      { lines: [], skip: false }
    )
    .lines.join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  writeFileSync(hookFile, cleaned ? cleaned + "\n" : "#!/bin/sh\n", "utf-8");
  process.stdout.write(chalk.green("✓ drift watch hook removed from .git/hooks/post-commit\n"));
}

export function runDriftWatchStatus(cwd: string): void {
  const hookFile = resolve(cwd, HOOK_PATH);
  if (!existsSync(hookFile)) {
    process.stdout.write(chalk.dim("post-commit hook not found — drift watch not installed.\n"));
    return;
  }
  const content = readFileSync(hookFile, "utf-8");
  if (content.includes(HOOK_MARKER)) {
    process.stdout.write(chalk.green("✓ drift watch is installed (post-commit hook active)\n"));
  } else {
    process.stdout.write(chalk.dim("post-commit hook exists but drift watch is not installed.\n"));
    process.stdout.write("  Run 'dochealth drift watch --install' to add it.\n");
  }
}

// ── One-shot watch mode (called by the hook) ──────────────────────────────────

export async function runDriftWatchOnce(cwd: string, config: DriftConfig): Promise<void> {
  try {
    const report = await runDriftCheck(cwd, config, "HEAD~1");
    const { high, medium, low } = report.summary;

    if (report.summary.total === 0) {
      process.stdout.write("[dochealth] No drift detected.\n");
      return;
    }

    const parts: string[] = [];
    if (high > 0) parts.push(chalk.red(`${high} HIGH`));
    if (medium > 0) parts.push(chalk.yellow(`${medium} MEDIUM`));
    if (low > 0) parts.push(chalk.dim(`${low} LOW`));

    process.stdout.write(
      `[dochealth drift] ${parts.join(", ")} — run 'dochealth drift check' for details\n`
    );
  } catch (err) {
    // Non-zero exit would abort the commit — swallow silently in hook mode
    process.stderr.write(`[dochealth drift] skipped: ${(err as Error).message}\n`);
  }
}
