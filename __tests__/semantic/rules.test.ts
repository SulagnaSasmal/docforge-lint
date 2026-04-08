import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ParsedDocument } from "../../src/types.js";
import { SEMANTIC_DEFAULTS } from "../../src/config/defaults.js";

// ── Mock the LLM provider so no real API calls are made ───────────────────────
vi.mock("../../src/semantic/provider.js", () => ({
  callLLM: vi.fn(),
  parseJsonResponse: (text: string) => JSON.parse(text),
  testApiKey: vi.fn().mockResolvedValue(true)
}));

import { callLLM } from "../../src/semantic/provider.js";
import { runTopicTypeDriftRule } from "../../src/semantic/rules/topic-type-drift.js";
import { runPrerequisiteCompletenessRule } from "../../src/semantic/rules/prerequisite-completeness.js";
import { runAudienceMismatchRule } from "../../src/semantic/rules/audience-mismatch.js";
import { runApiDocCompletenessRule } from "../../src/semantic/rules/api-doc-completeness.js";
import { runAiReadinessScoreRule } from "../../src/semantic/rules/ai-readiness-score.js";

const mockLLM = vi.mocked(callLLM);

function makeDoc(
  content: string,
  frontmatter: Record<string, unknown> = { topic_type: "concept", title: "Test", description: "desc" }
): ParsedDocument {
  return {
    filePath: "/test/doc.md",
    relativePath: "doc.md",
    raw: content,
    content,
    frontmatter,
    wordCount: content.split(/\s+/).length
  };
}

const cfg = SEMANTIC_DEFAULTS;

beforeEach(() => {
  mockLLM.mockReset();
});

// ── topic-type-drift ──────────────────────────────────────────────────────────

describe("topic-type-drift rule", () => {
  it("returns no findings when content matches topic_type", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({ matches: true, suggested_type: "concept", reason: "", drift_sections: [] }),
      inputTokens: 100,
      outputTokens: 30
    });
    const doc = makeDoc("# Overview\nThis explains the concept.", { topic_type: "concept" });
    const { findings } = await runTopicTypeDriftRule(doc, cfg);
    expect(findings).toHaveLength(0);
  });

  it("returns warning when content drifts from declared type", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        matches: false,
        suggested_type: "task",
        reason: "Contains step-by-step instructions.",
        drift_sections: [{ start_line: 5, end_line: 12 }]
      }),
      inputTokens: 150,
      outputTokens: 50
    });
    const doc = makeDoc("# Concept\nStep 1: do this.\nStep 2: do that.", { topic_type: "concept" });
    const { findings } = await runTopicTypeDriftRule(doc, cfg);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe("warning");
    expect(findings[0]!.ruleId).toBe("semantic/topic-type-drift");
    expect(findings[0]!.line).toBe(5);
    expect(findings[0]!.message).toContain("task");
  });

  it("skips when no topic_type in frontmatter", async () => {
    const doc = makeDoc("# Doc", {});
    const { findings, inputTokens } = await runTopicTypeDriftRule(doc, cfg);
    expect(findings).toHaveLength(0);
    expect(inputTokens).toBe(0);
    expect(mockLLM).not.toHaveBeenCalled();
  });

  it("creates top-level finding when no drift_sections provided", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        matches: false,
        suggested_type: "reference",
        reason: "Mostly tables.",
        drift_sections: []
      }),
      inputTokens: 100,
      outputTokens: 30
    });
    const doc = makeDoc("# API\n| col | val |", { topic_type: "concept" });
    const { findings } = await runTopicTypeDriftRule(doc, cfg);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.line).toBe(1);
  });

  it("returns no findings on malformed JSON response", async () => {
    mockLLM.mockResolvedValueOnce({ text: "not json at all", inputTokens: 50, outputTokens: 5 });
    const doc = makeDoc("# Doc", { topic_type: "concept" });
    const { findings } = await runTopicTypeDriftRule(doc, cfg);
    expect(findings).toHaveLength(0);
  });
});

// ── prerequisite-completeness ─────────────────────────────────────────────────

describe("prerequisite-completeness rule", () => {
  it("skips non-task documents", async () => {
    const doc = makeDoc("# Concept", { topic_type: "concept" });
    const { findings } = await runPrerequisiteCompletenessRule(doc, cfg);
    expect(findings).toHaveLength(0);
    expect(mockLLM).not.toHaveBeenCalled();
  });

  it("returns finding for missing prerequisites", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        has_prerequisites_section: false,
        missing_prerequisites: ["Node.js 20+", "npm"],
        assumed_knowledge: []
      }),
      inputTokens: 100,
      outputTokens: 40
    });
    const doc = makeDoc("# Install\nRun npm install.", { topic_type: "task" });
    const { findings } = await runPrerequisiteCompletenessRule(doc, cfg);
    expect(findings.some((f) => f.message.includes("Node.js 20+"))).toBe(true);
    expect(findings[0]!.ruleId).toBe("semantic/prerequisite-completeness");
  });

  it("returns no findings when prerequisites are present", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        has_prerequisites_section: true,
        missing_prerequisites: [],
        assumed_knowledge: []
      }),
      inputTokens: 100,
      outputTokens: 30
    });
    const doc = makeDoc("# Install\n## Prerequisites\n- Node.js\nRun npm install.", { topic_type: "task" });
    const { findings } = await runPrerequisiteCompletenessRule(doc, cfg);
    expect(findings).toHaveLength(0);
  });
});

