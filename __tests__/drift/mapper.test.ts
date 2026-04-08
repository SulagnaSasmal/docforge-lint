import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { buildMappings } from "../../src/drift/mapper.js";
import type { DriftConfig } from "../../src/types.js";

let tmp: string;

const baseCfg: DriftConfig = {
  enabled: true,
  code_dir: "./src",
  docs_dir: "./docs",
  mapping_file: ".dochealth-drift.json",
  strategies: { explicit: true, conventional: true, frontmatter: true },
  risk_thresholds: { high_days_stale: 90, medium_days_stale: 30 },
  notifications: { github_issues: false, slack_webhook: null },
  ignore_code: []
};

beforeEach(() => {
  tmp = join(tmpdir(), `docforge-mapper-${Date.now()}`);
  mkdirSync(join(tmp, "docs"), { recursive: true });
  mkdirSync(join(tmp, "src"), { recursive: true });
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function write(rel: string, content: string): void {
  const fp = resolve(tmp, rel);
  mkdirSync(resolve(fp, ".."), { recursive: true });
  writeFileSync(fp, content, "utf-8");
}

// ── Frontmatter strategy ──────────────────────────────────────────────────────

describe("frontmatter strategy", () => {
  it("maps doc to code file listed in source_files frontmatter", async () => {
    write("src/api/users.ts", "export function getUser() {}");
    write(
      "docs/users.md",
      "---\ntitle: Users\nsource_files:\n  - src/api/users.ts\n---\nContent"
    );

    const mappings = await buildMappings(tmp, baseCfg);
    expect(mappings).toHaveLength(1);
    const m = mappings[0]!;
    expect(m.docFile).toMatch(/users\.md/);
    expect(m.codeFiles.some((f) => f.includes("users.ts"))).toBe(true);
    expect(m.strategies).toContain("frontmatter");
  });

  it("skips source_files paths that do not exist", async () => {
    write("docs/users.md", "---\nsource_files:\n  - src/nonexistent.ts\n---\nContent");

    const mappings = await buildMappings(tmp, baseCfg);
    // No valid code files found — no mapping created
    expect(mappings.every((m) => !m.codeFiles.some((f) => f.includes("nonexistent")))).toBe(true);
  });
});

// ── Conventional strategy ─────────────────────────────────────────────────────

describe("conventional strategy", () => {
  it("maps docs/api/users.md → src/api/users.ts", async () => {
    write("src/api/users.ts", "export function getUser() {}");
    write("docs/api/users.md", "# Users API\nDocumentation for the users API.");

    const mappings = await buildMappings(tmp, baseCfg);
    const m = mappings.find((x) => x.docFile.includes("users.md"));
    expect(m).toBeDefined();
    expect(m!.codeFiles.some((f) => f.includes("users.ts"))).toBe(true);
    expect(m!.strategies).toContain("conventional");
  });

  it("maps docs/cli/deploy.md → src/commands/deploy.ts", async () => {
    write("src/commands/deploy.ts", "export function deploy() {}");
    write("docs/cli/deploy.md", "# Deploy command");

    const mappings = await buildMappings(tmp, baseCfg);
    const m = mappings.find((x) => x.docFile.includes("deploy.md"));
    expect(m).toBeDefined();
    expect(m!.codeFiles.some((f) => f.includes("deploy.ts"))).toBe(true);
    expect(m!.strategies).toContain("conventional");
  });

  it("maps docs/config/settings.md → src/config/settings.ts", async () => {
    write("src/config/settings.ts", "export const settings = {}");
    write("docs/config/settings.md", "# Settings");

    const mappings = await buildMappings(tmp, baseCfg);
    const m = mappings.find((x) => x.docFile.includes("settings.md"));
    expect(m).toBeDefined();
    expect(m!.codeFiles.some((f) => f.includes("settings.ts"))).toBe(true);
    expect(m!.strategies).toContain("conventional");
  });
});

// ── Explicit strategy ─────────────────────────────────────────────────────────

describe("explicit strategy", () => {
  it("maps doc when body contains a referenced file path", async () => {
    write("src/api/users.ts", "export function getUser() {}");
    write(
      "docs/users.md",
      "# Users\n\nSee `src/api/users.ts` for implementation details."
    );

    const mappings = await buildMappings(tmp, baseCfg);
    const m = mappings.find((x) => x.docFile.includes("users.md"));
    expect(m).toBeDefined();
    expect(m!.codeFiles.some((f) => f.includes("users.ts"))).toBe(true);
    expect(m!.strategies).toContain("explicit");
  });
});

// ── Multiple strategies ───────────────────────────────────────────────────────

describe("deduplication", () => {
  it("does not duplicate code files when multiple strategies match", async () => {
    write("src/api/users.ts", "export function getUser() {}");
    write(
      "docs/api/users.md",
      "---\ntitle: Users\nsource_files:\n  - src/api/users.ts\n---\nSee `src/api/users.ts`."
    );

    const mappings = await buildMappings(tmp, baseCfg);
    const m = mappings.find((x) => x.docFile.includes("users.md"));
    expect(m).toBeDefined();
    const uniq = new Set(m!.codeFiles);
    expect(uniq.size).toBe(m!.codeFiles.length);
  });
});

// ── Ignore patterns ───────────────────────────────────────────────────────────

describe("ignore patterns", () => {
  it("excludes code files matching ignore_code patterns", async () => {
    write("src/api/users.ts", "export function getUser() {}");
    write("src/api/users.test.ts", "test('foo', () => {})");
    write("docs/api/users.md", "# Users\nSee `src/api/users.test.ts`.");

    const cfg: DriftConfig = { ...baseCfg, ignore_code: ["**/*.test.ts"] };
    const mappings = await buildMappings(tmp, cfg);
    const m = mappings.find((x) => x.docFile.includes("users.md"));
    // users.test.ts should not be in any mapping's codeFiles
    const allCode = mappings.flatMap((x) => x.codeFiles);
    expect(allCode.some((f) => f.includes(".test.ts"))).toBe(false);
  });
});

// ── No docs dir ───────────────────────────────────────────────────────────────

describe("edge cases", () => {
  it("returns empty array when no doc files exist", async () => {
    write("src/api/users.ts", "export function getUser() {}");
    // No docs written
    const mappings = await buildMappings(tmp, baseCfg);
    expect(mappings).toHaveLength(0);
  });
});
