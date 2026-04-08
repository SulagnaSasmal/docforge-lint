import { readFileSync, existsSync } from "node:fs";
import { resolve, relative, join, dirname } from "node:path";

/** Normalize to forward-slash paths for consistent cross-platform comparison */
function posix(p: string): string {
  return p.replace(/\\/g, "/");
}
import fg from "fast-glob";
import matter from "gray-matter";
import type { DocCodeMapping, DriftConfig, MappingStrategy } from "../types.js";

// ── Regex patterns for explicit reference detection ───────────────────────────

// Matches file paths like src/api/users.ts, ./commands/deploy.ts
const FILE_PATH_RE =
  /(?:^|[\s`'"(])((\.\.?\/)?(?:[\w-]+\/)*[\w.-]+\.(ts|js|tsx|jsx|py|go|rs|java|rb|cs))/gm;

// Matches API endpoint patterns
const API_ENDPOINT_RE = /`?(\/api\/[a-zA-Z0-9/_{}:.-]+)`?/g;

// ── Main entry point ──────────────────────────────────────────────────────────

export async function buildMappings(
  cwd: string,
  config: DriftConfig
): Promise<DocCodeMapping[]> {
  const docsDir = resolve(cwd, config.docs_dir);
  const codeDir = resolve(cwd, config.code_dir);

  const docFiles = await fg("**/*.md", { cwd: docsDir, absolute: true });
  const codeFiles = await fg("**/*.{ts,js,tsx,jsx,py,go,rs,java}", {
    cwd: codeDir,
    absolute: true,
    ignore: config.ignore_code
  });

  const codeFileSet = new Set(codeFiles.map((f) => posix(relative(cwd, f))));

  const mappings: DocCodeMapping[] = [];

  for (const docFile of docFiles) {
    const relDoc = posix(relative(cwd, docFile));
    const relDocFromDocs = posix(relative(docsDir, docFile));
    const linked = new Set<string>();
    const strategies = new Set<MappingStrategy>();

    let content = "";
    try {
      content = readFileSync(docFile, "utf-8");
    } catch {
      continue;
    }

    const { data: fm, content: body } = matter(content);

    // ── Strategy 1: Frontmatter ───────────────────────────────────────────────
    if (config.strategies.frontmatter) {
      applyFrontmatterStrategy(cwd, fm, codeFiles, linked, strategies);
    }

    // ── Strategy 2: Explicit references in body ───────────────────────────────
    if (config.strategies.explicit) {
      applyExplicitStrategy(cwd, codeDir, docFile, body, codeFileSet, codeFiles, linked, strategies);
    }

    // ── Strategy 3: Conventional path-similarity ──────────────────────────────
    if (config.strategies.conventional) {
      applyConventionalStrategy(
        cwd, codeDir, relDocFromDocs, codeFileSet, linked, strategies
      );
    }

    if (linked.size > 0) {
      mappings.push({
        docFile: relDoc,
        codeFiles: [...linked],
        strategies: [...strategies]
      });
    }
  }

  return mappings;
}

// ── Strategy implementations ──────────────────────────────────────────────────

function applyFrontmatterStrategy(
  cwd: string,
  fm: Record<string, unknown>,
  codeFiles: string[],
  linked: Set<string>,
  strategies: Set<MappingStrategy>
): void {
  // source_files: [path1, path2]
  const sourceFiles = (fm["source_files"] ?? fm["sourceFiles"]) as unknown;
  if (Array.isArray(sourceFiles)) {
    for (const sf of sourceFiles) {
      if (typeof sf !== "string") continue;
      const resolved = resolve(cwd, sf);
      if (existsSync(resolved)) {
        linked.add(posix(relative(cwd, resolved)));
        strategies.add("frontmatter");
      }
    }
  }

  // api_endpoint: /api/v1/users — map to files that define this route
  const endpoint = fm["api_endpoint"] as string | undefined;
  if (typeof endpoint === "string") {
    const bare = endpoint.replace(/^\/api\/v\d+/, "");
    for (const cf of codeFiles) {
      try {
        const code = readFileSync(cf, "utf-8");
        if (code.includes(endpoint) || (bare && code.includes(bare))) {
          linked.add(posix(relative(cwd, cf)));
          strategies.add("frontmatter");
        }
      } catch { /* skip unreadable */ }
    }
  }
}

function applyExplicitStrategy(
  cwd: string,
  codeDir: string,
  docFile: string,
  body: string,
  codeFileSet: Set<string>,
  codeFiles: string[],
  linked: Set<string>,
  strategies: Set<MappingStrategy>
): void {
  // File path references
  FILE_PATH_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = FILE_PATH_RE.exec(body)) !== null) {
    const ref = m[1]!;
    for (const candidate of [
      posix(relative(cwd, resolve(codeDir, ref))),
      posix(relative(cwd, resolve(dirname(docFile), ref))),
      posix(relative(cwd, resolve(cwd, ref)))
    ]) {
      if (codeFileSet.has(candidate)) {
        linked.add(candidate);
        strategies.add("explicit");
        break;
      }
    }
  }

  // API endpoint references
  API_ENDPOINT_RE.lastIndex = 0;
  while ((m = API_ENDPOINT_RE.exec(body)) !== null) {
    const endpoint = m[1]!;
    const bare = endpoint.replace(/^\/api\/v\d+/, "");
    for (const cf of codeFiles) {
      try {
        const code = readFileSync(cf, "utf-8");
        if (code.includes(endpoint) || (bare && code.includes(bare))) {
          linked.add(posix(relative(cwd, cf)));
          strategies.add("explicit");
        }
      } catch { /* skip */ }
    }
  }
}

function applyConventionalStrategy(
  cwd: string,
  codeDir: string,
  relDocFromDocs: string,     // path relative to docs dir, e.g. "api/users.md"
  codeFileSet: Set<string>,
  linked: Set<string>,
  strategies: Set<MappingStrategy>
): void {
  const withoutExt = relDocFromDocs.replace(/\.md$/, "");
  const parts = withoutExt.split("/");
  const exts = [".ts", ".js", ".tsx", ".jsx"];
  const found: string[] = [];

  // Direct path match: docs/api/users.md → src/api/users.ts
  for (const ext of exts) {
    const candidate = posix(relative(cwd, resolve(codeDir, withoutExt + ext)));
    if (codeFileSet.has(candidate)) found.push(candidate);
  }

  // docs/cli/X.md or docs/commands/X.md → src/commands/X.ts
  if (parts[0] === "cli" || parts[0] === "commands") {
    const name = parts[parts.length - 1]!;
    for (const ext of exts) {
      const c = posix(relative(cwd, resolve(codeDir, "commands", name + ext)));
      if (codeFileSet.has(c)) found.push(c);
    }
  }

  // docs/config/X.md → src/config/X.ts
  if (parts[0] === "config") {
    const name = parts[parts.length - 1]!;
    for (const ext of exts) {
      const c = posix(relative(cwd, resolve(codeDir, "config", name + ext)));
      if (codeFileSet.has(c)) found.push(c);
    }
  }

  // docs/api/X.md → src/api/X.ts (already covered above) or src/routes/X.ts
  if (parts[0] === "api") {
    const name = parts[parts.length - 1]!;
    for (const ext of exts) {
      for (const subdir of ["routes", "handlers", "controllers"]) {
        const c = posix(relative(cwd, resolve(codeDir, subdir, name + ext)));
        if (codeFileSet.has(c)) found.push(c);
      }
    }
  }

  for (const f of new Set(found)) {
    linked.add(f);
    strategies.add("conventional");
  }
}

// ── Utility: scan code files for doc references (reverse mapping) ─────────────

const SEE_TAG_RE = /@see\s+([\w./\\-]+\.md)/g;
const DOC_LINK_RE = /(?:docs?|documentation)[/\\]([\w./\\-]+\.md)/gi;

export function findCodeToDocReferences(codeFile: string): string[] {
  let content = "";
  try {
    content = readFileSync(codeFile, "utf-8");
  } catch {
    return [];
  }

  const refs: string[] = [];
  let m: RegExpExecArray | null;

  SEE_TAG_RE.lastIndex = 0;
  while ((m = SEE_TAG_RE.exec(content)) !== null) refs.push(m[1]!);

  DOC_LINK_RE.lastIndex = 0;
  while ((m = DOC_LINK_RE.exec(content)) !== null) refs.push(m[1]!);

  return [...new Set(refs)];
}

// ── Utility: list all code files that exist in both dirs ──────────────────────

export async function listCodeFiles(cwd: string, config: DriftConfig): Promise<string[]> {
  const codeDir = resolve(cwd, config.code_dir);
  const files = await fg("**/*.{ts,js,tsx,jsx,py,go,rs,java}", {
    cwd: codeDir,
    absolute: false,
    ignore: config.ignore_code
  });
  return files.map((f) => join(config.code_dir, f));
}
