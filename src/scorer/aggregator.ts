import type { FileLintResult } from "../types.js";

export function calculateAggregateScore(files: FileLintResult[]): number {
  if (files.length === 0) return 100;
  const total = files.reduce((sum, file) => sum + file.score, 0);
  return Number((total / files.length).toFixed(1));
}
