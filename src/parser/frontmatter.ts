import { readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { ParsedDocument } from "../types.js";

function countWords(text: string): number {
  const matches = text.trim().match(/\b[\p{L}\p{N}_'-]+\b/gu);
  return matches?.length ?? 0;
}

export function parseMarkdownFile(filePath: string, cwd: string): ParsedDocument {
  const raw = readFileSync(filePath, "utf8");
  const parsed = matter(raw);

  return {
    filePath,
    relativePath: path.relative(cwd, filePath),
    raw,
    content: parsed.content,
    frontmatter: parsed.data as Record<string, unknown>,
    wordCount: countWords(parsed.content)
  };
}
