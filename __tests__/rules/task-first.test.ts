import { describe, it, expect } from "vitest";
import { runTaskFirstRule } from "../../src/rules/structural/task-first.js";
import type { ParsedDocument, RuleContext, DocHealthConfig } from "../../src/types.js";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";

function makeDoc(content: string, topicType = "task"): ParsedDocument {
  return {
    filePath: "/test/doc.md",
    relativePath: "doc.md",
    raw: content,
    content,
    frontmatter: { topic_type: topicType, title: "Test Doc", description: "desc" },
    wordCount: content.split(/\s+/).length
  };
}

const context: RuleContext = {
  cwd: "/test",
  config: DEFAULT_CONFIG,
  fix: false
};

describe("task-first rule", () => {
  it("passes when first paragraph starts with imperative verb", () => {
    const doc = makeDoc("# Install the CLI\n\nInstall the package using npm.\n");
    expect(runTaskFirstRule(doc, context)).toHaveLength(0);
  });

  it("passes with 'To <verb>' pattern", () => {
    const doc = makeDoc("# Configure Auth\n\nTo configure authentication, edit the config file.\n");
    expect(runTaskFirstRule(doc, context)).toHaveLength(0);
  });

  it("fails when first paragraph starts with 'This guide'", () => {
    const doc = makeDoc("# Setup\n\nThis guide explains how to set up the tool.\n");
    const findings = runTaskFirstRule(doc, context);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe("error");
    expect(findings[0]!.ruleId).toBe("structural/task-first");
  });

  it("fails when first paragraph starts with 'The'", () => {
    const doc = makeDoc("# Deploy\n\nThe deployment process involves several steps.\n");
    const findings = runTaskFirstRule(doc, context);
    expect(findings).toHaveLength(1);
  });

  it("passes for non-task topic types", () => {
    const doc = makeDoc("# Overview\n\nThis is a concept overview.\n", "concept");
    expect(runTaskFirstRule(doc, context)).toHaveLength(0);
  });

  it("passes with 'Create' imperative verb", () => {
    const doc = makeDoc("# Create a Project\n\nCreate a new project directory.\n");
    expect(runTaskFirstRule(doc, context)).toHaveLength(0);
  });

  it("passes with 'Run' imperative verb", () => {
    const doc = makeDoc("# Run Tests\n\nRun the test suite with the following command.\n");
    expect(runTaskFirstRule(doc, context)).toHaveLength(0);
  });

  it("reports correct line number", () => {
    const doc = makeDoc("# Title\n\nThis paragraph is on line 3.\n");
    const findings = runTaskFirstRule(doc, context);
    expect(findings[0]!.line).toBe(3);
  });
});
