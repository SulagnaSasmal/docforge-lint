import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdirSync, rmSync, existsSync } from "node:fs";
import path from "node:path";
import type { ParsedDocument, FileLintResult } from "../../src/types.js";
import { SEMANTIC_DEFAULTS } from "../../src/config/defaults.js";

// Mock the LLM provider globally so no real API calls happen
vi.mock("../../src/semantic/provider.js", () => ({
  callLLM: vi.fn(),
  parseJsonResponse: (text: string) => JSON.parse(text),
  testApiKey: vi.fn()
}));

// Mock credentials so tests don't touch the real ~/.dochealth
vi.mock("../../src/semantic/credentials.js", () => ({
  loadApiKey: vi.fn().mockReturnValue({ apiKey: "test-key", provider: "anthropic" }),
  saveApiKey: vi.fn(),
  deleteApiKey: vi.fn(),
  credentialsFilePath: vi.fn().mockReturnValue("/mock/.dochealth/credentials")
}));

import { callLLM } from "../../src/semantic/provider.js";
import { runSemanticAnalysis } from "../../src/semantic/runner.js";

const mockLLM = vi.mocked(callLLM);

const TMP = path.resolve("__tests__/tmp-runner");

function makeDoc(
  filePath: string,
  content: string,
  topicType = "concept"
): ParsedDocument {
  return {
    filePath,
    relativePath: path.basename(filePath),
    raw: content,
    content,
    frontmatter: { topic_type: topicType, title: "Test", description: "desc" },
    wordCount: 50
  };
}

function makeFileResult(filePath: string): FileLintResult {
  return {
    filePath,
    relativePath: path.basename(filePath),
    score: 100,
    wordCount: 50,
    findings: []
  };
}

beforeEach(() => {
  mkdirSync(TMP, { recursive: true });
  mockLLM.mockReset();
});

afterEach(() => {
  if (existsSync(TMP)) rmSync(TMP, { recursive: true });
});

describe("runSemanticAnalysis", () => {
  it("skips gracefully when no API key", async () => {
    const { loadApiKey } = await import("../../src/semantic/credentials.js");
    vi.mocked(loadApiKey).mockReturnValueOnce(null);

    const config = { ...SEMANTIC_DEFAULTS, api_key: undefined };
    const result = await runSemanticAnalysis([], [], config, TMP);
    expect(result.skipped).toBe(true);
    expect(result.warnings.some((w) => w.includes("no API key"))).toBe(true);
  });

  it("returns findings from semantic rules", async () => {
    // Mock LLM to return drift response for each call
    mockLLM.mockResolvedValue({
      text: JSON.stringify({ matches: false, suggested_type: "task", reason: "Has steps.", drift_sections: [{ start_line: 1, end_line: 5 }] }),
      inputTokens: 100,
      outputTokens: 40
    });

    const doc = makeDoc(path.join(TMP, "doc.md"), "# Doc\nStep 1. Step 2.", "concept");
    const fileResult = makeFileResult(path.join(TMP, "doc.md"));

    const result = await runSemanticAnalysis([doc], [fileResult], SEMANTIC_DEFAULTS, TMP);
    expect(result.skipped).toBe(false);
    const findings = result.fileResults.get(doc.filePath)?.findings ?? [];
    expect(findings.length).toBeGreaterThan(0);
  });

  it("uses cache on second run for same file", async () => {
    const driftResponse = {
      text: JSON.stringify({ matches: true, suggested_type: "concept", reason: "", drift_sections: [] }),
      inputTokens: 100,
      outputTokens: 30
    };
    // ai-readiness and other rules also call LLM — mock all
    mockLLM.mockResolvedValue(driftResponse);

    const config = { ...SEMANTIC_DEFAULTS, cache: { enabled: true, ttl_days: 7 } };
    const doc = makeDoc(path.join(TMP, "cached.md"), "# Concept\nSome concept content here.", "concept");
    const fileResult = makeFileResult(path.join(TMP, "cached.md"));

    // First run — hits LLM
    await runSemanticAnalysis([doc], [fileResult], config, TMP);
    const firstCallCount = mockLLM.mock.calls.length;

    mockLLM.mockReset();

    // Second run — should read from cache
    const result2 = await runSemanticAnalysis([doc], [fileResult], config, TMP);
    expect(mockLLM.mock.calls.length).toBe(0);
    expect(result2.usage.runsFromCache).toBeGreaterThan(0);
    expect(firstCallCount).toBeGreaterThan(0);
  });

  it("enforces budget cap and skips remaining files", async () => {
    mockLLM.mockResolvedValue({
      text: JSON.stringify({ matches: true, suggested_type: "concept", reason: "", drift_sections: [] }),
      inputTokens: 1_000_000, // very expensive — blows the budget after 1 file
      outputTokens: 1_000_000
    });

    const config = {
      ...SEMANTIC_DEFAULTS,
      budget: { max_cost_per_run: 0.001 }, // tiny cap
      cache: { enabled: false, ttl_days: 7 }
    };

    const docs = [
      makeDoc(path.join(TMP, "a.md"), "# A\nContent a.", "concept"),
      makeDoc(path.join(TMP, "b.md"), "# B\nContent b.", "concept"),
      makeDoc(path.join(TMP, "c.md"), "# C\nContent c.", "concept")
    ];
    const fileResults = docs.map((d) => makeFileResult(d.filePath));

    const result = await runSemanticAnalysis(docs, fileResults, config, TMP);
    expect(result.warnings.some((w) => w.includes("budget cap"))).toBe(true);
  });

  it("warns but continues on per-file LLM error", async () => {
    mockLLM.mockRejectedValue(new Error("API timeout"));

    const doc = makeDoc(path.join(TMP, "err.md"), "# Doc\nContent.", "concept");
    const fileResult = makeFileResult(path.join(TMP, "err.md"));

    const config = { ...SEMANTIC_DEFAULTS, cache: { enabled: false, ttl_days: 7 } };
    const result = await runSemanticAnalysis([doc], [fileResult], config, TMP);
    expect(result.warnings.some((w) => w.includes("Semantic analysis failed"))).toBe(true);
    expect(result.skipped).toBe(false);
  });

  it("tracks token usage", async () => {
    mockLLM.mockResolvedValue({
      text: JSON.stringify({ matches: true, suggested_type: "concept", reason: "", drift_sections: [] }),
      inputTokens: 200,
      outputTokens: 50
    });

    const doc = makeDoc(path.join(TMP, "track.md"), "# Concept\nContent here.", "concept");
    const fileResult = makeFileResult(path.join(TMP, "track.md"));
    const config = { ...SEMANTIC_DEFAULTS, cache: { enabled: false, ttl_days: 7 } };

    const result = await runSemanticAnalysis([doc], [fileResult], config, TMP);
    expect(result.usage.inputTokens).toBeGreaterThan(0);
    expect(result.usage.outputTokens).toBeGreaterThan(0);
    expect(result.usage.estimatedCostUsd).toBeGreaterThan(0);
  });
});
