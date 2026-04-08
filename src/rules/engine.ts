import type {
  DocHealthConfig,
  FileLintResult,
  Finding,
  LintCommandOptions,
  LintSummary,
  ParsedDocument,
  ProjectStats,
  RuleContext,
  RuleViolation,
  Severity
} from "../types.js";
import { loadConfig } from "../config/loader.js";
import { getTargetFiles } from "../parser/discovery.js";
import { parseMarkdownFile } from "../parser/frontmatter.js";
import { validateFrontmatter } from "../parser/validator.js";
import { calculateFileScore } from "../scorer/calculator.js";
import { calculateAggregateScore } from "../scorer/aggregator.js";
import { passesThreshold } from "../scorer/threshold.js";
import { runTaskFirstRule } from "./structural/task-first.js";
import { runHeadingHierarchyRule } from "./structural/heading-hierarchy.js";
import { runStandaloneContextRule } from "./structural/standalone-context.js";
import { runProgressiveDisclosureRule } from "./structural/progressive-disclosure.js";
import { runTerminologyRule } from "./terminology/checker.js";
import { runVale } from "./vale-bridge/runner.js";
import { runSemanticAnalysis } from "../semantic/runner.js";
import { appendHistory, readHistory } from "../semantic/cache.js";
import { formatCostSummary } from "../semantic/cost.js";

