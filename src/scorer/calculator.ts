import type { FileLintResult, Finding } from "../types.js";

const DEDUCTIONS: Record<Finding["severity"], number> = {
  error: 5,
  warning: 2,
  info: 0.5
};

export function calculateFileScore(findings: Finding[]): number {
  const score = findings.reduce((total, finding) => total - DEDUCTIONS[finding.severity], 100);
  return Math.max(0, Number(score.toFixed(1)));
}

export function calculateAggregateScore(files: FileLintResult[]): number {
  if (files.length === 0) {
    return 100;
  }

  const total = files.reduce((sum, file) => sum + file.score, 0);
  return Number((total / files.length).toFixed(1));
}