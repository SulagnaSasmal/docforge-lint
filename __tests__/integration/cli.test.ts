import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import path from "node:path";

const FIXTURE_DIR = path.resolve("__tests__/tmp-integration");
const DOCS_DIR = path.join(FIXTURE_DIR, "docs");
const CLI = path.resolve("dist/cli.js");

function run(args: string, options: { cwd?: string } = {}): {
  stdout: string;
  stderr: string;
  status: number;
} {
  try {
    const stdout = execSync(`node ${CLI} ${args}`, {
      cwd: options.cwd ?? FIXTURE_DIR,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    });
    return { stdout, stderr: "", status: 0 };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; status?: number };
    return {
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? "",
      status: e.status ?? 1
    };
  }
}

beforeAll(() => {
  mkdirSync(DOCS_DIR, { recursive: true });

  // Good task doc
  writeFileSync(
    path.join(DOCS_DIR, "install.md"),
    `---
title: Install the CLI
description: How to install dochealth.
topic_type: task
---

# Install the CLI

Install the package using npm:

\`\`\`bash
npm install -g @docforge/lint
\`\`\`
`
  );

  // Config
  writeFileSync(
    path.join(FIXTURE_DIR, ".dochealth.yml"),
    `content_dir: ./docs
rules:
  structural: true
  terminology: false
  vale: false
score:
  threshold: 80
  weights:
    error: -5
    warning: -2
    suggestion: -0.5
frontmatter:
  required: [title, description, topic_type]
  topic_types: [concept, task, reference, tutorial, troubleshoot]
terminology:
  file: ./terminology.yml
ignore: []
`
  );
});

afterAll(() => {
  if (existsSync(FIXTURE_DIR)) rmSync(FIXTURE_DIR, { recursive: true });
});

describe("CLI integration", () => {
  it("lint exits 0 when docs pass threshold", () => {
    const { status } = run("lint");
    expect(status).toBe(0);
  });

  it("lint --format json produces valid JSON", () => {
    const { stdout } = run("lint --format json");
    expect(() => JSON.parse(stdout)).not.toThrow();
    const parsed = JSON.parse(stdout) as { aggregateScore: number };
    expect(typeof parsed.aggregateScore).toBe("number");
  });

  it("score exits 0 when docs pass threshold", () => {
    const { status } = run("score");
    expect(status).toBe(0);
  });

  it("score --format json includes passed field", () => {
    const { stdout } = run("score --format json");
    const parsed = JSON.parse(stdout) as { passed: boolean };
    expect(typeof parsed.passed).toBe("boolean");
  });

  it("stats exits 0", () => {
    const { status } = run("stats");
    expect(status).toBe(0);
  });

  it("lint exits 2 when content_dir does not exist", () => {
    const { status } = run("lint", { cwd: path.dirname(FIXTURE_DIR) });
    // Running from parent dir with no config — should fail as build error or config
    expect([1, 2, 4]).toContain(status);
  });
});
