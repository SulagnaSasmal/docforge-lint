import { readUsage, clearUsage } from "../semantic/cache.js";

export function runUsageCommand(cwd = process.cwd(), reset = false): void {
  if (reset) {
    clearUsage(cwd);
    process.stdout.write("✓ Cumulative usage reset.\n");
    return;
  }

  const record = readUsage(cwd);
  const cost = record.totalEstimatedCostUsd.toFixed(4);
  process.stdout.write(
    [
      `Cumulative semantic token usage`,
      `  Runs:          ${record.runCount}`,
      `  Input tokens:  ${record.totalInputTokens.toLocaleString()}`,
      `  Output tokens: ${record.totalOutputTokens.toLocaleString()}`,
      `  Est. cost:     $${cost}`,
      `  Last updated:  ${record.lastUpdated}`
    ].join("\n") + "\n"
  );
}
