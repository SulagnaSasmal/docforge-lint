import type { Finding, ParsedDocument, SemanticConfig } from "../../types.js";
import { callLLM, parseJsonResponse } from "../provider.js";

export const RULE_ID = "semantic/ai-readiness-score";

interface AiReadinessResponse {
  score: number; // 0–100
  self_contained: boolean;
  clear_topic_boundaries: boolean;
  factual_density: string; // "high" | "medium" | "low"
  issues: string[];
}

function staticReadinessChecks(document: ParsedDocument): number {
  let score = 100;

  // Frontmatter completeness
  const fm = document.frontmatter;
  if (!fm["title"]) score -= 15;
  if (!fm["description"]) score -= 10;
  if (!fm["topic_type"]) score -= 10;

  // Heading structure
  const headings = (document.content.match(/^#{1,6}\s/gm) ?? []).length;
  if (headings === 0) score -= 10; // No headings = poor chunk boundaries

  // Word count (too short = low density; too long = poor topic boundaries)
  if (document.wordCount < 50) score -= 20;
  if (document.wordCount > 4000) score -= 10;

  return Math.max(0, score);
}

export async function runAiReadinessScoreRule(
  document: ParsedDocument,
  config: SemanticConfig
): Promise<{ findings: Finding[]; score: number; inputTokens: number; outputTokens: number }> {
  const staticScore = staticReadinessChecks(document);

  const prompt = `Assess how well this document would perform as RAG (Retrieval-Augmented Generation) source material.
Evaluate:
1. Is it self-contained (no dangling references like "as mentioned above")?
2. Clear topic boundaries (focused on one subject)?
3. Factual density (not padding)?
4. Would a language model find this useful as retrieved context?

Score from 0–100 (100 = excellent RAG source).
Respond with JSON:
{"score": number, "self_contained": boolean, "clear_topic_boundaries": boolean, "factual_density": "high"|"medium"|"low", "issues": [string]}

Document content:
---
${document.content.slice(0, 3000)}
---`;

  const response = await callLLM(config, prompt);
  let parsed: AiReadinessResponse;
  try {
    parsed = parseJsonResponse<AiReadinessResponse>(response.text);
  } catch {
    // Fall back to static score
    return {
      findings: [],
      score: staticScore,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens
    };
  }

  // Blend static (40%) and LLM (60%) scores
  const llmScore = typeof parsed.score === "number" ? Math.max(0, Math.min(100, parsed.score)) : 70;
  const blendedScore = Math.round(staticScore * 0.4 + llmScore * 0.6);

  const findings: Finding[] = [];

  if (Array.isArray(parsed.issues) && parsed.issues.length > 0) {
    for (const issue of parsed.issues) {
      findings.push({
        ruleId: RULE_ID,
        message: `AI readiness issue: ${issue}`,
        severity: "suggestion",
        filePath: document.filePath,
        relativePath: document.relativePath,
        line: 1,
        column: 1,
        source: "semantic",
        suggestion: "Improve document for use as RAG source material."
      });
    }
  }

  return {
    findings,
    score: blendedScore,
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens
  };
}
