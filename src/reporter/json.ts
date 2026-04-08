import type { LintSummary } from "../types.js";

export function renderJson(summary: LintSummary): string {
  return JSON.stringify(summary, null, 2);
}
