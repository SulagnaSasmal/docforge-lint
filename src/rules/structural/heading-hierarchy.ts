import type { Finding, ParsedDocument, RuleContext } from "../../types.js";
import { maskCodeBlocks } from "../../parser/mask.js";

export const RULE_ID = "structural/heading-hierarchy";

interface HeadingNode {
  level: number;
  text: string;
  line: number;
}

function extractHeadings(content: string, linesBefore: number): HeadingNode[] {
  const headings: HeadingNode[] = [];
  const lines = maskCodeBlocks(content).split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const match = /^(#{1,6})\s+(.+)/.exec(line);
    if (match) {
      headings.push({
        level: match[1]!.length,
        text: match[2]!.trim(),
        line: i + 1 + linesBefore
      });
    }
  }

  return headings;
}

function normalizeTitle(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
}

function titlesRelated(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (na === nb) return true;
  // One is contained within the other
  if (na.includes(nb) || nb.includes(na)) return true;
  // Overlap of 60%+ words
  const wordsA = new Set(na.split(/\s+/).filter(Boolean));
  const wordsB = nb.split(/\s+/).filter(Boolean);
  if (wordsA.size === 0 || wordsB.length === 0) return false;
  const shared = wordsB.filter((w) => wordsA.has(w)).length;
  return shared / Math.max(wordsA.size, wordsB.length) >= 0.6;
}

export function runHeadingHierarchyRule(document: ParsedDocument, _context: RuleContext): Finding[] {
  const headings = extractHeadings(document.content, document.linesBeforeBody ?? 0);
  const findings: Finding[] = [];

  const h1s = headings.filter((h) => h.level === 1);

  // Only one H1 allowed
  if (h1s.length > 1) {
    for (const extra of h1s.slice(1)) {
      findings.push({
        ruleId: RULE_ID,
        message: "Only one H1 heading is allowed per file.",
        severity: "warning",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: extra.line,
        column: 1,
        source: "structural",
        suggestion: "Demote this heading to H2 (##) or merge it with the primary title."
      });
    }
  }

  // H1 should relate to frontmatter title
  const fmTitle = typeof document.frontmatter["title"] === "string" ? document.frontmatter["title"] : undefined;
  if (fmTitle && h1s.length > 0) {
    const firstH1 = h1s[0]!;
    if (!titlesRelated(firstH1.text, fmTitle)) {
      findings.push({
        ruleId: RULE_ID,
        message: `H1 heading "${firstH1.text}" does not match frontmatter title "${fmTitle}".`,
        severity: "warning",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: firstH1.line,
        column: 1,
        source: "structural",
        suggestion: "Align the H1 heading with the frontmatter 'title' field."
      });
    }
  }

  // Check for skipped heading levels
  let prevLevel = 0;
  for (const heading of headings) {
    if (prevLevel > 0 && heading.level > prevLevel + 1) {
      findings.push({
        ruleId: RULE_ID,
        message: `Skipped heading level: H${prevLevel} followed by H${heading.level}.`,
        severity: "warning",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: heading.line,
        column: 1,
        source: "structural",
        suggestion: `Add an H${prevLevel + 1} heading before this H${heading.level} heading.`
      });
    }
    prevLevel = heading.level;
  }

  return findings;
}
