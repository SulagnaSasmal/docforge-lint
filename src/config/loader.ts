import { cosmiconfigSync } from "cosmiconfig";
import type { ConfigLoadResult, DocforgeConfig } from "../types.js";
import { DocforgeConfigError } from "../types.js";
import { DEFAULT_CONFIG, mergeConfig } from "./defaults.js";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeConfig(raw: unknown): Partial<DocforgeConfig> {
  if (!isPlainObject(raw)) {
    throw new DocforgeConfigError(".docforge configuration must be a YAML mapping.");
  }

  return raw as Partial<DocforgeConfig>;
}

export function loadConfig(cwd = process.cwd(), thresholdOverride?: number): ConfigLoadResult {
  const explorer = cosmiconfigSync("docforge", {
    searchPlaces: [".docforge.yml", ".docforge.yaml", "package.json"]
  });

  const result = explorer.search(cwd);
  const warnings: string[] = [];
  const merged = result?.config ? mergeConfig(normalizeConfig(result.config)) : mergeConfig();

  if (!result) {
    warnings.push("No .docforge.yml found. Using built-in defaults.");
  }

  const threshold = thresholdOverride ?? merged.score_threshold;
  if (Number.isNaN(threshold) || threshold < 0 || threshold > 100) {
    throw new DocforgeConfigError("score_threshold must be a number between 0 and 100.");
  }

  return {
    config: {
      ...merged,
      score_threshold: threshold
    },
    filepath: result?.filepath,
    usedDefaults: !result,
    warnings
  };
}

export { DEFAULT_CONFIG };