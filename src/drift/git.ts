import { simpleGit } from "simple-git";
import type { CodeChange, CodeChangeType, CommitInfo } from "../types.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function looksLikeCommitHash(s: string): boolean {
  return /^[0-9a-f]{7,40}$/i.test(s);
}

function matchesAnyGlob(filePath: string, patterns: string[]): boolean {
  // Simple glob → regex conversion for the common patterns in ignore_code
  return patterns.some((p) => {
    const re = new RegExp(
      "^" +
        p
          .replace(/[.+^${}()|[\]\\]/g, "\\$&") // escape regex special chars (except * ?)
          .replace(/\\\./g, "\\.")               // already escaped dots — keep
          .replace(/\*\*/g, "\u0001")            // placeholder for **
          .replace(/\*/g, "[^/]*")               // * → any non-separator chars
          .replace(/\u0001/g, ".*")              // ** → any chars including /
          .replace(/\?/g, "[^/]") +
        "$"
    );
    return re.test(filePath);
  });
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function isShallowClone(cwd: string): Promise<boolean> {
  const git = simpleGit(cwd);
  try {
    const result = await git.raw(["rev-parse", "--is-shallow-repository"]);
    return result.trim() === "true";
  } catch {
    return false;
  }
}

/**
 * Normalize a date-or-commit-hash `since` value to a commit hash.
 * Returns null if no commits exist before the given date (brand-new repo).
 */
export async function normalizeSince(cwd: string, since: string): Promise<string | null> {
  const git = simpleGit(cwd);

  if (looksLikeCommitHash(since)) {
    // Verify it exists
    try {
      await git.raw(["rev-parse", "--verify", since]);
      return since;
    } catch {
      throw new Error(`Commit ${since} not found in repository`);
    }
  }

  // Date string — find the most recent commit at or before that date
  try {
    const result = await git.raw(["rev-list", "-n", "1", `--before=${since}`, "HEAD"]);
    const hash = result.trim();
    return hash || null;
  } catch {
    return null;
  }
}

/**
 * Get all code files changed between `since` and HEAD, enriched with
 * diff classification and export-change data.
 */
export async function getChangedFiles(
  cwd: string,
  sinceCommit: string,
  ignorePatterns: string[] = []
): Promise<CodeChange[]> {
  const git = simpleGit(cwd);

  let diffStat;
  try {
    diffStat = await git.diffSummary([sinceCommit, "HEAD"]);
  } catch {
    // sinceCommit may be the initial commit — fall back to first-parent diff
    try {
      const firstCommit = (await git.raw(["rev-list", "--max-parents=0", "HEAD"])).trim();
      diffStat = await git.diffSummary([firstCommit, "HEAD"]);
    } catch {
      return [];
    }
  }

  const changes: CodeChange[] = [];

  for (const entry of diffStat.files) {
    const file = "file" in entry ? entry.file : (entry as { before: string }).before;
    if (!file) continue;
    if (matchesAnyGlob(file, ignorePatterns)) continue;

    // Per-file commits
    let fileLog;
    try {
      fileLog = await git.log({ from: sinceCommit, to: "HEAD", file });
    } catch {
      fileLog = { all: [] };
    }
    const commits: CommitInfo[] = fileLog.all.map((c) => ({
      hash: c.hash,
      date: c.date,
      message: c.message,
      author: c.author_name
    }));

    // Diff text for classification
    let diffText = "";
    try {
      diffText = await git.diff([sinceCommit, "HEAD", "--", file]);
    } catch { /* ignore */ }

    const diffClassification = classifyDiff(diffText);
    const { newExports, removedExports } = extractExportChanges(diffText);
    const signatureChanged = detectSignatureChange(diffText);

    // Determine change type from diff-stat
    const entryAny = entry as unknown as { binary?: boolean; before?: string };
    const changeType: CodeChange["changeType"] = (() => {
      if (entryAny.binary) return "modified";
      if (typeof entryAny.before === "string" && entryAny.before !== file) return "renamed";
      return "modified";
    })();

    changes.push({
      file,
      changeType,
      commits,
      diffClassification,
      newExports,
      removedExports,
      signatureChanged
    });
  }

  return changes;
}

/**
 * Get the ISO date of the most recent commit that touched `file`.
 * Returns null if the file has never been committed or git fails.
 */
export async function getFileLastModified(cwd: string, file: string): Promise<string | null> {
  const git = simpleGit(cwd);
  try {
    const log = await git.log({ file, maxCount: 1 });
    return log.latest?.date ?? null;
  } catch {
    return null;
  }
}

// ── Diff analysis ─────────────────────────────────────────────────────────────

function classifyDiff(diff: string): CodeChangeType {
  if (!diff) return "implementation";

  const added = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
  const removed = diff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
  const allChanged = [...added, ...removed];

  // Export-level signature change → api-change
  const exportRe = /^[+-]export\s+(function|class|const|type|interface|enum)\s+\w+/;
  if (allChanged.some((l) => exportRe.test(l))) return "api-change";

  // Function parameter change → implementation
  const funcRe = /^[+-]\s*(export\s+)?(async\s+)?function\s+\w+\s*\(/;
  if (allChanged.some((l) => funcRe.test(l))) return "implementation";

  // Only comment / whitespace changes → format
  const substantive = allChanged.filter(
    (l) => !/^[+-]\s*(\/\/|\/\*|\*|#|$)/.test(l) && l.trim() !== "+" && l.trim() !== "-"
  );
  if (substantive.length === 0) return "format";

  return "implementation";
}

function extractExportChanges(diff: string): { newExports: string[]; removedExports: string[] } {
  const newExports: string[] = [];
  const removedExports: string[] = [];
  const re = /^([+-])export\s+(?:(?:async\s+)?function|class|const|let|var|type|interface|enum)\s+(\w+)/;
  for (const line of diff.split("\n")) {
    const m = re.exec(line);
    if (!m) continue;
    if (m[1] === "+") newExports.push(m[2]!);
    else removedExports.push(m[2]!);
  }
  return { newExports, removedExports };
}

function detectSignatureChange(diff: string): boolean {
  const lines = diff.split("\n");
  const sigRe = /^[+-]export\s+(function|class|const|type|interface)\s+\w+/;
  const paramRe = /^[+-]\s*(export\s+)?(async\s+)?function\s+\w+\s*\([^)]*\)/;
  return lines.some((l) => sigRe.test(l) || paramRe.test(l));
}
