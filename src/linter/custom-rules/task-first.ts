import type { Finding, ParsedDocument, RuleContext } from "../../types.js";

const NON_IMPERATIVE_STARTERS = new Set([
  "a",
  "an",
  "after",
  "before",
  "by",
  "if",
  "in",
  "it",
  "once",
  "the",
  "this",
  "these",
  "those",
  "when",
  "you",
  "your"
]);

function getFirstParagraph(content: string): { text: string; line: number } | undefined {
  const lines = content.split(/\r?\n/);
  let inBody = false;
  let paragraph: string[] = [];
  let paragraphLine = 1;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!inBody && line.startsWith("# ")) {
      inBody = true;
      continue;
    }

    if (!inBody && line.length > 0) {
      inBody = true;
    }

    if (!inBody) {
      continue;
    }

    if (line.length === 0) {
      if (paragraph.length > 0) {
        break;
      }

      continue;
    }

    if (line.startsWith("#")) {
      continue;
    }

    if (paragraph.length === 0) {
      paragraphLine = index + 1;
    }

    paragraph.push(line);
  }

  if (paragraph.length === 0) {
    return undefined;
  }

  return {
    text: paragraph.join(" "),
    line: paragraphLine
  };
}

function looksImperative(paragraph: string): boolean {
  const normalized = paragraph.trim().replace(/^['"“”]+/, "");
  if (/^To\s+[A-Za-z]+\b/.test(normalized)) {
    return true;
  }

  const firstWord = normalized.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!firstWord || NON_IMPERATIVE_STARTERS.has(firstWord)) {
    return false;
  }

  if (/(ing|ed|ly|s)$/.test(firstWord)) {
    return false;
  }

  return /^[a-z][a-z-]*$/i.test(firstWord);
}

export function runTaskFirstRule(document: ParsedDocument, _context: RuleContext): Finding[] {
  if (document.frontmatter.topic_type !== "task") {
    return [];
  }

  const firstParagraph = getFirstParagraph(document.content);
  if (!firstParagraph || looksImperative(firstParagraph.text)) {
    return [];
  }

  return [
    {
      ruleId: "custom/task-first",
      message: "Task topics should begin with an imperative instruction or a 'To <verb>' phrase.",
      severity: "error",
      filePath: document.filePath,
      relativePath: document.relativePath,
      line: firstParagraph.line,
      column: 1,
      source: "custom",
      suggestion: "Rewrite the opening paragraph to start with an action, for example: 'Install the package...'"
    }
  ];
}