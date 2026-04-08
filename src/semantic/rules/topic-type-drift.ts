import type { Finding, ParsedDocument, SemanticConfig } from "../../types.js";
import { callLLM, parseJsonResponse } from "../provider.js";

export const RULE_ID = "semantic/topic-type-drift";

interface DriftSection {
  start_line: number;
  end_line: number;
}

interface DriftResponse {
  matches: boolean;
  suggested_type: string;
  reason: string;
  drift_sections: DriftSection[];
}

export async function runTopicTypeDriftRule(
  document: ParsedDocument,
  config: SemanticConfig
): Promise<{ findings: Finding[]; inputTokens: number; outputTokens: number }> {
  const topicType = document.frontmatter["topic_type"];
  if (typeof topicType !== "string") {
    return { findings: [], inputTokens: 0, outputTokens: 0 };
  }

  const prompt = `This document is classified as a "${topicType}".
Does the content match this classification? If not, what topic_type should it be?
Valid topic types: concept, task, reference, tutorial, troubleshoot.

Document content:
---
${document.content.slice(0, 3000)}
---

Respond with JSON:
{"matches": boolean, "suggested_type": string, "reason": string, "drift_sections": [{"start_line": number, "end_line": number}]}`;

  const response = await callLLM(config, prompt);
  let parsed: DriftResponse;
  try {
    parsed = parseJsonResponse<DriftResponse>(response.text);
  } catch {
    return { findings: [], inputTokens: response.inputTokens, outputTokens: response.outputTokens };
  }

  const findings: Finding[] = [];

  if (!parsed.matches && Array.isArray(parsed.drift_sections)) {
    for (const section of parsed.drift_sections) {
      findings.push({
        ruleId: RULE_ID,
        message: `Content drifts from declared topic_type "${topicType}". Suggested: "${parsed.suggested_type}". ${parsed.reason}`,
        severity: "warning",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: section.start_line ?? 1,
        column: 1,
        source: "semantic",
        suggestion: `Consider splitting this section into a separate "${parsed.suggested_type}" document.`
      });
    }

    // If no drift sections given but document doesn't match, create one top-level finding
    if (findings.length === 0) {
      findings.push({
        ruleId: RULE_ID,
        message: `Content drifts from declared topic_type "${topicType}". Suggested: "${parsed.suggested_type}". ${parsed.reason}`,
        severity: "warning",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: 1,
        column: 1,
        source: "semantic",
        suggestion: `Consider reclassifying as "${parsed.suggested_type}" or reorganizing content.`
      });
    }
  }

  return { findings, inputTokens: response.inputTokens, outputTokens: response.outputTokens };
}
