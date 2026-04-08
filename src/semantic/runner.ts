import type { FileLintResult, Finding, ParsedDocument, SemanticConfig, TokenUsage } from "../types.js";
import { SEMANTIC_DEFAULTS } from "../config/defaults.js";
import { loadApiKey } from "./credentials.js";
import {
  cacheKey,
  readCacheEntry,
  writeCacheEntry,
  appendUsage,
  type SemanticRuleResult
} from "./cache.js";
import {
  createBudgetTracker,
  addTokens,
  isBudgetExceeded,
  type BudgetTracker
} from "./cost.js";
import { runTopicTypeDriftRule } from "./rules/topic-type-drift.js";
import { runPrerequisiteCompletenessRule } from "./rules/prerequisite-completeness.js";
import { runAudienceMismatchRule } from "./rules/audience-mismatch.js";
import { runApiDocCompletenessRule } from "./rules/api-doc-completeness.js";
import { runAiReadinessScoreRule } from "./rules/ai-readiness-score.js";

export interface SemanticRunResult {
  fileResults: Map<string, { findings: Finding[]; aiReadinessScore?: number }>;
  usage: TokenUsage;
  warnings: string[];
  skipped: boolean;
}

function resolveSemanticConfig(partial?: SemanticConfig): SemanticConfig {
  if (!partial) return SEMANTIC_DEFAULTS;
  return {
    ...SEMANTIC_DEFAULTS,
    ...partial,
    rules: { ...SEMANTIC_DEFAULTS.rules, ...(partial.rules ?? {}) },
    cache: { ...SEMANTIC_DEFAULTS.cache, ...(partial.cache ?? {}) },
    budget: { ...SEMANTIC_DEFAULTS.budget, ...(partial.budget ?? {}) }
  };
}

async function runRulesForDocument(
  document: ParsedDocument,
  config: SemanticConfig,
  tracker: BudgetTracker,
  cwd: string
): Promise<{ findings: Finding[]; aiReadinessScore?: number; rulesRanFromLLM: number }> {
  const allFindings: Finding[] = [];
  let aiReadinessScore: number | undefined;
  let rulesRanFromLLM = 0;
  const rules = config.rules;
  const model = config.model;
  const ttlDays = config.cache.ttl_days;
  const cacheEnabled = config.cache.enabled;

  async function runCached<T extends { findings: Finding[]; inputTokens: number; outputTokens: number; score?: number }>(
    ruleId: string,
    fn: () => Promise<T>
  ): Promise<T | null> {
    if (isBudgetExceeded(tracker)) return null;

    const key = cacheKey(document.raw, ruleId, model);

    if (cacheEnabled) {
      const cached = readCacheEntry(cwd, key, ttlDays);
      if (cached?.results[ruleId]) {
        const r = cached.results[ruleId]!;
        tracker.runsFromCache++;
        return { findings: r.findings, inputTokens: 0, outputTokens: 0, score: r.score } as T;
      }
    }

    const result = await fn();
    rulesRanFromLLM++;

    if (cacheEnabled) {
      const entry = {
        timestamp: Date.now(),
        model,
        results: {
          [ruleId]: {
            findings: result.findings,
            tokens: { input: result.inputTokens, output: result.outputTokens },
            score: result.score
          } satisfies SemanticRuleResult
        }
      };
      writeCacheEntry(cwd, key, entry);
    }

    addTokens(tracker, result.inputTokens, result.outputTokens);
    return result;
  }

  if (rules["topic-type-drift"]) {
    const r = await runCached("semantic/topic-type-drift", () => runTopicTypeDriftRule(document, config));
    if (r) allFindings.push(...r.findings);
  }

  if (rules["prerequisite-completeness"]) {
    const r = await runCached("semantic/prerequisite-completeness", () =>
      runPrerequisiteCompletenessRule(document, config)
    );
    if (r) allFindings.push(...r.findings);
  }

  if (rules["audience-mismatch"]) {
    const r = await runCached("semantic/audience-mismatch", () => runAudienceMismatchRule(document, config));
    if (r) allFindings.push(...r.findings);
  }

  if (rules["api-doc-completeness"]) {
    const r = await runCached("semantic/api-doc-completeness", () =>
      runApiDocCompletenessRule(document, config)
    );
    if (r) allFindings.push(...r.findings);
  }

  if (rules["ai-readiness-score"]) {
    const r = await runCached("semantic/ai-readiness-score", () =>
      runAiReadinessScoreRule(document, config)
    );
    if (r) {
      allFindings.push(...r.findings);
      aiReadinessScore = r.score;
    }
  }

  return { findings: allFindings, aiReadinessScore, rulesRanFromLLM };
}

export async function runSemanticAnalysis(
  documents: ParsedDocument[],
  fileResults: FileLintResult[],
  configInput: SemanticConfig | undefined,
  cwd: string
): Promise<SemanticRunResult> {
  const config = resolveSemanticConfig(configInput);
  const warnings: string[] = [];

  // Resolve API key
  const storedKey = config.api_key ?? loadApiKey()?.apiKey ?? process.env["DOCHEALTH_API_KEY"];
  if (!storedKey) {
    warnings.push(
      "Semantic analysis skipped: no API key found. Run `dochealth auth set <key>` or set DOCHEALTH_API_KEY."
    );
    return {
      fileResults: new Map(),
      usage: { inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0, runsFromCache: 0 },
      warnings,
      skipped: true
    };
  }

  // Inject resolved key so provider doesn't re-look it up
  const resolvedConfig: SemanticConfig = { ...config, api_key: storedKey };

  const tracker = createBudgetTracker(config.model, config.budget.max_cost_per_run);
  const resultMap = new Map<string, { findings: Finding[]; aiReadinessScore?: number }>();

  // 5-minute overall timeout
  const RUN_TIMEOUT_MS = 5 * 60 * 1000;
  const started = Date.now();

  for (const doc of documents) {
    if (Date.now() - started > RUN_TIMEOUT_MS) {
      warnings.push("Semantic analysis timed out (5 minutes). Remaining files skipped.");
      break;
    }

    if (isBudgetExceeded(tracker)) {
      warnings.push(
        `Semantic budget cap $${config.budget.max_cost_per_run} reached. Remaining files skipped.`
      );
      break;
    }

    try {
      const { findings, aiReadinessScore } = await runRulesForDocument(doc, resolvedConfig, tracker, cwd);
      resultMap.set(doc.filePath, { findings, aiReadinessScore });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`Semantic analysis failed for ${doc.relativePath}: ${msg}`);
      resultMap.set(doc.filePath, { findings: [] });
    }
  }

  // Persist cumulative usage
  appendUsage(cwd, tracker.inputTokens, tracker.outputTokens, tracker.usedCostUsd);

  const usage: TokenUsage = {
    inputTokens: tracker.inputTokens,
    outputTokens: tracker.outputTokens,
    estimatedCostUsd: tracker.usedCostUsd,
    runsFromCache: tracker.runsFromCache
  };

  return { fileResults: resultMap, usage, warnings, skipped: false };
}
