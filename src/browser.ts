/**
 * Browser entry point. Checks one Markdown document with the same rules and scoring as the CLI.
 * Nothing here reads files or uses the network. Vale and the semantic rules are CLI only.
 */
import YAML from "yaml";
import type { Finding, ParsedDocument, RuleContext } from "./types.js";
import { DEFAULT_CONFIG } from "./config/defaults.js";
import { countLinesBeforeBody, countWords } from "./parser/text.js";
import { validateFrontmatter } from "./parser/validator.js";
import { deduplicateFindings, runStructuralRules, sortFindings } from "./rules/built-in.js";
import { findTermVariants, type TermEntry } from "./rules/terminology/terms.js";
import { calculateFileScore } from "./scorer/calculator.js";

export interface CheckResult {
  score: number;
  threshold: number;
  passed: boolean;
  wordCount: number;
  findings: Finding[];
}

function parseMarkdown(raw: string): ParsedDocument {
  const match = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(raw);
  const content = match ? raw.slice(match[0].length) : raw;
  const data: unknown = match ? YAML.parse(match[1] ?? "") : {};

  return {
    filePath: "document.md",
    relativePath: "document.md",
    raw,
    content,
    frontmatter: data && typeof data === "object" ? (data as Record<string, unknown>) : {},
    wordCount: countWords(content),
    linesBeforeBody: countLinesBeforeBody(raw, content)
  };
}

/** Throws an error if the frontmatter isn't valid YAML. */
export function checkMarkdown(raw: string, terms: TermEntry[] = []): CheckResult {
  const document = parseMarkdown(raw);
  const context: RuleContext = { cwd: "", config: DEFAULT_CONFIG, fix: false };

  const findings = sortFindings(
    deduplicateFindings([
      ...validateFrontmatter(document, DEFAULT_CONFIG),
      ...runStructuralRules(document, context),
      ...findTermVariants(document, terms)
    ])
  );

  const score = calculateFileScore(findings);
  const threshold = DEFAULT_CONFIG.score.threshold;
  return { score, threshold, passed: score >= threshold, wordCount: document.wordCount, findings };
}
