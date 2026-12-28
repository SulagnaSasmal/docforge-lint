import type { Finding, ParsedDocument, TermFix } from "../../types.js";
import { maskCodeAndLinks } from "../../parser/mask.js";

export const RULE_ID = "terminology/canonical";

export interface TermEntry {
  canonical: string;
  variants: string[];
}

export function normalizeTerminology(raw: unknown): TermEntry[] {
  if (!raw || typeof raw !== "object") return [];

  const obj = raw as Record<string, unknown>;

  // Format: { terms: [ { canonical, variants } ] }
  if (Array.isArray(obj["terms"])) {
    return (obj["terms"] as Array<Record<string, unknown>>)
      .filter((entry) => typeof entry["canonical"] === "string")
      .map((entry) => ({
        canonical: entry["canonical"] as string,
        variants: Array.isArray(entry["variants"])
          ? (entry["variants"] as unknown[]).filter((v): v is string => typeof v === "string")
          : []
      }));
  }

  // Format: { terms: { "dbt Cloud": ["dbt cloud", ...] } }
  const termsBlock = obj["terms"];
  if (termsBlock && typeof termsBlock === "object" && !Array.isArray(termsBlock)) {
    return Object.entries(termsBlock as Record<string, unknown>).flatMap(([canonical, value]) => {
      const variants = Array.isArray(value)
        ? (value as unknown[]).filter((v): v is string => typeof v === "string")
        : [];
      return [{ canonical, variants }];
    });
  }

  return [];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getLineAndColumn(content: string, index: number): { line: number; column: number } {
  const prefix = content.slice(0, index);
  const line = prefix.split(/\r?\n/).length;
  const lastNewline = prefix.lastIndexOf("\n");
  return {
    line,
    column: lastNewline === -1 ? prefix.length + 1 : prefix.length - lastNewline
  };
}

export function findTermVariants(document: ParsedDocument, terms: TermEntry[]): Finding[] {
  const findings: Finding[] = [];

  const searchable = maskCodeAndLinks(document.content);
  const linesBefore = document.linesBeforeBody ?? 0;

  for (const entry of terms) {
    for (const variant of entry.variants) {
      const regex = new RegExp(`\\b${escapeRegExp(variant)}\\b`, "gi");
      for (const match of searchable.matchAll(regex)) {
        const matchIndex = match.index ?? -1;
        if (matchIndex < 0) continue;

        // Skip if the match is already the canonical form (case-sensitive check)
        if (match[0] === entry.canonical) continue;

        const position = getLineAndColumn(document.content, matchIndex);
        const fix: TermFix = {
          original: match[0],
          replacement: entry.canonical,
          offset: matchIndex,
          length: match[0].length
        };

        findings.push({
          ruleId: RULE_ID,
          message: `Use canonical term "${entry.canonical}" instead of "${match[0]}".`,
          severity: "error",
          filePath: document.filePath,
          relativePath: document.relativePath,
          line: position.line + linesBefore,
          column: position.column,
          source: "terminology",
          suggestion: `Replace "${match[0]}" with "${entry.canonical}".`,
          fix
        });
      }
    }
  }

  return findings;
}
