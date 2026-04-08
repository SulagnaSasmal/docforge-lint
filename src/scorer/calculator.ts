import type { Finding, ScoreWeights } from "../types.js";

export const DEFAULT_WEIGHTS: ScoreWeights = {
  error: -5,
  warning: -2,
  suggestion: -0.5
};

export function calculateFileScore(findings: Finding[], weights: ScoreWeights = DEFAULT_WEIGHTS): number {
  const deduction = findings.reduce((total, finding) => {
    const weight = weights[finding.severity] ?? 0;
    return total + weight; // weights are already negative
  }, 0);
  const score = 100 + deduction;
  return Math.max(0, Number(score.toFixed(1)));
}
