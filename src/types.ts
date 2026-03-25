export type Severity = "error" | "warning" | "info";

export type OutputFormat = "pretty" | "json" | "github";

export interface RuleToggleConfig {
  documentation: boolean;
  ux: boolean;
  api: boolean;
  extraction: boolean;
}

export interface FrontmatterRuleConfig {
  required: string[];
  topic_types: string[];
}

export interface TerminologyConfig {
  terms_file: string;
}

export interface DocforgeConfig {
  content_dir: string;
  style_guide: string;
  rules: RuleToggleConfig;
  score_threshold: number;
  fail_on: Severity;
  frontmatter: FrontmatterRuleConfig;
  terminology: TerminologyConfig;
}

export interface ConfigLoadResult {
  config: DocforgeConfig;
  filepath?: string;
  usedDefaults: boolean;
  warnings: string[];
}

export interface ParsedDocument {
  filePath: string;
  relativePath: string;
  raw: string;
  content: string;
  frontmatter: Record<string, unknown>;
  wordCount: number;
}

export interface Finding {
  ruleId: string;
  message: string;
  severity: Severity;
  filePath: string;
  relativePath: string;
  line: number;
  column: number;
  source: "frontmatter" | "custom" | "vale";
  suggestion?: string;
}

export interface FileLintResult {
  filePath: string;
  relativePath: string;
  score: number;
  wordCount: number;
  topicType?: string;
  title?: string;
  findings: Finding[];
}

export interface ProjectStats {
  pages: number;
  words: number;
  topicTypes: Record<string, number>;
  aggregateScore: number;
  findingsBySeverity: Record<Severity, number>;
}

export interface LintSummary {
  config: DocforgeConfig;
  configPath?: string;
  usedDefaultConfig: boolean;
  files: FileLintResult[];
  aggregateScore: number;
  threshold: number;
  passed: boolean;
  warnings: string[];
  stats: ProjectStats;
}

export interface RuleContext {
  cwd: string;
  config: DocforgeConfig;
  fix: boolean;
}

export interface LintCommandOptions {
  cwd: string;
  fix: boolean;
  threshold?: number;
  filePath?: string;
}

export interface StatsResult {
  summary: LintSummary;
}

export class DocforgeConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocforgeConfigError";
  }
}

export class DocforgeBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocforgeBuildError";
  }
}