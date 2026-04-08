import { describe, it, expect } from "vitest";
import { runProgressiveDisclosureRule } from "../../src/rules/structural/progressive-disclosure.js";
import type { ParsedDocument, RuleContext } from "../../src/types.js";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";

function makeDoc(topicType: string, wordCount: number): ParsedDocument {
  const content = Array(wordCount).fill("word").join(" ");
  return {
    filePath: "/test/doc.md",
    relativePath: "doc.md",
    raw: content,
    content,
    frontmatter: { topic_type: topicType, title: "T", description: "d" },
    wordCount
  };
}

const context: RuleContext = { cwd: "/test", config: DEFAULT_CONFIG, fix: false };

describe("progressive-disclosure rule", () => {
  it("passes task under 1500 words", () => {
    expect(runProgressiveDisclosureRule(makeDoc("task", 1400), context)).toHaveLength(0);
  });

  it("warns task at 1501 words", () => {
    const findings = runProgressiveDisclosureRule(makeDoc("task", 1501), context);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe("warning");
  });

  it("errors task at 2251 words (1.5× limit)", () => {
    const findings = runProgressiveDisclosureRule(makeDoc("task", 2251), context);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe("error");
  });

  it("passes concept under 2000 words", () => {
    expect(runProgressiveDisclosureRule(makeDoc("concept", 1999), context)).toHaveLength(0);
  });

  it("warns concept at 2001 words", () => {
    const findings = runProgressiveDisclosureRule(makeDoc("concept", 2001), context);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe("warning");
  });

  it("passes reference under 2500 words", () => {
    expect(runProgressiveDisclosureRule(makeDoc("reference", 2499), context)).toHaveLength(0);
  });

  it("passes tutorial under 3000 words", () => {
    expect(runProgressiveDisclosureRule(makeDoc("tutorial", 2999), context)).toHaveLength(0);
  });

  it("warns tutorial at 3001 words", () => {
    const findings = runProgressiveDisclosureRule(makeDoc("tutorial", 3001), context);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe("warning");
  });

  it("passes troubleshoot under 1000 words", () => {
    expect(runProgressiveDisclosureRule(makeDoc("troubleshoot", 999), context)).toHaveLength(0);
  });

  it("warns troubleshoot at 1001 words", () => {
    const findings = runProgressiveDisclosureRule(makeDoc("troubleshoot", 1001), context);
    expect(findings).toHaveLength(1);
  });

  it("passes when topic_type is missing", () => {
    const doc = makeDoc("", 5000);
    doc.frontmatter = {};
    expect(runProgressiveDisclosureRule(doc, context)).toHaveLength(0);
  });
});
