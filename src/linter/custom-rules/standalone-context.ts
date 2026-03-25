import type { Finding, ParsedDocument, RuleContext } from "../../types.js";

const PHRASES = [
  "as described above",
  "see below",
  "the previous section",
  "as mentioned earlier"
];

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

export function runStandaloneContextRule(document: ParsedDocument, _context: RuleContext): Finding[] {
  const findings: Finding[] = [];

  for (const phrase of PHRASES) {
    const regex = new RegExp(escapeRegExp(phrase), "gi");
    for (const match of document.content.matchAll(regex)) {
      const index = match.index ?? -1;
      if (index < 0) {
        continue;
      }

      const position = getLineAndColumn(document.content, index);
      findings.push({
        ruleId: "custom/standalone-context",
        message: `Avoid context-dependent phrase '${match[0]}'.`,
        severity: "warning",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: position.line,
        column: position.column,
        source: "custom",
        suggestion: "Replace the phrase with a direct reference to the exact concept, page, or command."
      });
    }
  }

  return findings;
}