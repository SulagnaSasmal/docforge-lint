import { describe, it, expect } from "vitest";
import { calculateFileScore } from "../../src/scorer/calculator.js";
import { calculateAggregateScore } from "../../src/scorer/aggregator.js";
import { passesThreshold } from "../../src/scorer/threshold.js";
import type { Finding, FileLintResult } from "../../src/types.js";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";

const W = DEFAULT_CONFIG.score.weights;

function makeFinding(severity: Finding["severity"]): Finding {
  return {
    ruleId: "test/rule",
    message: "Test",
    severity,
    filePath: "/f.md",
    relativePath: "f.md",
    line: 1,
    column: 1,
    source: "structural"
  };
}

describe("calculateFileScore", () => {
  it("returns 100 for no findings", () => {
    expect(calculateFileScore([], W)).toBe(100);
  });

  it("deducts 5 per error", () => {
    expect(calculateFileScore([makeFinding("error")], W)).toBe(95);
  });

  it("deducts 2 per warning", () => {
    expect(calculateFileScore([makeFinding("warning")], W)).toBe(98);
  });

  it("deducts 0.5 per suggestion", () => {
    expect(calculateFileScore([makeFinding("suggestion")], W)).toBe(99.5);
  });

  it("floors at 0", () => {
    const findings = Array.from({ length: 25 }, () => makeFinding("error"));
    expect(calculateFileScore(findings, W)).toBe(0);
  });

  it("accumulates mixed findings", () => {
    const findings = [
      makeFinding("error"),    // -5
      makeFinding("warning"),  // -2
      makeFinding("suggestion") // -0.5
    ];
    expect(calculateFileScore(findings, W)).toBe(92.5);
  });
});

describe("calculateAggregateScore", () => {
  it("returns 100 for empty file list", () => {
    expect(calculateAggregateScore([])).toBe(100);
  });

  it("returns file score when single file", () => {
    const files: FileLintResult[] = [
      { filePath: "/a.md", relativePath: "a.md", score: 75, wordCount: 100, findings: [] }
    ];
    expect(calculateAggregateScore(files)).toBe(75);
  });

  it("averages multiple files", () => {
    const files: FileLintResult[] = [
      { filePath: "/a.md", relativePath: "a.md", score: 80, wordCount: 100, findings: [] },
      { filePath: "/b.md", relativePath: "b.md", score: 60, wordCount: 200, findings: [] }
    ];
    expect(calculateAggregateScore(files)).toBe(70);
  });
});

describe("passesThreshold", () => {
  it("passes when score equals threshold", () => {
    expect(passesThreshold(80, 80)).toBe(true);
  });

  it("passes when score is above threshold", () => {
    expect(passesThreshold(95, 80)).toBe(true);
  });

  it("fails when score is below threshold", () => {
    expect(passesThreshold(79.9, 80)).toBe(false);
  });
});
