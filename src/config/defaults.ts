import type { DocforgeConfig } from "../types.js";

export const DEFAULT_CONFIG: DocforgeConfig = {
  content_dir: "./docs",
  style_guide: "Microsoft",
  rules: {
    documentation: true,
    ux: true,
    api: true,
    extraction: true
  },
  score_threshold: 80,
  fail_on: "error",
  frontmatter: {
    required: ["title", "description", "topic_type"],
    topic_types: ["concept", "task", "reference", "tutorial", "troubleshoot"]
  },
  terminology: {
    terms_file: "./rules/terminology.yml"
  }
};

export function mergeConfig(input?: Partial<DocforgeConfig>): DocforgeConfig {
  return {
    ...DEFAULT_CONFIG,
    ...input,
    rules: {
      ...DEFAULT_CONFIG.rules,
      ...input?.rules
    },
    frontmatter: {
      ...DEFAULT_CONFIG.frontmatter,
      ...input?.frontmatter,
      required: input?.frontmatter?.required ?? DEFAULT_CONFIG.frontmatter.required,
      topic_types: input?.frontmatter?.topic_types ?? DEFAULT_CONFIG.frontmatter.topic_types
    },
    terminology: {
      ...DEFAULT_CONFIG.terminology,
      ...input?.terminology
    }
  };
}