import { describe, it, expect, vi, beforeEach, type MockInstance } from "vitest";
import { isShallowClone, getChangedFiles, getFileLastModified } from "../../src/drift/git.js";

// ── Mock simple-git ───────────────────────────────────────────────────────────

const mockRaw = vi.fn();
const mockLog = vi.fn();
const mockDiffSummary = vi.fn();
const mockDiff = vi.fn();

vi.mock("simple-git", () => ({
  simpleGit: vi.fn(() => ({
    raw: mockRaw,
    log: mockLog,
    diffSummary: mockDiffSummary,
    diff: mockDiff
  }))
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ── isShallowClone ────────────────────────────────────────────────────────────

describe("isShallowClone", () => {
  it("returns true when git says true", async () => {
    mockRaw.mockResolvedValue("true\n");
    expect(await isShallowClone("/cwd")).toBe(true);
  });

  it("returns false when git says false", async () => {
    mockRaw.mockResolvedValue("false\n");
    expect(await isShallowClone("/cwd")).toBe(false);
  });

  it("returns false on git error", async () => {
    mockRaw.mockRejectedValue(new Error("not a repo"));
    expect(await isShallowClone("/cwd")).toBe(false);
  });
});

// ── getChangedFiles ───────────────────────────────────────────────────────────

describe("getChangedFiles", () => {
  function makeDiffSummary(files: { file: string }[]) {
    return { files };
  }

  it("returns empty array when diffSummary has no files", async () => {
    mockDiffSummary.mockResolvedValue(makeDiffSummary([]));
    const changes = await getChangedFiles("/cwd", "abc1234");
    expect(changes).toHaveLength(0);
  });

  it("returns one change per file", async () => {
    mockDiffSummary.mockResolvedValue(
      makeDiffSummary([{ file: "src/api/users.ts" }, { file: "src/api/posts.ts" }])
    );
    mockLog.mockResolvedValue({ all: [] });
    mockDiff.mockResolvedValue("");
    const changes = await getChangedFiles("/cwd", "abc1234");
    expect(changes).toHaveLength(2);
    expect(changes[0]!.file).toBe("src/api/users.ts");
  });

  it("filters files matching ignore patterns", async () => {
    mockDiffSummary.mockResolvedValue(
      makeDiffSummary([
        { file: "src/api/users.ts" },
        { file: "src/__tests__/users.test.ts" }
      ])
    );
    mockLog.mockResolvedValue({ all: [] });
    mockDiff.mockResolvedValue("");
    const changes = await getChangedFiles("/cwd", "abc1234", ["**/*.test.ts"]);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.file).toBe("src/api/users.ts");
  });

  it("populates commits from git log", async () => {
    mockDiffSummary.mockResolvedValue(makeDiffSummary([{ file: "src/api/users.ts" }]));
    mockLog.mockResolvedValue({
      all: [{ hash: "deadbeef", date: "2026-04-01T00:00:00Z", message: "update api", author_name: "Dev" }]
    });
    mockDiff.mockResolvedValue("");
    const [change] = await getChangedFiles("/cwd", "abc1234");
    expect(change!.commits).toHaveLength(1);
    expect(change!.commits[0]!.hash).toBe("deadbeef");
  });

  it("classifies api-change diff correctly", async () => {
    mockDiffSummary.mockResolvedValue(makeDiffSummary([{ file: "src/api/users.ts" }]));
    mockLog.mockResolvedValue({ all: [] });
    mockDiff.mockResolvedValue(
      "+export function getUser(id: string, opts: Options): Promise<User>\n" +
        "-export function getUser(id: string): Promise<User>\n"
    );
    const [change] = await getChangedFiles("/cwd", "abc1234");
    expect(change!.diffClassification).toBe("api-change");
    expect(change!.signatureChanged).toBe(true);
  });

  it("classifies format-only diff correctly", async () => {
    mockDiffSummary.mockResolvedValue(makeDiffSummary([{ file: "src/api/users.ts" }]));
    mockLog.mockResolvedValue({ all: [] });
    mockDiff.mockResolvedValue(
      "+// Updated comment\n" +
        "-// Old comment\n"
    );
    const [change] = await getChangedFiles("/cwd", "abc1234");
    expect(change!.diffClassification).toBe("format");
  });

  it("detects new exports", async () => {
    mockDiffSummary.mockResolvedValue(makeDiffSummary([{ file: "src/api/users.ts" }]));
    mockLog.mockResolvedValue({ all: [] });
    mockDiff.mockResolvedValue("+export function bulkCreate(users: User[]): Promise<User[]>\n");
    const [change] = await getChangedFiles("/cwd", "abc1234");
    expect(change!.newExports).toContain("bulkCreate");
  });

  it("detects removed exports", async () => {
    mockDiffSummary.mockResolvedValue(makeDiffSummary([{ file: "src/api/users.ts" }]));
    mockLog.mockResolvedValue({ all: [] });
    mockDiff.mockResolvedValue("-export function legacyCreate(data: any): any\n");
    const [change] = await getChangedFiles("/cwd", "abc1234");
    expect(change!.removedExports).toContain("legacyCreate");
  });
});

// ── getFileLastModified ───────────────────────────────────────────────────────

describe("getFileLastModified", () => {
  it("returns date from latest commit", async () => {
    mockLog.mockResolvedValue({ latest: { date: "2026-03-15T10:00:00Z" } });
    const date = await getFileLastModified("/cwd", "docs/api.md");
    expect(date).toBe("2026-03-15T10:00:00Z");
  });

  it("returns null when no commits", async () => {
    mockLog.mockResolvedValue({ latest: null });
    const date = await getFileLastModified("/cwd", "docs/new.md");
    expect(date).toBeNull();
  });

  it("returns null on git error", async () => {
    mockLog.mockRejectedValue(new Error("not found"));
    const date = await getFileLastModified("/cwd", "docs/gone.md");
    expect(date).toBeNull();
  });
});
