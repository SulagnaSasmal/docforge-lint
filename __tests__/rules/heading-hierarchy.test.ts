import { describe, it, expect } from "vitest";
import { runHeadingHierarchyRule } from "../../src/rules/structural/heading-hierarchy.js";
import type { ParsedDocument, RuleContext } from "../../src/types.js";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";

function makeDoc(content: string, title = "Test Doc"): ParsedDocument {
  return {
    filePath: "/test/doc.md",
    relativePath: "doc.md",
    raw: content,
    content,
    frontmatter: { topic_type: "concept", title, description: "desc" },
    wordCount: 10
  };
}

const context: RuleContext = { cwd: "/test", config: DEFAULT_CONFIG, fix: false };

describe("heading-hierarchy rule", () => {
  it("passes with clean hierarchy H1 > H2 > H3", () => {
    const doc = makeDoc("# Test Doc\n\n## Section\n\n### Subsection\n");
    expect(runHeadingHierarchyRule(doc, context)).toHaveLength(0);
  });

  it("flags skipped heading level H1 -> H3", () => {
    const doc = makeDoc("# Title\n\n### Skipped\n");
    const findings = runHeadingHierarchyRule(doc, context);
    const skipped = findings.filter((f) => f.message.includes("Skipped heading level"));
    expect(skipped.length).toBeGreaterThan(0);
  });

  it("flags multiple H1 headings", () => {
    const doc = makeDoc("# First H1\n\n## Section\n\n# Second H1\n");
    const findings = runHeadingHierarchyRule(doc, context);
    const multiH1 = findings.filter((f) => f.message.includes("Only one H1"));
    expect(multiH1).toHaveLength(1);
  });

  it("flags H1 that does not match frontmatter title", () => {
    const doc = makeDoc("# Completely Different\n\n## Section\n", "My Config Reference");
    const findings = runHeadingHierarchyRule(doc, context);
    const mismatch = findings.filter((f) => f.message.includes("does not match"));
    expect(mismatch).toHaveLength(1);
  });

  it("passes when H1 closely matches frontmatter title", () => {
    const doc = makeDoc("# Install the CLI\n\n## Step 1\n", "Install the CLI");
    const findings = runHeadingHierarchyRule(doc, context);
    const mismatch = findings.filter((f) => f.message.includes("does not match"));
    expect(mismatch).toHaveLength(0);
  });

  it("passes file with no headings", () => {
    const doc = makeDoc("Just some prose without any headings.\n");
    expect(runHeadingHierarchyRule(doc, context)).toHaveLength(0);
  });
});
