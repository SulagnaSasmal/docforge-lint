import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type { DocHealthConfig } from "../../types.js";
import { normalizeTerminology, type TermEntry } from "./terms.js";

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
