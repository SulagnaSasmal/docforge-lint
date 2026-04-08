import type { DocHealthConfig, DriftConfig, SemanticConfig } from "../types.js";

export const SEMANTIC_DEFAULTS: SemanticConfig = {
  enabled: false,
  provider: "anthropic",
  model: "claude-sonnet-4-20250514",
  rules: {
    "topic-type-drift": true,
    "prerequisite-completeness": true,
    "audience-mismatch": true,
    "api-doc-completeness": true,
    "ai-readiness-score": true
  },
  cache: {
    enabled: true,
    ttl_days: 7
  },
  budget: {
    max_cost_per_run: 0.5
  }
};

export const DRIFT_DEFAULTS: DriftConfig = {
  enabled: false,
  code_dir: "./src",
  docs_dir: "./docs",
  mapping_file: ".dochealth-drift.json",
  strategies: {
    explicit: true,
    conventional: true,
    frontmatter: true
  },
  risk_thresholds: {
    high_days_stale: 90,
    medium_days_stale: 30
  },
  notifications: {
    github_issues: false,
    slack_webhook: null
  },
  ignore_code: [
    "**/*.test.ts",
    "**/*.spec.ts",
    "**/migrations/**"
  ]
};

export const DEFAULT_CONFIG: DocHealthConfig = {
  content_dir: "./docs",
  style_guide: "microsoft",
  rules: {
    structural: true,
    terminology: true,
    vale: "auto"
  },
  score: {
    threshold: 80,
    weights: {
      error: -5,
      warning: -2,
      suggestion: -0.5
    }
  },
  frontmatter: {
    required: ["title", "description", "topic_type"],
    topic_types: ["concept", "task", "reference", "tutorial", "troubleshoot"]
  },
  terminology: {
    file: "./terminology.yml"
  },
  ignore: ["**/node_modules/**", "**/CHANGELOG.md"]
};

export function mergeConfig(input?: Partial<DocHealthConfig>): DocHealthConfig {
  const base = DEFAULT_CONFIG;
  return {
    ...base,
    ...input,
    rules: {
      ...base.rules,
      ...(input?.rules ?? {})
    },
    score: {
      threshold: input?.score?.threshold ?? base.score.threshold,
      weights: {
        ...base.score.weights,
        ...(input?.score?.weights ?? {})
      }
    },
    frontmatter: {
      required: input?.frontmatter?.required ?? base.frontmatter.required,
      topic_types: input?.frontmatter?.topic_types ?? base.frontmatter.topic_types
    },
    terminology: {
      ...base.terminology,
      ...(input?.terminology ?? {})
    },
    ignore: input?.ignore ?? base.ignore,
    semantic: input?.semantic
      ? {
          ...SEMANTIC_DEFAULTS,
          ...input.semantic,
          rules: {
            ...SEMANTIC_DEFAULTS.rules,
            ...(input.semantic.rules ?? {})
          },
          cache: {
            ...SEMANTIC_DEFAULTS.cache,
            ...(input.semantic.cache ?? {})
          },
          budget: {
            ...SEMANTIC_DEFAULTS.budget,
            ...(input.semantic.budget ?? {})
          }
        }
      : undefined,
    drift: input?.drift
      ? {
          ...DRIFT_DEFAULTS,
          ...input.drift,
          strategies: {
            ...DRIFT_DEFAULTS.strategies,
            ...(input.drift.strategies ?? {})
          },
          risk_thresholds: {
            ...DRIFT_DEFAULTS.risk_thresholds,
            ...(input.drift.risk_thresholds ?? {})
          },
          notifications: {
            ...DRIFT_DEFAULTS.notifications,
            ...(input.drift.notifications ?? {})
          },
          ignore_code: input.drift.ignore_code ?? DRIFT_DEFAULTS.ignore_code
        }
      : undefined
  };
}
