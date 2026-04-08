import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import path from "node:path";
import { runTerminologyRule } from "../../src/rules/terminology/checker.js";
import type { ParsedDocument, RuleContext } from "../../src/types.js";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";

const TMP_DIR = path.resolve("__tests__/tmp-terminology");
const TERMS_FILE = path.join(TMP_DIR, "terminology.yml");

const TERMS_YAML = `
terms:
  - canonical: "dbt Cloud"
    variants: ["dbt cloud", "DBT Cloud", "dbt-cloud"]
  - canonical: "data warehouse"
    variants: ["datawarehouse", "data-warehouse"]
`;

function makeDoc(content: string): ParsedDocument {
  return {
    filePath: path.join(TMP_DIR, "doc.md"),
    relativePath: "doc.md",
    raw: `---\ntitle: T\n---\n${content}`,
    content,
    frontmatter: { topic_type: "task", title: "T", description: "d" },
    wordCount: content.split(/\s+/).length
  };
}

function makeContext(): RuleContext {
  return {
    cwd: TMP_DIR,
    config: {
      ...DEFAULT_CONFIG,
      terminology: { file: "./terminology.yml" }
    },
    fix: false
  };
}

beforeEach(() => {
  mkdirSync(TMP_DIR, { recursive: true });
  writeFileSync(TERMS_FILE, TERMS_YAML, "utf8");
});

afterEach(() => {
  if (existsSync(TMP_DIR)) rmSync(TMP_DIR, { recursive: true });
});

describe("terminology checker", () => {
  it("flags variant usage", () => {
    const doc = makeDoc("Connect to dbt cloud today.\n");
    const findings = runTerminologyRule(doc, makeContext());
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0]!.ruleId).toBe("terminology/canonical");
    expect(findings[0]!.severity).toBe("error");
  });

  it("flags multiple variants in same document", () => {
    const doc = makeDoc("Use dbt cloud and the datawarehouse.\n");
    const findings = runTerminologyRule(doc, makeContext());
    expect(findings.length).toBeGreaterThanOrEqual(2);
  });

  it("does not flag correct canonical usage", () => {
    const doc = makeDoc("Connect to dbt Cloud and the data warehouse.\n");
    expect(runTerminologyRule(doc, makeContext())).toHaveLength(0);
  });

  it("returns empty when terminology file is missing", () => {
    const ctx = makeContext();
    ctx.config = { ...ctx.config, terminology: { file: "./missing.yml" } };
    const doc = makeDoc("Connect to dbt cloud.\n");
    expect(runTerminologyRule(doc, ctx)).toHaveLength(0);
  });

  it("includes fix metadata", () => {
    const doc = makeDoc("Use dbt cloud.\n");
    const findings = runTerminologyRule(doc, makeContext());
    expect(findings[0]!.fix).toBeDefined();
    expect(findings[0]!.fix!.replacement).toBe("dbt Cloud");
  });
});
