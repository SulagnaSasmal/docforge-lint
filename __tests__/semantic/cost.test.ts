import { describe, it, expect } from "vitest";
import {
  estimateCost,
  createBudgetTracker,
  addTokens,
  isBudgetExceeded,
  formatCostSummary
} from "../../src/semantic/cost.js";

describe("estimateCost", () => {
  it("returns 0 for zero tokens", () => {
    expect(estimateCost("claude-sonnet-4-20250514", 0, 0)).toBe(0);
  });

  it("calculates cost for known model", () => {
    // claude-sonnet-4: $3/M input, $15/M output
    const cost = estimateCost("claude-sonnet-4-20250514", 1_000_000, 1_000_000);
    expect(cost).toBeCloseTo(18.0, 2);
  });

  it("uses fallback rates for unknown model", () => {
    const known = estimateCost("claude-sonnet-4-20250514", 100, 50);
    const unknown = estimateCost("unknown-model-xyz", 100, 50);
    expect(unknown).toBeGreaterThan(0);
    // Same rates as claude-sonnet (fallback = {3, 15})
    expect(unknown).toBeCloseTo(known, 5);
  });
});

describe("BudgetTracker", () => {
  it("starts with zero usage", () => {
    const t = createBudgetTracker("claude-sonnet-4-20250514", 0.5);
    expect(t.usedCostUsd).toBe(0);
    expect(t.inputTokens).toBe(0);
    expect(isBudgetExceeded(t)).toBe(false);
  });

  it("accumulates tokens and cost", () => {
    const t = createBudgetTracker("claude-sonnet-4-20250514", 1.0);
    addTokens(t, 1000, 200);
    expect(t.inputTokens).toBe(1000);
    expect(t.outputTokens).toBe(200);
    expect(t.usedCostUsd).toBeGreaterThan(0);
  });

  it("detects budget exceeded", () => {
    const t = createBudgetTracker("claude-sonnet-4-20250514", 0.00001);
    addTokens(t, 10_000, 5_000);
    expect(isBudgetExceeded(t)).toBe(true);
  });

  it("does not flag exceeded when under budget", () => {
    const t = createBudgetTracker("claude-sonnet-4-20250514", 100.0);
    addTokens(t, 100, 50);
    expect(isBudgetExceeded(t)).toBe(false);
  });

  it("formatCostSummary returns descriptive string", () => {
    const t = createBudgetTracker("claude-sonnet-4-20250514", 0.5);
    addTokens(t, 1000, 300);
    const summary = formatCostSummary(t);
    expect(summary).toContain("Semantic analysis:");
    expect(summary).toContain("input tokens");
    expect(summary).toContain("output tokens");
  });

  it("formatCostSummary includes cache count when > 0", () => {
    const t = createBudgetTracker("claude-sonnet-4-20250514", 0.5);
    t.runsFromCache = 3;
    const summary = formatCostSummary(t);
    expect(summary).toContain("3 from cache");
  });
});
