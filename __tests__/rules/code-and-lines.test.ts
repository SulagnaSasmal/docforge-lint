import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { lintProject } from "../../src/rules/engine.js";
import { checkMarkdown } from "../../src/browser.js";

const TMP_DIR = path.resolve("__tests__/tmp-code-and-lines");
const TERMS = [
  { canonical: "sign in", variants: ["log in", "login"] },
  { canonical: "select", variants: ["click", "tap"] }
];

const FRONTMATTER = "---\ntitle: Test Doc\ndescription: d\ntopic_type: concept\n---\n";

async function lint(markdown: string, fix = false) {
  const filePath = path.join(TMP_DIR, "doc.md");
  writeFileSync(filePath, markdown, "utf8");
  const summary = await lintProject({ cwd: TMP_DIR, filePath, fix, noVale: true });
  return { file: summary.files[0]!, saved: readFileSync(filePath, "utf8") };
}

beforeEach(() => {
  mkdirSync(TMP_DIR, { recursive: true });
  writeFileSync(path.join(TMP_DIR, "terminology.yml"), JSON.stringify({ terms: TERMS }), "utf8");
});

afterEach(() => rmSync(TMP_DIR, { recursive: true, force: true }));

describe("code samples", () => {
  it("doesn't treat code comments as headings", async () => {
    const { file } = await lint(`${FRONTMATTER}\n# Test Doc\n\n\`\`\`bash\n# Python\npip install x\n### Go\n\`\`\`\n`);
    expect(file.findings).toEqual([]);
    expect(file.score).toBe(100);
  });

  it("doesn't check terms inside code or links", async () => {
    const { file } = await lint(`${FRONTMATTER}\n# Test Doc\n\nUse \`login\` or [help](/login).\n\n\`\`\`\nclick\n\`\`\`\n`);
    expect(file.findings).toEqual([]);
  });

  it("skips a code sample when it looks for the first paragraph of a task", async () => {
    const task = FRONTMATTER.replace("concept", "task");
    const { file } = await lint(`${task}\n# Test Doc\n\n\`\`\`\nnpm i\n\`\`\`\n\nInstall the package.\n`);
    expect(file.findings).toEqual([]);
  });
});

describe("line numbers", () => {
  it("count from the top of the file, including frontmatter", async () => {
    const { file } = await lint(`${FRONTMATTER}\n# Test Doc\n\nAs described above, click Save.\n\n# Second\n`);
    expect(file.findings.map((f) => [f.ruleId, f.line])).toEqual([
      ["structural/standalone-context", 9],
      ["terminology/canonical", 9],
      ["structural/heading-hierarchy", 11]
    ]);
  });

  it("are right for task topics and files without frontmatter", async () => {
    const task = await lint(`${FRONTMATTER.replace("concept", "task")}\n# Test Doc\n\nThis page explains it.\n`);
    expect(task.file.findings.map((f) => f.line)).toEqual([9]);
    const plain = await lint("# One\n\n# Two\n");
    expect(plain.file.findings.find((f) => f.ruleId === "structural/heading-hierarchy")?.line).toBe(3);
  });
});

describe("--fix", () => {
  it.each([["LF", "\n"], ["CRLF", "\r\n"]])("keeps frontmatter in files with %s line endings", async (_name, eol) => {
    const source = `${FRONTMATTER}\n# Test Doc\n\nClick Save, then \`click\` [help](/login).\n`.replace(/\n/g, eol);
    const { saved } = await lint(source, true);
    expect(saved).toBe(source.replace("Click Save", "select Save"));
  });
});

describe("browser version", () => {
  const samples: Record<string, string> = {
    clean: `${FRONTMATTER}\n# Test Doc\n\nText.\n`,
    problems: `${FRONTMATTER}\n# Other\n\n### Skipped\n\nAs mentioned above, log in and tap \`click\`.\n\n# Two\n`,
    crlf: `${FRONTMATTER}\n# Test Doc\n\nSee below, then click.\n`.replace(/\n/g, "\r\n"),
    task: `${FRONTMATTER.replace("concept", "task")}\n# Test Doc\n\nThis page explains it.\n`,
    "long page": `${FRONTMATTER}\n# Test Doc\n\n${"word ".repeat(2100)}\n`,
    "no frontmatter": "# One\n\nText.\n",
    "empty frontmatter": "---\n---\n# One\n",
    "bad topic type": `${FRONTMATTER.replace("concept", "story")}\n# Test Doc\n`,
    empty: ""
  };

  it.each(Object.entries(samples))("gives the same result as the CLI: %s", async (_name, markdown) => {
    const { file } = await lint(markdown);
    const result = checkMarkdown(markdown, TERMS);
    const compact = (findings: typeof file.findings) =>
      findings.map(({ ruleId, severity, message, line, column, suggestion }) => ({ ruleId, severity, message, line, column, suggestion }));
    expect(compact(result.findings)).toEqual(compact(file.findings));
    expect(result.score).toBe(file.score);
    expect(result.wordCount).toBe(file.wordCount);
  });

  it("reports invalid frontmatter as an error", () => {
    expect(() => checkMarkdown("---\ntitle: [\n---\n")).toThrow();
  });
});
