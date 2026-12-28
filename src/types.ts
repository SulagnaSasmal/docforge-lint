export type Severity = "error" | "warning" | "suggestion";

export type OutputFormat = "pretty" | "json" | "github" | "html";

// ── Config ────────────────────────────────────────────────────────────────────

export interface ScoreWeights {
  error: number;
  warning: number;
  suggestion: number;
}

export interface ScoreConfig {
  threshold: number;
  weights: ScoreWeights;
}

export interface RulesConfig {
  structural: boolean;
  terminology: boolean;
  vale: boolean | "auto";
}

export interface FrontmatterConfig {
  required: string[];
  topic_types: string[];
}

export interface TerminologyConfig {
  file: string;
}

export interface SemanticRulesConfig {
  "topic-type-drift": boolean;
  "prerequisite-completeness": boolean;
  "audience-mismatch": boolean;
  "api-doc-completeness": boolean;
  "ai-readiness-score": boolean;
}

export interface SemanticCacheConfig {
  enabled: boolean;
  ttl_days: number;
}

export interface SemanticBudgetConfig {
  max_cost_per_run: number;
}

export interface SemanticConfig {
  enabled: boolean;
  provider: "anthropic" | "openai";
  model: string;
  rules: SemanticRulesConfig;
  cache: SemanticCacheConfig;
  budget: SemanticBudgetConfig;
  api_key?: string;
}

// ── Drift config ──────────────────────────────────────────────────────────────

export interface DriftStrategiesConfig {
  explicit: boolean;
  conventional: boolean;
  frontmatter: boolean;
}

export interface DriftRiskThresholdsConfig {
  high_days_stale: number;
  medium_days_stale: number;
}

export interface DriftNotificationsConfig {
  github_issues: boolean;
  slack_webhook: string | null;
}

export interface DriftConfig {
  enabled: boolean;
  code_dir: string;
  docs_dir: string;
  mapping_file: string;
  strategies: DriftStrategiesConfig;
  risk_thresholds: DriftRiskThresholdsConfig;
  notifications: DriftNotificationsConfig;
  ignore_code: string[];
}

export interface DocHealthConfig {
  content_dir: string;
  style_guide: string;
  rules: RulesConfig;
  score: ScoreConfig;
  frontmatter: FrontmatterConfig;
  terminology: TerminologyConfig;
  ignore: string[];
  semantic?: SemanticConfig;
  drift?: DriftConfig;
}

export interface ConfigLoadResult {
  config: DocHealthConfig;
  filepath?: string;
  usedDefaults: boolean;
  warnings: string[];
}

// ── Parsed document ───────────────────────────────────────────────────────────

export interface ParsedDocument {
  filePath: string;
  relativePath: string;
  raw: string;
  content: string;
  frontmatter: Record<string, unknown>;
  wordCount: number;
  /** Lines taken up by frontmatter. Findings add this to point at the line in the whole file. */
  linesBeforeBody?: number;
}

// ── Findings ──────────────────────────────────────────────────────────────────

export interface TermFix {
  original: string;
  replacement: string;
  offset: number;
  length: number;
}

export interface Finding {
  ruleId: string;
  message: string;
  severity: Severity;
  filePath: string;
  relativePath: string;
  line: number;
  column: number;
  source: "frontmatter" | "structural" | "terminology" | "vale" | "semantic";
  suggestion?: string;
  fix?: TermFix;
}

// ── Lint results ──────────────────────────────────────────────────────────────

export interface FileLintResult {
  filePath: string;
  relativePath: string;
  score: number;
  wordCount: number;
  topicType?: string;
  title?: string;
  findings: Finding[];
  aiReadinessScore?: number;
}

export interface RuleViolation {
  ruleId: string;
  count: number;
}

export interface ProjectStats {
  totalFiles: number;
  totalWords: number;
  filesByTopicType: Record<string, number>;
  averageScore: number;
  findingsBySeverity: Record<Severity, number>;
  topViolatedRules: RuleViolation[];
  lowestScoringFiles: FileLintResult[];
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  runsFromCache: number;
}

export interface ScoreHistoryEntry {
  timestamp: string;
  aggregateScore: number;
  totalFiles: number;
  findingsCount: number;
}

export interface LintSummary {
  config: DocHealthConfig;
  configPath?: string;
  usedDefaultConfig: boolean;
  files: FileLintResult[];
  aggregateScore: number;
  threshold: number;
  passed: boolean;
  warnings: string[];
  stats: ProjectStats;
  semanticUsage?: TokenUsage;
  scoreHistory?: ScoreHistoryEntry[];
}

// ── Rule context ──────────────────────────────────────────────────────────────

export interface RuleContext {
  cwd: string;
  config: DocHealthConfig;
  fix: boolean;
  ruleFilter?: string;
}

export interface LintCommandOptions {
  cwd: string;
  fix: boolean;
  threshold?: number;
  filePath?: string;
  format?: OutputFormat;
  rule?: string;
  ignoreGlobs?: string[];
  noVale?: boolean;
  configPath?: string;
  semantic?: boolean;
}

// ── Drift types ───────────────────────────────────────────────────────────────

export type DriftRiskLevel = "HIGH" | "MEDIUM" | "LOW";
export type CodeChangeType = "api-change" | "implementation" | "format";
export type MappingStrategy = "explicit" | "conventional" | "frontmatter";

export interface CommitInfo {
  hash: string;
  date: string;
  message: string;
  author: string;
}

export interface CodeChange {
  file: string;
  changeType: "added" | "modified" | "renamed" | "deleted";
  commits: CommitInfo[];
  diffClassification: CodeChangeType;
  newExports: string[];
  removedExports: string[];
  signatureChanged: boolean;
}

export interface DocCodeMapping {
  docFile: string;
  codeFiles: string[];
  strategies: MappingStrategy[];
  lastDocUpdate?: string;
  lastCodeUpdate?: string;
}

export interface DriftMappingFile {
  version: string;
  createdAt: string;
  lastChecked?: string;
  mappings: DocCodeMapping[];
}

export interface DriftHistoryEntry {
  timestamp: string;
  high: number;
  medium: number;
  low: number;
  total: number;
}

export interface DriftResult {
  docFile: string;
  riskLevel: DriftRiskLevel;
  codeChanges: CodeChange[];
  daysSinceDocUpdate: number;
  daysSinceCodeChange: number;
  commitCount: number;
  reasons: string[];
}

export interface DriftReport {
  since: string;
  checkedAt: string;
  results: DriftResult[];
  summary: { high: number; medium: number; low: number; total: number };
  history?: DriftHistoryEntry[];
  warnings: string[];
}

// ── Errors ────────────────────────────────────────────────────────────────────

export class DocHealthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocHealthConfigError";
  }
}

export class DocHealthBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocHealthBuildError";
  }
}

// Legacy aliases so imports from old code still resolve during migration
export { DocHealthConfigError as DocforgeConfigError };
export { DocHealthBuildError as DocforgeBuildError };
