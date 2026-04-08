import { describe, it, expect } from "vitest";
import { scoreRisk } from "../../src/drift/scorer.js";
import type { CodeChange, DriftConfig } from "../../src/types.js";

const cfg: DriftConfig = {
  enabled: true,
  code_dir: "./src",
  docs_dir: "./docs",
  mapping_file: ".dochealth-drift.json",
  strategies: { explicit: true, conventional: true, frontmatter: true },
  risk_thresholds: { high_days_stale: 90, medium_days_stale: 30 },
  notifications: { github_issues: false, slack_webhook: null },
  ignore_code: []
};

function makeChange(overrides: Partial<CodeChange> = {}): CodeChange {
  return {
    file: "src/api/users.ts",
    changeType: "modified",
    commits: [{ hash: "abc1234", date: "2026-04-01T00:00:00Z", message: "update", author: "Dev" }],
    diffClassification: "implementation",
    newExports: [],
    removedExports: [],
    signatureChanged: false,
    ...overrides
  };
}

describe("scoreRisk", () => {
  it("returns HIGH when signatureChanged is true", () => {
    const { riskLevel } = scoreRisk([makeChange({ signatureChanged: true })], 5, cfg);
    expect(riskLevel).toBe("HIGH");
  });

  it("returns HIGH when exports are removed", () => {
    const { riskLevel } = scoreRisk(
      [makeChange({ removedExports: ["createUser", "deleteUser"] })],
      5,
      cfg
    );
    expect(riskLevel).toBe("HIGH");
  });

  it("returns HIGH for api-change diff classification", () => {
    const { riskLevel } = scoreRisk(
      [makeChange({ diffClassification: "api-change" })],
      5,
      cfg
    );
    expect(riskLevel).toBe("HIGH");
  });

  it("returns HIGH when commit count exceeds 5", () => {
    const commits = Array.from({ length: 6 }, (_, i) => ({
      hash: `abc${i}`,
      date: "2026-04-01T00:00:00Z",
      message: "fix",
      author: "Dev"
    }));
    const { riskLevel } = scoreRisk([makeChange({ commits })], 5, cfg);
    expect(riskLevel).toBe("HIGH");
  });

  it("returns MEDIUM for new exports", () => {
    const { riskLevel } = scoreRisk(
      [makeChange({ newExports: ["newHelper"] })],
      5,
      cfg
    );
    expect(riskLevel).toBe("MEDIUM");
  });

  it("returns MEDIUM for implementation changes", () => {
    const { riskLevel } = scoreRisk(
      [makeChange({ diffClassification: "implementation" })],
      5,
      cfg
    );
    expect(riskLevel).toBe("MEDIUM");
  });

  it("returns LOW for format-only changes under thresholds", () => {
    const { riskLevel } = scoreRisk(
      [makeChange({ diffClassification: "format" })],
      5,
      cfg
    );
    expect(riskLevel).toBe("LOW");
  });

  it("escalates LOW → MEDIUM when doc is stale past medium threshold", () => {
    const { riskLevel } = scoreRisk(
      [makeChange({ diffClassification: "format" })],
      45,  // > 30 days
      cfg
    );
    expect(riskLevel).toBe("MEDIUM");
  });

  it("escalates MEDIUM → HIGH when doc is stale past high threshold", () => {
    const { riskLevel } = scoreRisk(
      [makeChange({ diffClassification: "implementation" })],
      95,  // > 90 days
      cfg
    );
    expect(riskLevel).toBe("HIGH");
  });

  it("always returns at least one reason", () => {
    const { reasons } = scoreRisk([makeChange()], 5, cfg);
    expect(reasons.length).toBeGreaterThan(0);
  });

  it("includes staleness reason when escalation occurs", () => {
    const { reasons } = scoreRisk(
      [makeChange({ diffClassification: "format" })],
      100,
      cfg
    );
    expect(reasons.some((r) => r.includes("days"))).toBe(true);
  });

  it("includes removed export names in reasons", () => {
    const { reasons } = scoreRisk(
      [makeChange({ removedExports: ["oldFunc"] })],
      5,
      cfg
    );
    expect(reasons.some((r) => r.includes("oldFunc"))).toBe(true);
  });
});
