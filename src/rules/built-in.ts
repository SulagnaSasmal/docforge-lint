import type { Finding, ParsedDocument, RuleContext } from "../types.js";
import { runTaskFirstRule } from "./structural/task-first.js";
import { runHeadingHierarchyRule } from "./structural/heading-hierarchy.js";
import { runStandaloneContextRule } from "./structural/standalone-context.js";
import { runProgressiveDisclosureRule } from "./structural/progressive-disclosure.js";

export function deduplicateFindings(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.ruleId}:${f.line}:${f.column}:${f.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sortFindings(findings: Finding[]): Finding[] {
  return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}

export function runStructuralRules(document: ParsedDocument, context: RuleContext, filter?: string): Finding[] {
  const rules: Array<(doc: ParsedDocument, ctx: RuleContext) => Finding[]> = [
    runTaskFirstRule,
    runHeadingHierarchyRule,
    runStandaloneContextRule,
    runProgressiveDisclosureRule
  ];

  return rules
    .filter((rule) => !filter || rule.name.includes(filter.replace("structural/", "").replace(/-/g, "")))
    .flatMap((rule) => rule(document, context));
}