// ── audience-mismatch ─────────────────────────────────────────────────────────

describe("audience-mismatch rule", () => {
  it("returns no findings for consistent audience", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({ consistent: true, primary_level: "intermediate", mismatched_sections: [] }),
      inputTokens: 80,
      outputTokens: 20
    });
    const doc = makeDoc("# Guide\nThis is consistent content.");
    const { findings } = await runAudienceMismatchRule(doc, cfg);
    expect(findings).toHaveLength(0);
  });

  it("flags mismatched sections as suggestion", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        consistent: false,
        primary_level: "beginner",
        mismatched_sections: [
          { start_line: 10, end_line: 15, level: "expert", reason: "Uses advanced jargon." }
        ]
      }),
      inputTokens: 120,
      outputTokens: 50
    });
    const doc = makeDoc("# Guide\nBeginner content.\nAdvanced jargon here.");
    const { findings } = await runAudienceMismatchRule(doc, cfg);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe("suggestion");
    expect(findings[0]!.line).toBe(10);
    expect(findings[0]!.ruleId).toBe("semantic/audience-mismatch");
  });
});

// ── api-doc-completeness ──────────────────────────────────────────────────────

describe("api-doc-completeness rule", () => {
  it("skips non-reference documents", async () => {
    const doc = makeDoc("# Task\nDo this.", { topic_type: "task" });
    const { findings } = await runApiDocCompletenessRule(doc, cfg);
    expect(findings).toHaveLength(0);
    expect(mockLLM).not.toHaveBeenCalled();
  });

  it("skips reference docs without API patterns", async () => {
    const doc = makeDoc("# Glossary\nTerms and definitions.", { topic_type: "reference" });
    const { findings } = await runApiDocCompletenessRule(doc, cfg);
    expect(findings).toHaveLength(0);
    expect(mockLLM).not.toHaveBeenCalled();
  });

  it("flags missing API documentation items as error", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        is_api_reference: true,
        checklist: [
          { check: "Parameters described", present: true, notes: "" },
          { check: "Error responses", present: false, notes: "No error codes listed." },
          { check: "Examples", present: false, notes: "No request/response examples." }
        ]
      }),
      inputTokens: 200,
      outputTokens: 80
    });
    const content = "# API endpoint\nHTTP GET /users\n## Parameters\nid: string";
    const doc = makeDoc(content, { topic_type: "reference" });
    const { findings } = await runApiDocCompletenessRule(doc, cfg);
    expect(findings).toHaveLength(2);
    expect(findings.every((f) => f.severity === "error")).toBe(true);
    expect(findings[0]!.ruleId).toBe("semantic/api-doc-completeness");
  });
});

// ── ai-readiness-score ────────────────────────────────────────────────────────

describe("ai-readiness-score rule", () => {
  it("returns blended score and findings for issues", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        score: 60,
        self_contained: false,
        clear_topic_boundaries: true,
        factual_density: "medium",
        issues: ["References external context without explanation."]
      }),
      inputTokens: 150,
      outputTokens: 60
    });
    const doc = makeDoc("# Doc\n## Section\nSee earlier docs for context.");
    const { findings, score } = await runAiReadinessScoreRule(doc, cfg);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.ruleId).toBe("semantic/ai-readiness-score");
    expect(findings[0]!.severity).toBe("suggestion");
    expect(typeof score).toBe("number");
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("returns a score even on LLM parse failure", async () => {
    mockLLM.mockResolvedValueOnce({ text: "invalid", inputTokens: 50, outputTokens: 5 });
    const doc = makeDoc("# Doc\n## Section\nContent here.", { title: "Doc", description: "d", topic_type: "concept" });
    const { findings, score } = await runAiReadinessScoreRule(doc, cfg);
    expect(findings).toHaveLength(0);
    expect(typeof score).toBe("number");
  });

  it("returns no findings when no issues reported", async () => {
    mockLLM.mockResolvedValueOnce({
      text: JSON.stringify({
        score: 92,
        self_contained: true,
        clear_topic_boundaries: true,
        factual_density: "high",
        issues: []
      }),
      inputTokens: 120,
      outputTokens: 40
    });
    const doc = makeDoc("# Doc\n## S1\nContent.", { title: "Doc", description: "d", topic_type: "concept" });
    const { findings } = await runAiReadinessScoreRule(doc, cfg);
    expect(findings).toHaveLength(0);
  });
});
