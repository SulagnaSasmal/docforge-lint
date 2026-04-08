import type { Finding, ParsedDocument, SemanticConfig } from "../../types.js";
import { callLLM, parseJsonResponse } from "../provider.js";

export const RULE_ID = "semantic/audience-mismatch";

interface MismatchedSection {
  start_line: number;
  end_line: number;
  level: string;
  reason: string;
}

interface AudienceResponse {
  consistent: boolean;
  primary_level: string;
  mismatched_sections: MismatchedSection[];
}

export async function runAudienceMismatchRule(
  document: ParsedDocument,
  config: SemanticConfig
): Promise<{ findings: Finding[]; inputTokens: number; outputTokens: number }> {
  const prompt = `Analyze the reading level and assumed expertise in this technical document.
Does it maintain a consistent audience level throughout?
Flag sections where the complexity jumps significantly.
Respond with JSON:
{"consistent": boolean, "primary_level": string, "mismatched_sections": [{"start_line": number, "end_line": number, "level": string, "reason": string}]}

Document content:
---
${document.content.slice(0, 3000)}
---`;

  const response = await callLLM(config, prompt);
  let parsed: AudienceResponse;
  try {
    parsed = parseJsonResponse<AudienceResponse>(response.text);
  } catch {
    return { findings: [], inputTokens: response.inputTokens, outputTokens: response.outputTokens };
  }

  const findings: Finding[] = [];

  if (!parsed.consistent && Array.isArray(parsed.mismatched_sections)) {
    for (const section of parsed.mismatched_sections) {
      findings.push({
        ruleId: RULE_ID,
        message: `Audience level shifts to "${section.level}" at line ${section.start_line}–${section.end_line} (primary level: "${parsed.primary_level}"): ${section.reason}`,
        severity: "suggestion",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: section.start_line ?? 1,
        column: 1,
        source: "semantic",
        suggestion: `Rewrite this section for a "${parsed.primary_level}" audience to maintain consistency.`
      });
    }
  }

  return { findings, inputTokens: response.inputTokens, outputTokens: response.outputTokens };
}
