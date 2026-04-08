import chalk from "chalk";
import Table from "cli-table3";
import type { DriftConfig } from "../types.js";
import { readMappingFile } from "../drift/mapping-file.js";

function formatDate(iso: string | undefined): string {
  if (!iso) return chalk.dim("—");
  const d = new Date(iso);
  const now = Date.now();
  const days = Math.floor((now - d.getTime()) / 86400000);
  const label = iso.slice(0, 10);
  if (days > 90) return chalk.red(`${label} (${days}d ago)`);
  if (days > 30) return chalk.yellow(`${label} (${days}d ago)`);
  return chalk.green(`${label} (${days}d ago)`);
}

export function runDriftMapCommand(cwd: string, config: DriftConfig): void {
  const data = readMappingFile(cwd, config.mapping_file);

  if (!data) {
    process.stderr.write(
      `No mapping file found at ${config.mapping_file}.\n` +
        "Run 'dochealth drift init' first.\n"
    );
    process.exit(2);
  }

  process.stdout.write(chalk.bold.cyan("dochealth drift map") + "\n");
  process.stdout.write("─".repeat(80) + "\n");
  process.stdout.write(
    chalk.dim(
      `Created: ${data.createdAt.slice(0, 10)}  ` +
        (data.lastChecked ? `Last checked: ${data.lastChecked.slice(0, 10)}` : "Not yet checked")
    ) + "\n\n"
  );

  if (data.mappings.length === 0) {
    process.stdout.write(chalk.yellow("No mappings found. Run 'dochealth drift init' to build them.\n"));
    return;
  }

  const table = new Table({
    head: [
      chalk.bold("Doc file"),
      chalk.bold("Linked code files"),
      chalk.bold("Strategies"),
      chalk.bold("Last doc update"),
      chalk.bold("Last code update")
    ],
    colWidths: [30, 32, 16, 22, 22],
    wordWrap: true
  });

  for (const m of data.mappings) {
    const codeList =
      m.codeFiles.length > 2
        ? m.codeFiles.slice(0, 2).join("\n") + `\n+${m.codeFiles.length - 2} more`
        : m.codeFiles.join("\n");

    table.push([
      m.docFile.length > 28 ? "…" + m.docFile.slice(-27) : m.docFile,
      codeList,
      m.strategies.join(", "),
      formatDate(m.lastDocUpdate),
      formatDate(m.lastCodeUpdate)
    ]);
  }

  process.stdout.write(table.toString() + "\n");
  process.stdout.write(
    chalk.dim(`\n${data.mappings.length} mapping${data.mappings.length !== 1 ? "s" : ""} total\n`)
  );
}
