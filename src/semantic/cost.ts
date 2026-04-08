// Cost estimation per million tokens (approximate, as of 2025)
const COST_TABLE: Record<string, { input: number; output: number }> = {
  // Anthropic
  "claude-sonnet-4-20250514": { input: 3.0, output: 15.0 },
  "claude-opus-4-20250514": { input: 15.0, output: 75.0 },
  "claude-haiku-4-20250514": { input: 0.8, output: 4.0 },
  // OpenAI
  "gpt-4o": { input: 2.5, output: 10.0 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4-turbo": { input: 10.0, output: 30.0 }
};

const FALLBACK_COST = { input: 3.0, output: 15.0 };

export function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const rates = COST_TABLE[model] ?? FALLBACK_COST;
  const cost = (inputTokens / 1_000_000) * rates.input + (outputTokens / 1_000_000) * rates.output;
  return Math.round(cost * 100_000) / 100_000; // 5 decimal places
}

export interface BudgetTracker {
  model: string;
  maxCostUsd: number;
  usedCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  runsFromCache: number;
}

export function createBudgetTracker(model: string, maxCostUsd: number): BudgetTracker {
  return { model, maxCostUsd, usedCostUsd: 0, inputTokens: 0, outputTokens: 0, runsFromCache: 0 };
}

export function addTokens(
  tracker: BudgetTracker,
  inputTokens: number,
  outputTokens: number
): void {
  tracker.inputTokens += inputTokens;
  tracker.outputTokens += outputTokens;
  tracker.usedCostUsd += estimateCost(tracker.model, inputTokens, outputTokens);
}

export function isBudgetExceeded(tracker: BudgetTracker): boolean {
  return tracker.usedCostUsd >= tracker.maxCostUsd;
}

export function formatCostSummary(tracker: BudgetTracker): string {
  const cost = tracker.usedCostUsd.toFixed(4);
  const cached = tracker.runsFromCache > 0 ? ` (${tracker.runsFromCache} from cache)` : "";
  return `Semantic analysis: ~$${cost} (${tracker.inputTokens.toLocaleString()} input tokens, ${tracker.outputTokens.toLocaleString()} output tokens)${cached}`;
}
