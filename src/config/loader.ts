import { cosmiconfigSync } from "cosmiconfig";
import type { ConfigLoadResult, DocHealthConfig } from "../types.js";
import { DocHealthConfigError } from "../types.js";
import { DEFAULT_CONFIG, mergeConfig } from "./defaults.js";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeConfig(raw: unknown): Partial<DocHealthConfig> {
  if (!isPlainObject(raw)) {
    throw new DocHealthConfigError(".dochealth configuration must be a YAML mapping.");
  }
  return raw as Partial<DocHealthConfig>;
}

export function loadConfig(cwd = process.cwd(), thresholdOverride?: number, configPath?: string): ConfigLoadResult {
  const explorer = cosmiconfigSync("dochealth", {
    searchPlaces: [
      ".dochealth.yml",
      ".dochealth.yaml",
      ".dochealth.json",
      "package.json"
    ]
  });

  const result = configPath ? explorer.load(configPath) : explorer.search(cwd);
  const warnings: string[] = [];
  const merged = result?.config ? mergeConfig(normalizeConfig(result.config)) : mergeConfig();

  if (!result) {
    warnings.push("No .dochealth.yml found. Using built-in defaults.");
  }

  const threshold = thresholdOverride ?? merged.score.threshold;
  if (Number.isNaN(threshold) || threshold < 0 || threshold > 100) {
    throw new DocHealthConfigError("score.threshold must be a number between 0 and 100.");
  }

  return {
    config: {
      ...merged,
      score: {
        ...merged.score,
        threshold
      }
    },
    filepath: result?.filepath,
    usedDefaults: !result,
    warnings
  };
}

export { DEFAULT_CONFIG };
