import type { Finding, ParsedDocument, SemanticConfig } from "../../types.js";
import { callLLM, parseJsonResponse } from "../provider.js";

export const RULE_ID = "semantic/api-doc-completeness";

interface ChecklistItem {
  check: string;
  present: boolean;
  notes: string;
}

interface ApiCompletenessResponse {
  is_api_reference: boolean;
  checklist: ChecklistItem[];
}

function isApiReferenceDoc(document: ParsedDocument): boolean {
  const type = document.frontmatter["topic_type"];
  if (type !== "reference") return false;

  // Heuristic: look for API-like heading patterns or tags
  const apiPatterns = [
    /\bAPI\b/i,
    /\bendpoint\b/i,
    /\bparameter[s]?\b/i,
    /\bresponse\b/i,
    /\brequest\b/i,
    /\bHTTP\b/i,
    /\bREST\b/i,
    /\bGraphQL\b/i
  ];
  return apiPatterns.some((p) => p.test(document.content));
}

export async function runApiDocCompletenessRule(
  document: ParsedDocument,
  config: SemanticConfig
): Promise<{ findings: Finding[]; inputTokens: number; outputTokens: number }> {
  if (!isApiReferenceDoc(document)) {
    return { findings: [], inputTokens: 0, outputTokens: 0 };
  }

  const prompt = `This is an API reference document. Assess its completeness.
Check whether the following are documented:
1. All parameters described (name, type, required/optional, description)
2. Error responses and status codes
3. Request/response examples
4. Authentication requirements
5. Rate limits (if applicable)

Respond with JSON:
{"is_api_reference": boolean, "checklist": [{"check": string, "present": boolean, "notes": string}]}

Document content:
---
${document.content.slice(0, 3000)}
---`;

  const response = await callLLM(config, prompt);
  let parsed: ApiCompletenessResponse;
  try {
    parsed = parseJsonResponse<ApiCompletenessResponse>(response.text);
  } catch {
    return { findings: [], inputTokens: response.inputTokens, outputTokens: response.outputTokens };
  }

  const findings: Finding[] = [];

  if (parsed.is_api_reference && Array.isArray(parsed.checklist)) {
    const missing = parsed.checklist.filter((item) => !item.present);
    for (const item of missing) {
      findings.push({
        ruleId: RULE_ID,
        message: `API reference missing: ${item.check}. ${item.notes}`,
        severity: "error",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: 1,
        column: 1,
        source: "semantic",
        suggestion: `Add a section documenting: ${item.check}`
      });
    }
  }

  return { findings, inputTokens: response.inputTokens, outputTokens: response.outputTokens };
}
