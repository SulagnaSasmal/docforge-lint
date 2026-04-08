import { existsSync } from "node:fs";
import path from "node:path";
import fg from "fast-glob";
import type { DocHealthConfig } from "../types.js";
import { DocHealthBuildError } from "../types.js";

export function resolveFilePath(cwd: string, filePath: string): string {
  return path.isAbsolute(filePath) ? path.normalize(filePath) : path.resolve(cwd, filePath);
}

export function discoverMarkdownFiles(
  config: DocHealthConfig,
  cwd: string,
  extraIgnore: string[] = []
): string[] {
  const absoluteContentDir = path.resolve(cwd, config.content_dir);
  if (!existsSync(absoluteContentDir)) {
    throw new DocHealthBuildError(`Configured content_dir does not exist: ${config.content_dir}`);
  }

  const ignorePatterns = [...config.ignore, ...extraIgnore];

  const files = fg.sync(["**/*.md", "**/*.mdx"], {
    cwd: absoluteContentDir,
    absolute: true,
    dot: false,
    ignore: ignorePatterns,
    onlyFiles: true
  });

  return files.sort();
}

export function getTargetFiles(
  config: DocHealthConfig,
  cwd: string,
  filePath?: string,
  extraIgnore: string[] = []
): string[] {
  if (filePath) {
    const resolved = resolveFilePath(cwd, filePath);
    if (!existsSync(resolved)) {
      throw new DocHealthBuildError(`Target file does not exist: ${filePath}`);
    }
    return [resolved];
  }

  const discovered = discoverMarkdownFiles(config, cwd, extraIgnore);
  if (discovered.length === 0) {
    throw new DocHealthBuildError(`No Markdown files found in ${config.content_dir}.`);
  }

  return discovered;
}
