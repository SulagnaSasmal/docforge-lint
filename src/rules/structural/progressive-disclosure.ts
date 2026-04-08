import type { Finding, ParsedDocument, RuleContext } from "../../types.js";

export const RULE_ID = "structural/progressive-disclosure";

const WORD_LIMITS: Record<string, number> = {
  task: 1500,
  concept: 2000,
  reference: 2500,
  tutorial: 3000,
  troubleshoot: 1000
};

export function runProgressiveDisclosureRule(document: ParsedDocument, _context: RuleContext): Finding[] {
  const topicType =
    typeof document.frontmatter["topic_type"] === "string"
      ? document.frontmatter["topic_type"]
      : undefined;

  if (!topicType) return [];

  const limit = WORD_LIMITS[topicType];
  if (!limit) return [];

  const words = document.wordCount;

  if (words <= limit) return [];

  const errorLimit = Math.floor(limit * 1.5);
  const severity = words > errorLimit ? "error" : "warning";
  const limitLabel = severity === "error" ? `${errorLimit} (1.5× limit)` : String(limit);

  return [
    {
      ruleId: RULE_ID,
      message: `${topicType} topics should stay under ${limit} words; this file has ${words} words (limit: ${limitLabel}).`,
      severity,
      filePath: document.filePath,
      relativePath: document.relativePath,
      line: 1,
      column: 1,
      source: "structural",
      suggestion:
        "Split into smaller topics or move supporting detail to a reference page."
    }
  ];
}
