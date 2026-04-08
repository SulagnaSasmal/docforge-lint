import type { Finding, ParsedDocument, SemanticConfig } from "../../types.js";
import { callLLM, parseJsonResponse } from "../provider.js";

export const RULE_ID = "semantic/prerequisite-completeness";

interface PrereqResponse {
  has_prerequisites_section: boolean;
  missing_prerequisites: string[];
  assumed_knowledge: string[];
}

export async function runPrerequisiteCompletenessRule(
  document: ParsedDocument,
  config: SemanticConfig
): Promise<{ findings: Finding[]; inputTokens: number; outputTokens: number }> {
  const topicType = document.frontmatter["topic_type"];
  if (topicType !== "task") {
    return { findings: [], inputTokens: 0, outputTokens: 0 };
  }

  const prompt = `This is a task document that guides users through a procedure.
Identify any unstated prerequisites, assumptions, or required prior knowledge.
Respond with JSON:
{"has_prerequisites_section": boolean, "missing_prerequisites": [string], "assumed_knowledge": [string]}

Document content:
---
${document.content.slice(0, 3000)}
---`;

  const response = await callLLM(config, prompt);
  let parsed: PrereqResponse;
  try {
    parsed = parseJsonResponse<PrereqResponse>(response.text);
  } catch {
    return { findings: [], inputTokens: response.inputTokens, outputTokens: response.outputTokens };
  }

  const findings: Finding[] = [];

  if (Array.isArray(parsed.missing_prerequisites) && parsed.missing_prerequisites.length > 0) {
    const list = parsed.missing_prerequisites.map((p) => `"${p}"`).join(", ");
    findings.push({
      ruleId: RULE_ID,
      message: `Missing prerequisites: ${list}.`,
      severity: "warning",
      filePath: document.filePath,
      relativePath: document.relativePath,
      line: 1,
      column: 1,
      source: "semantic",
      suggestion: `Add a "Before you begin" or "Prerequisites" section listing: ${list}.`
    });
  }

  if (
    !parsed.has_prerequisites_section &&
    Array.isArray(parsed.assumed_knowledge) &&
    parsed.assumed_knowledge.length > 0
  ) {
    const assumed = parsed.assumed_knowledge.map((k) => `"${k}"`).join(", ");
    findings.push({
      ruleId: RULE_ID,
      message: `Document assumes reader knowledge of: ${assumed} without stating it.`,
      severity: "warning",
      filePath: document.filePath,
      relativePath: document.relativePath,
      line: 1,
      column: 1,
      source: "semantic",
      suggestion: "State assumed knowledge explicitly in a prerequisites section."
    });
  }

  return { findings, inputTokens: response.inputTokens, outputTokens: response.outputTokens };
}
