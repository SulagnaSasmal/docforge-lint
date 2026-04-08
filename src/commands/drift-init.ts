import { resolve } from "node:path";
import { existsSync } from "node:fs";
import type { DriftConfig } from "../types.js";
import { buildMappings } from "../drift/mapper.js";
import { readMappingFile, writeMappingFile } from "../drift/mapping-file.js";
import { getFileLastModified } from "../drift/git.js";

export async function runDriftInitCommand(cwd: string, config: DriftConfig): Promise<void> {
  const docsDir = resolve(cwd, config.docs_dir);
  const codeDir = resolve(cwd, config.code_dir);

  if (!existsSync(docsDir)) {
    process.stderr.write(
      `error: docs_dir "${config.docs_dir}" does not exist. ` +
        "Set drift.docs_dir in .dochealth.yml\n"
    );
    process.exit(2);
  }
  if (!existsSync(codeDir)) {
    process.stderr.write(
      `error: code_dir "${config.code_dir}" does not exist. ` +
        "Set drift.code_dir in .dochealth.yml\n"
    );
    process.exit(2);
  }

  process.stdout.write("Scanning docs and code for mappings…\n");

  const mappings = await buildMappings(cwd, config);

  // Enrich with Git last-modified dates (best-effort)
  for (const m of mappings) {
    const docDate = await getFileLastModified(cwd, m.docFile);
    if (docDate) m.lastDocUpdate = docDate;

    if (m.codeFiles.length > 0) {
      const dates = (await Promise.all(m.codeFiles.map((f) => getFileLastModified(cwd, f))))
        .filter((d): d is string => d !== null);
      if (dates.length > 0) {
        m.lastCodeUpdate = dates.reduce((a, b) => (new Date(a) > new Date(b) ? a : b));
      }
    }
  }

  // If an existing mapping file exists, warn before overwriting
  const existing = readMappingFile(cwd, config.mapping_file);
  if (existing) {
    process.stdout.write(
      `Found existing mapping file with ${existing.mappings.length} entries — overwriting.\n`
    );
  }

  writeMappingFile(cwd, config.mapping_file, {
    version: "1",
    createdAt: new Date().toISOString(),
    mappings
  });

  // Print detected mappings
  if (mappings.length === 0) {
    process.stdout.write(
      "\nNo doc-to-code mappings detected. You can add explicit mappings by:\n" +
        "  • Adding source_files: [path/to/code.ts] to doc frontmatter\n" +
        "  • Referencing code file paths in doc content\n" +
        "  • Matching docs/X/Y.md to src/X/Y.ts by convention\n"
    );
  } else {
    process.stdout.write(`\nDetected ${mappings.length} doc-to-code mapping${mappings.length !== 1 ? "s" : ""}:\n`);
    for (const m of mappings.slice(0, 10)) {
      process.stdout.write(
        `  ${m.docFile} → ${m.codeFiles.join(", ")} [${m.strategies.join(", ")}]\n`
      );
    }
    if (mappings.length > 10) {
      process.stdout.write(`  … and ${mappings.length - 10} more\n`);
    }
  }

  process.stdout.write(`\n✓ Saved to ${config.mapping_file}\n`);
  process.stdout.write(
    "  Run 'dochealth drift map' to view the full mapping table.\n" +
      "  Run 'dochealth drift check' to detect drift.\n"
  );
}
