import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type { DocHealthConfig } from "../../types.js";

export interface TermEntry {
  canonical: string;
  variants: string[];
}

function normalizeTerminology(raw: unknown): TermEntry[] {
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

export function loadTerminology(config: DocHealthConfig, cwd: string): TermEntry[] {
  const absolutePath = path.resolve(cwd, config.terminology.file);
  if (!existsSync(absolutePath)) return [];

  try {
    const raw = readFileSync(absolutePath, "utf8");
    return normalizeTerminology(YAML.parse(raw));
  } catch {
    return [];
  }
}
