import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type { Finding, ParsedDocument, RuleContext } from "../../types.js";

interface TermEntry {
  canonical: string;
  variants: string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getLineAndColumn(content: string, index: number): { line: number; column: number } {
  const prefix = content.slice(0, index);
  const line = prefix.split(/\r?\n/).length;
  const column = prefix.length - prefix.lastIndexOf("\n");
  return { line, column };
}

function normalizeTerminology(raw: unknown): TermEntry[] {
  if (!raw || typeof raw !== "object") {
    return [];
  }

  if (Array.isArray((raw as { terms?: unknown }).terms)) {
    return ((raw as { terms: Array<{ canonical?: unknown; variants?: unknown }> }).terms ?? [])
      .filter((entry) => typeof entry.canonical === "string")
      .map((entry) => ({
        canonical: entry.canonical as string,
        variants: Array.isArray(entry.variants)
          ? entry.variants.filter((variant): variant is string => typeof variant === "string")
          : []
      }));
  }

  const termsBlock = (raw as { terms?: unknown }).terms;
  if (termsBlock && typeof termsBlock === "object" && !Array.isArray(termsBlock)) {
    return Object.entries(termsBlock as Record<string, unknown>).flatMap(([canonical, value]) => {
      if (Array.isArray(value)) {
        return [{ canonical, variants: value.filter((item): item is string => typeof item === "string") }];
      }

      if (value && typeof value === "object") {
        const variants = Array.isArray((value as { variants?: unknown }).variants)
          ? ((value as { variants: unknown[] }).variants.filter(
              (item): item is string => typeof item === "string"
            ) as string[])
          : [];
        return [{ canonical, variants }];
      }

      return [];
    });
  }

  return Object.entries(raw as Record<string, unknown>).flatMap(([canonical, value]) => {
    if (!Array.isArray(value)) {
      return [];
    }

    return [{ canonical, variants: value.filter((item): item is string => typeof item === "string") }];
  });
}

function loadTerminology(context: RuleContext): TermEntry[] {
  const absolutePath = path.resolve(context.cwd, context.config.terminology.terms_file);
  if (!existsSync(absolutePath)) {
    return [];
  }

  const raw = readFileSync(absolutePath, "utf8");
  return normalizeTerminology(YAML.parse(raw));
}

export function runTerminologyRule(document: ParsedDocument, context: RuleContext): Finding[] {
  const terms = loadTerminology(context);
  if (terms.length === 0) {
    return [];
  }

  const findings: Finding[] = [];
  for (const entry of terms) {
    for (const variant of entry.variants) {
      const regex = new RegExp(`\\b${escapeRegExp(variant)}\\b`, "gi");
      for (const match of document.content.matchAll(regex)) {
        const matchIndex = match.index ?? -1;
        if (matchIndex < 0) {
          continue;
        }

        const position = getLineAndColumn(document.content, matchIndex);
        findings.push({
          ruleId: "custom/terminology",
          message: `Use canonical term '${entry.canonical}' instead of '${match[0]}'.`,
          severity: "error",
          filePath: document.filePath,
          relativePath: document.relativePath,
          line: position.line,
          column: position.column,
          source: "custom",
          suggestion: `Replace '${match[0]}' with '${entry.canonical}'.`
        });
      }
    }
  }

  return findings;
}