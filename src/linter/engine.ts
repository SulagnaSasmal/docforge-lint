import type { FileLintResult, Finding, LintCommandOptions, LintSummary, ParsedDocument, ProjectStats, RuleContext } from "../types.js";
import { loadConfig } from "../config/loader.js";
import { parseMarkdownFile } from "../parser/frontmatter.js";
import { getTargetFiles } from "../parser/discovery.js";
import { validateFrontmatter } from "../parser/validator.js";
import { calculateAggregateScore, calculateFileScore } from "../scorer/calculator.js";
import { passesThreshold } from "../scorer/threshold.js";
import { runVale } from "./vale.js";
import { runProgressiveDisclosureRule } from "./custom-rules/progressive.js";
import { runStandaloneContextRule } from "./custom-rules/standalone-context.js";
import { runTaskFirstRule } from "./custom-rules/task-first.js";
import { runTerminologyRule } from "./custom-rules/terminology.js";

function toFindingKey(finding: Finding): string {
  return `${finding.ruleId}:${finding.line}:${finding.column}:${finding.message}`;
}

function buildProjectStats(files: FileLintResult[], aggregateScore: number): ProjectStats {
  const findingsBySeverity = { error: 0, warning: 0, info: 0 };
  const topicTypes: Record<string, number> = {};

  for (const file of files) {
    for (const finding of file.findings) {
      findingsBySeverity[finding.severity] += 1;
    }

    if (file.topicType) {
      topicTypes[file.topicType] = (topicTypes[file.topicType] ?? 0) + 1;
    }
  }

  return {
    pages: files.length,
    words: files.reduce((total, file) => total + file.wordCount, 0),
    topicTypes,
    aggregateScore,
    findingsBySeverity
  };
}

function runCustomRules(document: ParsedDocument, context: RuleContext): Finding[] {
  return [
    ...runTaskFirstRule(document, context),
    ...runTerminologyRule(document, context),
    ...runProgressiveDisclosureRule(document, context),
    ...runStandaloneContextRule(document, context)
  ];
}

export async function lintProject(options: LintCommandOptions): Promise<LintSummary> {
  const configResult = loadConfig(options.cwd, options.threshold);
  const files = getTargetFiles(configResult.config, options.cwd, options.filePath);
  const documents = files.map((filePath) => parseMarkdownFile(filePath, options.cwd));
  const valeResult = runVale(files, options.cwd, options.fix);
  const valeFindings = new Map<string, Finding[]>();

  for (const finding of valeResult.findings) {
    const existing = valeFindings.get(finding.filePath) ?? [];
    existing.push(finding);
    valeFindings.set(finding.filePath, existing);
  }

  const context: RuleContext = {
    cwd: options.cwd,
    config: configResult.config,
    fix: options.fix
  };

  const fileResults: FileLintResult[] = documents.map((document) => {
    const findings = [
      ...validateFrontmatter(document, configResult.config),
      ...runCustomRules(document, context),
      ...(valeFindings.get(document.filePath) ?? [])
    ].filter((finding, index, allFindings) => {
      const key = toFindingKey(finding);
      return allFindings.findIndex((candidate) => toFindingKey(candidate) === key) === index;
    });

    findings.sort((left, right) => left.line - right.line || left.column - right.column);

    return {
      filePath: document.filePath,
      relativePath: document.relativePath,
      score: calculateFileScore(findings),
      wordCount: document.wordCount,
      topicType: typeof document.frontmatter.topic_type === "string" ? document.frontmatter.topic_type : undefined,
      title: typeof document.frontmatter.title === "string" ? document.frontmatter.title : undefined,
      findings
    };
  });

  fileResults.sort((left, right) => left.relativePath.localeCompare(right.relativePath));

  const aggregateScore = calculateAggregateScore(fileResults);
  const threshold = configResult.config.score_threshold;
  const summary: LintSummary = {
    config: configResult.config,
    configPath: configResult.filepath,
    usedDefaultConfig: configResult.usedDefaults,
    files: fileResults,
    aggregateScore,
    threshold,
    passed: passesThreshold(aggregateScore, threshold),
    warnings: [...configResult.warnings, ...valeResult.warnings],
    stats: buildProjectStats(fileResults, aggregateScore)
  };

  return summary;
}