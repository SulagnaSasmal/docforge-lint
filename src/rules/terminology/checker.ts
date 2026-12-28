import { writeFileSync } from "node:fs";
import type { Finding, ParsedDocument, RuleContext } from "../../types.js";
import { loadTerminology } from "./loader.js";
import { findTermVariants } from "./terms.js";

export { RULE_ID } from "./terms.js";

export function runTerminologyRule(document: ParsedDocument, context: RuleContext): Finding[] {
  const terms = loadTerminology(context.config, context.cwd);
  if (terms.length === 0) return [];

  const findings = findTermVariants(document, terms);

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

    // Keep everything before the body exactly as it was, whatever line endings the file uses
    const beforeBody = document.raw.slice(0, document.raw.length - document.content.length);
    writeFileSync(document.filePath, beforeBody + content, "utf8");
  }

  return findings;
}
