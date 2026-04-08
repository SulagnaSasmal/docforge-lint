import { describe, it, expect, vi, beforeEach } from "vitest";
import { runDriftCheck } from "../../src/drift/runner.js";
import type { DriftConfig, DriftMappingFile } from "../../src/types.js";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("../../src/drift/mapping-file.js", () => ({
  readMappingFile: vi.fn(),
  writeMappingFile: vi.fn(),
  appendDriftHistory: vi.fn(),
  readDriftHistory: vi.fn(() => [])
}));

vi.mock("../../src/drift/git.js", () => ({
  isShallowClone: vi.fn(async () => false),
  normalizeSince: vi.fn(async () => "abc1234"),
  getChangedFiles: vi.fn(async () => []),
  getFileLastModified: vi.fn(async () => null)
}));

import {
  readMappingFile,
  writeMappingFile,
  appendDriftHistory
} from "../../src/drift/mapping-file.js";
import {
  isShallowClone,
  normalizeSince,
  getChangedFiles,
  getFileLastModified
} from "../../src/drift/git.js";

const readMappingFileMock = vi.mocked(readMappingFile);
const writeMappingFileMock = vi.mocked(writeMappingFile);
const isShallowCloneMock = vi.mocked(isShallowClone);
const getChangedFilesMock = vi.mocked(getChangedFiles);
const getFileLastModifiedMock = vi.mocked(getFileLastModified);

const cfg: DriftConfig = {
  enabled: true,
  code_dir: "./src",
  docs_dir: "./docs",
  mapping_file: ".dochealth-drift.json",
  strategies: { explicit: true, conventional: true, frontmatter: true },
  risk_thresholds: { high_days_stale: 90, medium_days_stale: 30 },
  notifications: { github_issues: false, slack_webhook: null },
  ignore_code: []
};

const baseMapping: DriftMappingFile = {
  version: "1",
  createdAt: "2026-01-01T00:00:00Z",
  mappings: [
    {
      docFile: "docs/api/users.md",
      codeFiles: ["src/api/users.ts"],
      strategies: ["conventional"]
    }
  ]
};

function makeCodeChange(overrides = {}) {
  return {
    file: "src/api/users.ts",
    changeType: "modified" as const,
    commits: [{ hash: "deadbeef", date: "2026-04-01T00:00:00Z", message: "fix", author: "Dev" }],
    diffClassification: "implementation" as const,
    newExports: [],
    removedExports: [],
    signatureChanged: false,
    ...overrides
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(normalizeSince).mockResolvedValue("abc1234");
  isShallowCloneMock.mockResolvedValue(false);
  getChangedFilesMock.mockResolvedValue([]);
  getFileLastModifiedMock.mockResolvedValue(null);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("runDriftCheck", () => {
  it("throws when no mapping file exists", async () => {
    readMappingFileMock.mockReturnValue(null);
    await expect(runDriftCheck("/cwd", cfg)).rejects.toThrow("drift init");
  });

  it("returns empty results when no code files changed", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    getChangedFilesMock.mockResolvedValue([]);

    const report = await runDriftCheck("/cwd", cfg);
    expect(report.results).toHaveLength(0);
    expect(report.summary.total).toBe(0);
  });

  it("flags drift when mapped code changed but doc did not", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    // Code file changed
    getChangedFilesMock.mockResolvedValue([makeCodeChange()]);
    // Doc last modified long ago
    getFileLastModifiedMock.mockResolvedValue("2025-12-01T00:00:00Z");

    const report = await runDriftCheck("/cwd", cfg);
    expect(report.results).toHaveLength(1);
    expect(report.results[0]!.docFile).toBe("docs/api/users.md");
    expect(["HIGH", "MEDIUM", "LOW"]).toContain(report.results[0]!.riskLevel);
  });

  it("skips doc when it was also updated in the same window", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    // Both code and doc appear in changed files
    getChangedFilesMock.mockResolvedValue([
      makeCodeChange({ file: "src/api/users.ts" }),
      makeCodeChange({ file: "docs/api/users.md" })
    ]);

    const report = await runDriftCheck("/cwd", cfg);
    expect(report.results).toHaveLength(0);
  });

  it("includes shallow clone warning", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    isShallowCloneMock.mockResolvedValue(true);
    getChangedFilesMock.mockResolvedValue([]);

    const report = await runDriftCheck("/cwd", cfg);
    expect(report.warnings.some((w) => w.includes("Shallow clone"))).toBe(true);
  });

  it("updates lastChecked in mapping file after check", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    getChangedFilesMock.mockResolvedValue([]);

    await runDriftCheck("/cwd", cfg);
    expect(writeMappingFileMock).toHaveBeenCalledOnce();
    const written = writeMappingFileMock.mock.calls[0]![2] as DriftMappingFile;
    expect(written.lastChecked).toBeDefined();
  });

  it("appends history entry after each check", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    getChangedFilesMock.mockResolvedValue([]);

    await runDriftCheck("/cwd", cfg);
    expect(vi.mocked(appendDriftHistory)).toHaveBeenCalledOnce();
  });

  it("assigns HIGH risk when signature changed", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    getChangedFilesMock.mockResolvedValue([makeCodeChange({ signatureChanged: true })]);
    getFileLastModifiedMock.mockResolvedValue("2025-10-01T00:00:00Z");

    const report = await runDriftCheck("/cwd", cfg);
    expect(report.results[0]!.riskLevel).toBe("HIGH");
  });

  it("includes since and checkedAt in report", async () => {
    readMappingFileMock.mockReturnValue(baseMapping);
    getChangedFilesMock.mockResolvedValue([]);

    const report = await runDriftCheck("/cwd", cfg, "2026-03-01");
    expect(report.since).toBe("2026-03-01");
    expect(report.checkedAt).toBeDefined();
  });
});
