import type { Finding, ParsedDocument, RuleContext } from "../../types.js";
import { maskCode } from "../../parser/mask.js";

export const RULE_ID = "structural/standalone-context";

// Phrases that assume a fixed reading order and break standalone usability
const CONTEXT_PHRASES = [
  "as described above",
  "as mentioned earlier",
  "as mentioned above",
  "see below",
  "the previous section",
  "the following section",
  "as we discussed",
  "refer to the above",
  "noted previously",
  "as outlined above",
  "as shown above",
  "as explained above",
  "as noted earlier",
  "as stated above",
  "discussed earlier",
  "covered above",
  "mentioned above",
  "described earlier"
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
  const searchable = maskCode(document.content);

  // Longest first, so "as mentioned above" isn't also reported as "mentioned above"
  const phrases = [...CONTEXT_PHRASES].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const regex = new RegExp(`\\b(?:${phrases.join("|")})\\b`, "gi");

  for (const match of searchable.matchAll(regex)) {
    const index = match.index ?? -1;
    if (index < 0) continue;

    const position = getLineAndColumn(document.content, index);
    findings.push({
      ruleId: RULE_ID,
      message: `Avoid context-dependent phrase "${match[0]}". It assumes a fixed reading order.`,
      severity: "warning",
      filePath: document.filePath,
      relativePath: document.relativePath,
      line: position.line + (document.linesBeforeBody ?? 0),
      column: position.column,
      source: "structural",
      suggestion:
        "Replace with a direct reference to the exact concept, page title, or command — e.g. 'See [Configure authentication](/guide/auth)' instead of 'as described above'."
    });
  }

  return findings;
}