function deduplicateFindings(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.ruleId}:${f.line}:${f.column}:${f.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildTopViolatedRules(files: FileLintResult[]): RuleViolation[] {
  const counts = new Map<string, number>();
  for (const file of files) {
    for (const finding of file.findings) {
      counts.set(finding.ruleId, (counts.get(finding.ruleId) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([ruleId, count]) => ({ ruleId, count }));
}

function buildProjectStats(files: FileLintResult[], aggregateScore: number): ProjectStats {
  const findingsBySeverity: Record<Severity, number> = { error: 0, warning: 0, suggestion: 0 };
  const filesByTopicType: Record<string, number> = {};

  for (const file of files) {
    for (const finding of file.findings) {
      findingsBySeverity[finding.severity] += 1;
    }
    if (file.topicType) {
      filesByTopicType[file.topicType] = (filesByTopicType[file.topicType] ?? 0) + 1;
    }
  }

  const lowestScoringFiles = [...files]
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);

  return {
    totalFiles: files.length,
    totalWords: files.reduce((sum, f) => sum + f.wordCount, 0),
    filesByTopicType,
    averageScore: aggregateScore,
    findingsBySeverity,
    topViolatedRules: buildTopViolatedRules(files),
    lowestScoringFiles
  };
}

function shouldRunVale(config: DocHealthConfig, noVale: boolean): boolean {
  if (noVale) return false;
  if (config.rules.vale === false) return false;
  return true; // "auto" or true — runner will skip if Vale is not installed
}

function runStructuralRules(document: ParsedDocument, context: RuleContext, filter?: string): Finding[] {
  const rules: Array<(doc: ParsedDocument, ctx: RuleContext) => Finding[]> = [
    runTaskFirstRule,
    runHeadingHierarchyRule,
    runStandaloneContextRule,
    runProgressiveDisclosureRule
  ];

  return rules
    .filter((rule) => !filter || rule.name.includes(filter.replace("structural/", "").replace(/-/g, "")))
    .flatMap((rule) => rule(document, context));
}

export async function lintProject(options: LintCommandOptions): Promise<LintSummary> {
  const configResult = loadConfig(options.cwd, options.threshold, options.configPath);
  const config = configResult.config;

  const files = getTargetFiles(config, options.cwd, options.filePath, options.ignoreGlobs ?? []);
  const documents: ParsedDocument[] = files.map((fp) => parseMarkdownFile(fp, options.cwd));

  // Vale bridge
  const valeEnabled = shouldRunVale(config, options.noVale ?? false);
  const valeResult = valeEnabled
    ? runVale(files, options.cwd, options.fix)
    : { findings: [], warnings: [], skipped: false };

  const valeMap = new Map<string, Finding[]>();
  for (const finding of valeResult.findings) {
    const existing = valeMap.get(finding.filePath) ?? [];
    existing.push(finding);
    valeMap.set(finding.filePath, existing);
  }

  const context: RuleContext = {
    cwd: options.cwd,
    config,
    fix: options.fix,
    ruleFilter: options.rule
  };

  const fileResults: FileLintResult[] = documents.map((doc) => {
    const frontmatterFindings = validateFrontmatter(doc, config);

    const structuralFindings =
      config.rules.structural && (!options.rule || options.rule.startsWith("structural/"))
        ? runStructuralRules(doc, context, options.rule)
        : [];

    const terminologyFindings =
      config.rules.terminology && (!options.rule || options.rule.startsWith("terminology/"))
        ? runTerminologyRule(doc, context)
        : [];

    const valeFindings = valeMap.get(doc.filePath) ?? [];

    const allFindings = deduplicateFindings([
      ...frontmatterFindings,
      ...structuralFindings,
      ...terminologyFindings,
      ...valeFindings
    ]).sort((a, b) => a.line - b.line || a.column - b.column);

    return {
      filePath: doc.filePath,
      relativePath: doc.relativePath,
      score: calculateFileScore(allFindings, config.score.weights),
      wordCount: doc.wordCount,
      topicType:
        typeof doc.frontmatter["topic_type"] === "string" ? doc.frontmatter["topic_type"] : undefined,
      title: typeof doc.frontmatter["title"] === "string" ? doc.frontmatter["title"] : undefined,
      findings: allFindings
    };
  });

  // ── Semantic analysis ──────────────────────────────────────────────────────
  const allWarnings = [...configResult.warnings, ...valeResult.warnings];
  let semanticUsage = undefined;

  const semanticEnabled =
    options.semantic === true ||
    (config.semantic?.enabled === true && options.semantic !== false);

  if (semanticEnabled) {
    const semanticResult = await runSemanticAnalysis(
      documents,
      fileResults,
      config.semantic,
      options.cwd
    );

    allWarnings.push(...semanticResult.warnings);

    if (!semanticResult.skipped) {
      // Merge semantic findings into file results and re-score
      for (const fileResult of fileResults) {
        const sr = semanticResult.fileResults.get(fileResult.filePath);
        if (!sr) continue;

        fileResult.findings = deduplicateFindings(
          [...fileResult.findings, ...sr.findings]
        ).sort((a, b) => a.line - b.line || a.column - b.column);

        fileResult.score = calculateFileScore(fileResult.findings, config.score.weights);
        fileResult.aiReadinessScore = sr.aiReadinessScore;
      }

      semanticUsage = semanticResult.usage;

      // Print cost summary to stderr so it doesn't pollute piped output
      process.stderr.write(formatCostSummary({
        model: config.semantic?.model ?? "claude-sonnet-4-20250514",
        maxCostUsd: config.semantic?.budget.max_cost_per_run ?? 0.5,
        usedCostUsd: semanticResult.usage.estimatedCostUsd,
        inputTokens: semanticResult.usage.inputTokens,
        outputTokens: semanticResult.usage.outputTokens,
        runsFromCache: semanticResult.usage.runsFromCache
      }) + "\n");
    }
  }

  fileResults.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  const aggregateScore = calculateAggregateScore(fileResults);
  const threshold = config.score.threshold;

  // Append to history (always, not just when semantic is on)
  appendHistory(options.cwd, {
    timestamp: new Date().toISOString(),
    aggregateScore,
    totalFiles: fileResults.length,
    findingsCount: fileResults.reduce((s, f) => s + f.findings.length, 0)
  });

  const scoreHistory = readHistory(options.cwd);

  return {
    config,
    configPath: configResult.filepath,
    usedDefaultConfig: configResult.usedDefaults,
    files: fileResults,
    aggregateScore,
    threshold,
    passed: passesThreshold(aggregateScore, threshold),
    warnings: allWarnings,
    stats: buildProjectStats(fileResults, aggregateScore),
    semanticUsage,
    scoreHistory
  };
}
