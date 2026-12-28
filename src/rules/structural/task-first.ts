import type { Finding, ParsedDocument, RuleContext } from "../../types.js";
import { maskCodeBlocks } from "../../parser/mask.js";

export const RULE_ID = "structural/task-first";

// 50+ common imperative verbs for documentation task topics
const IMPERATIVE_VERBS = new Set([
  "access", "activate", "add", "apply", "assign", "authenticate",
  "back", "build",
  "call", "change", "check", "choose", "clean", "clear", "clone",
    "close", "collect", "compare", "complete", "configure", "connect",
    "copy", "create", "customize",
  "debug", "define", "delete", "deploy", "disable", "discover",
    "download",
  "edit", "enable", "enter", "execute", "export",
  "filter", "find", "fix",
  "generate", "get",
  "import", "initialize", "install", "integrate",
  "launch", "link", "list", "load",
  "manage", "map", "migrate", "modify", "monitor", "move",
  "navigate",
  "open",
  "pin", "pull", "push",
  "refresh", "register", "remove", "rename", "replace", "reset",
    "resolve", "restart", "restore", "run",
  "save", "schedule", "search", "select", "set", "share", "specify",
    "start", "stop", "submit", "sync",
  "test", "toggle", "troubleshoot",
  "uninstall", "update", "upload", "use",
  "validate", "verify", "view"
]);

// Words that make a sentence clearly non-imperative
const NON_IMPERATIVE_STARTERS = new Set([
  "a", "an", "after", "before", "by", "if", "in", "it",
  "once", "the", "this", "these", "those", "when", "you", "your"
]);

interface Paragraph {
  text: string;
  line: number;
}

function getFirstParagraph(content: string): Paragraph | undefined {
  const lines = maskCodeBlocks(content).split(/\r?\n/);
  let inBody = false;
  const paragraph: string[] = [];
  let paragraphLine = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();

    if (!inBody && line.startsWith("# ")) {
      inBody = true;
      continue;
    }

    if (!inBody && line.length > 0) {
      inBody = true;
    }

    if (!inBody) continue;

    if (line.length === 0) {
      if (paragraph.length > 0) break;
      continue;
    }

    // Skip heading lines inside the body
    if (line.startsWith("#")) continue;

    if (paragraph.length === 0) paragraphLine = i + 1;
    paragraph.push(line);
  }

  if (paragraph.length === 0) return undefined;
  return { text: paragraph.join(" "), line: paragraphLine };
}

function looksImperative(text: string): boolean {
  const normalized = text.trim().replace(/^['"""]+/, "");

  // "To <verb> ..." pattern
  if (/^To\s+[A-Za-z]+\b/.test(normalized)) return true;

  const firstWord = normalized.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!firstWord) return false;

  // Explicitly non-imperative starters
  if (NON_IMPERATIVE_STARTERS.has(firstWord)) return false;

  // Match against known imperative verbs
  if (IMPERATIVE_VERBS.has(firstWord)) return true;

  // Reject common non-imperative suffixes
  if (/(ing|tion|tions|ness|ment|ity|ies)$/.test(firstWord)) return false;

  // Reject if it ends in -ed (past tense / adjective) but is not in the list
  if (/ed$/.test(firstWord)) return false;

  // Accept remaining bare verbs that don't end in -s (third-person)
  if (/[^s]$/.test(firstWord) && /^[a-z]+$/i.test(firstWord)) return true;

  return false;
}

export function runTaskFirstRule(document: ParsedDocument, _context: RuleContext): Finding[] {
  if (document.frontmatter["topic_type"] !== "task") return [];

  const firstParagraph = getFirstParagraph(document.content);
  if (!firstParagraph || looksImperative(firstParagraph.text)) return [];

  return [
    {
      ruleId: RULE_ID,
      message:
        "Task topics must open with an imperative instruction or a 'To <verb>' phrase.",
      severity: "error",
      filePath: document.filePath,
      relativePath: document.relativePath,
      line: firstParagraph.line + (document.linesBeforeBody ?? 0),
      column: 1,
      source: "structural",
      suggestion:
        "Rewrite the opening paragraph to start with an action verb, e.g. 'Install the package by running…' or 'To configure the service, edit…'"
    }
  ];
}
