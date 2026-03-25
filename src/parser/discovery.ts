import { existsSync } from "node:fs";
import path from "node:path";
import { globSync } from "glob";
import { DocforgeBuildError } from "../types.js";
import type { DocforgeConfig } from "../types.js";

export function resolveFilePath(cwd: string, filePath: string): string {
  return path.isAbsolute(filePath) ? path.normalize(filePath) : path.resolve(cwd, filePath);
}

export function discoverMarkdownFiles(config: DocforgeConfig, cwd: string): string[] {
  const absoluteContentDir = path.resolve(cwd, config.content_dir);
  if (!existsSync(absoluteContentDir)) {
    throw new DocforgeBuildError(`Configured content_dir does not exist: ${config.content_dir}`);
  }

  return globSync("**/*.md", {
    cwd: absoluteContentDir,
    absolute: true,
    nodir: true,
    windowsPathsNoEscape: true
  }).sort();
}

export function getTargetFiles(config: DocforgeConfig, cwd: string, filePath?: string): string[] {
  if (filePath) {
    const resolved = resolveFilePath(cwd, filePath);
    if (!existsSync(resolved)) {
      throw new DocforgeBuildError(`Target file does not exist: ${filePath}`);
    }

    return [resolved];
  }

  const discovered = discoverMarkdownFiles(config, cwd);
  if (discovered.length === 0) {
    throw new DocforgeBuildError(`No Markdown files found in ${config.content_dir}.`);
  }

  return discovered;
}