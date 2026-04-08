import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import type { DriftHistoryEntry, DriftMappingFile } from "../types.js";

const HISTORY_FILE = ".dochealth-cache/drift-history.json";
const MAX_HISTORY = 90;

export function getMappingFilePath(cwd: string, mappingFile: string): string {
  return resolve(cwd, mappingFile);
}

export function readMappingFile(cwd: string, mappingFile: string): DriftMappingFile | null {
  const fp = getMappingFilePath(cwd, mappingFile);
  if (!existsSync(fp)) return null;
  try {
    return JSON.parse(readFileSync(fp, "utf-8")) as DriftMappingFile;
  } catch {
    return null;
  }
}

export function writeMappingFile(cwd: string, mappingFile: string, data: DriftMappingFile): void {
  const fp = getMappingFilePath(cwd, mappingFile);
  const dir = dirname(fp);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(fp, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

export function appendDriftHistory(cwd: string, entry: Omit<DriftHistoryEntry, "timestamp">): void {
  const fp = resolve(cwd, HISTORY_FILE);
  const dir = dirname(fp);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  let history: DriftHistoryEntry[] = [];
  if (existsSync(fp)) {
    try {
      history = JSON.parse(readFileSync(fp, "utf-8")) as DriftHistoryEntry[];
    } catch { /* reset */ }
  }

  history.push({ timestamp: new Date().toISOString(), ...entry });
  if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
  writeFileSync(fp, JSON.stringify(history, null, 2) + "\n", "utf-8");
}

export function readDriftHistory(cwd: string): DriftHistoryEntry[] {
  const fp = resolve(cwd, HISTORY_FILE);
  if (!existsSync(fp)) return [];
  try {
    return JSON.parse(readFileSync(fp, "utf-8")) as DriftHistoryEntry[];
  } catch {
    return [];
  }
}
