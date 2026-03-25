import type { Finding, ParsedDocument, RuleContext } from "../../types.js";

const LIMITS: Record<string, number> = {
  reference: 2500,
  task: 1500
};

export function runProgressiveDisclosureRule(document: ParsedDocument, _context: RuleContext): Finding[] {
  const topicType = typeof document.frontmatter.topic_type === "string" ? document.frontmatter.topic_type : undefined;
  if (!topicType) {
    return [];
  }

  const maxWords = LIMITS[topicType];
  if (!maxWords || document.wordCount <= maxWords) {
    return [];
  }

  return [
    {
      ruleId: "custom/progressive-disclosure",
      message: `${topicType} topics should stay under ${maxWords} words; current count is ${document.wordCount}.`,
      severity: "warning",
      filePath: document.filePath,
      relativePath: document.relativePath,
      line: 1,
      column: 1,
      source: "custom",
      suggestion: "Split the page into smaller topics or move supporting detail into a reference page."
    }
  ];
}