import { describe, it, expect } from "vitest";
import { runStandaloneContextRule } from "../../src/rules/structural/standalone-context.js";
import type { ParsedDocument, RuleContext } from "../../src/types.js";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";

function makeDoc(content: string): ParsedDocument {
  return {
    filePath: "/test/doc.md",
    relativePath: "doc.md",
    raw: content,
    content,
    frontmatter: { topic_type: "concept", title: "Test", description: "desc" },
    wordCount: 10
  };
}

const context: RuleContext = { cwd: "/test", config: DEFAULT_CONFIG, fix: false };

describe("standalone-context rule", () => {
  it("flags 'as described above'", () => {
    const doc = makeDoc("As described above, this is important.\n");
    const findings = runStandaloneContextRule(doc, context);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0]!.severity).toBe("warning");
  });

  it("reports overlapping phrases once", () => {
    const findings = runStandaloneContextRule(makeDoc("As mentioned above, it works. It is covered above.\n"), context);
    expect(findings.map((f) => f.column)).toEqual([1, 37]);
  });

  it("flags 'as mentioned earlier'", () => {
    const doc = makeDoc("As mentioned earlier, configure the auth settings.\n");
    expect(runStandaloneContextRule(doc, context).length).toBeGreaterThan(0);
  });

  it("flags 'see below'", () => {
    const doc = makeDoc("See below for the full configuration options.\n");
    expect(runStandaloneContextRule(doc, context).length).toBeGreaterThan(0);
  });

  it("flags 'the previous section'", () => {
    const doc = makeDoc("Refer to the previous section for context.\n");
    expect(runStandaloneContextRule(doc, context).length).toBeGreaterThan(0);
  });

  it("flags 'the following section'", () => {
    const doc = makeDoc("The following section explains the process.\n");
    expect(runStandaloneContextRule(doc, context).length).toBeGreaterThan(0);
  });

  it("flags 'as we discussed'", () => {
    const doc = makeDoc("As we discussed, the API requires authentication.\n");
    expect(runStandaloneContextRule(doc, context).length).toBeGreaterThan(0);
  });

  it("is case-insensitive", () => {
    const doc = makeDoc("AS DESCRIBED ABOVE, this setting is optional.\n");
    expect(runStandaloneContextRule(doc, context).length).toBeGreaterThan(0);
  });

  it("passes clean content", () => {
    const doc = makeDoc("Configure the API key in your settings file.\n");
    expect(runStandaloneContextRule(doc, context)).toHaveLength(0);
  });

  it("reports correct line number", () => {
    const doc = makeDoc("Line 1\nLine 2\nAs described above, line 3.\n");
    const findings = runStandaloneContextRule(doc, context);
    expect(findings[0]!.line).toBe(3);
  });
});
