import { writeFileSync } from "node:fs";
import type { Finding, ParsedDocument, RuleContext, TermFix } from "../../types.js";
import { loadTerminology } from "./loader.js";

export const RULE_ID = "terminology/canonical";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getLineAndColumn(content: string, index: number): { line: number; column: number } {
  const prefix = content.slice(0, index);
  const line = prefix.split(/\r?\n/).length;
  const lastNewline = prefix.lastIndexOf("\n");
  return {
    line,
    column: lastNewline === -1 ? prefix.length + 1 : prefix.length - lastNewline
  };
}

export function runTerminologyRule(document: ParsedDocument, context: RuleContext): Finding[] {
  const terms = loadTerminology(context.config, context.cwd);
  if (terms.length === 0) return [];

  const findings: Finding[] = [];

  for (const entry of terms) {
    for (const variant of entry.variants) {
      const regex = new RegExp(`\\b${escapeRegExp(variant)}\\b`, "gi");
      for (const match of document.content.matchAll(regex)) {
        const matchIndex = match.index ?? -1;
        if (matchIndex < 0) continue;

        // Skip if the match is already the canonical form (case-sensitive check)
        if (match[0] === entry.canonical) continue;

        const position = getLineAndColumn(document.content, matchIndex);
        const fix: TermFix = {
          original: match[0],
          replacement: entry.canonical,
          offset: matchIndex,
          length: match[0].length
        };

        findings.push({
          ruleId: RULE_ID,
          message: `Use canonical term "${entry.canonical}" instead of "${match[0]}".`,
          severity: "error",
          filePath: document.filePath,
          relativePath: document.relativePath,
          line: position.line,
          column: position.column,
          source: "terminology",
          suggestion: `Replace "${match[0]}" with "${entry.canonical}".`,
          fix
        });
      }
    }
  }

  // Apply fixes in reverse order to preserve offsets
  if (context.fix && findings.length > 0) {
    const fixes = findings
      .filter((f) => f.fix)
      .map((f) => f.fix!)
      .sort((a, b) => b.offset - a.offset);

    let content = document.content;
    for (const fix of fixes) {
      content =
        content.slice(0, fix.offset) + fix.replacement + content.slice(fix.offset + fix.length);
    }

    // Write back — reconstruct full file with frontmatter
    const separator = document.raw.startsWith("---") ? "---\n" : "";
    const fmEnd = document.raw.indexOf("\n---\n", 3);
    if (fmEnd !== -1) {
      const frontmatterBlock = document.raw.slice(0, fmEnd + 5);
      writeFileSync(document.filePath, frontmatterBlock + content, "utf8");
    } else {
      writeFileSync(document.filePath, separator + content, "utf8");
    }
  }

  return findings;
}
