import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import type { Finding } from "../types.js";

const CACHE_DIR_NAME = ".dochealth-cache";
const HISTORY_FILE = "history.json";
const USAGE_FILE = "usage.json";

export interface SemanticRuleResult {
  findings: Finding[];
  tokens: { input: number; output: number };
  score?: number; // for ai-readiness-score
}

export interface CacheEntry {
  timestamp: number;
  model: string;
  results: Record<string, SemanticRuleResult>;
}

export interface HistoryEntry {
  timestamp: string;
  aggregateScore: number;
  totalFiles: number;
  findingsCount: number;
}

export interface UsageRecord {
  totalInputTokens: number;
  totalOutputTokens: number;
  totalEstimatedCostUsd: number;
  runCount: number;
  lastUpdated: string;
}

function getCacheDir(cwd: string): string {
  return path.join(cwd, CACHE_DIR_NAME);
}

export function cacheKey(fileContent: string, ruleId: string, model: string): string {
  return createHash("sha256")
    .update(fileContent + "\x00" + ruleId + "\x00" + model)
    .digest("hex");
}

function entryCachePath(cwd: string, key: string): string {
  return path.join(getCacheDir(cwd), `${key}.json`);
}

function ensureCacheDir(cwd: string): void {
  mkdirSync(getCacheDir(cwd), { recursive: true });
}

export function readCacheEntry(
  cwd: string,
  key: string,
  ttlDays: number
): CacheEntry | null {
  const filePath = entryCachePath(cwd, key);
  if (!existsSync(filePath)) return null;

  try {
    const raw = readFileSync(filePath, "utf8");
    const entry = JSON.parse(raw) as CacheEntry;
    const ageMs = Date.now() - entry.timestamp;
    const ttlMs = ttlDays * 24 * 60 * 60 * 1000;
    if (ageMs > ttlMs) return null;
    return entry;
  } catch {
    return null;
  }
}

export function writeCacheEntry(cwd: string, key: string, entry: CacheEntry): void {
  ensureCacheDir(cwd);
  const filePath = entryCachePath(cwd, key);
  writeFileSync(filePath, JSON.stringify(entry, null, 2), "utf8");
}

export function clearCache(cwd: string): number {
  const dir = getCacheDir(cwd);
  if (!existsSync(dir)) return 0;

  let count = 0;
  for (const file of readdirSync(dir)) {
    if (file.endsWith(".json") && file !== HISTORY_FILE && file !== USAGE_FILE) {
      rmSync(path.join(dir, file));
      count++;
    }
  }
  return count;
}

export function getCacheStats(cwd: string): { entries: number; sizeBytes: number } {
  const dir = getCacheDir(cwd);
  if (!existsSync(dir)) return { entries: 0, sizeBytes: 0 };

  let entries = 0;
  let sizeBytes = 0;
  for (const file of readdirSync(dir)) {
    if (file.endsWith(".json") && file !== HISTORY_FILE && file !== USAGE_FILE) {
      const stat = statSync(path.join(dir, file));
      entries++;
      sizeBytes += stat.size;
    }
  }
  return { entries, sizeBytes };
}

// ── History tracking ──────────────────────────────────────────────────────────

export function appendHistory(cwd: string, entry: HistoryEntry): void {
  ensureCacheDir(cwd);
  const filePath = path.join(getCacheDir(cwd), HISTORY_FILE);
  let entries: HistoryEntry[] = [];
  if (existsSync(filePath)) {
    try {
      entries = JSON.parse(readFileSync(filePath, "utf8")) as HistoryEntry[];
    } catch {
      entries = [];
    }
  }
  entries.push(entry);
  // Keep last 90 entries
  if (entries.length > 90) entries = entries.slice(-90);
  writeFileSync(filePath, JSON.stringify(entries, null, 2), "utf8");
}

export function readHistory(cwd: string): HistoryEntry[] {
  const filePath = path.join(getCacheDir(cwd), HISTORY_FILE);
  if (!existsSync(filePath)) return [];
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as HistoryEntry[];
  } catch {
    return [];
  }
}

// ── Usage tracking ────────────────────────────────────────────────────────────

export function readUsage(cwd: string): UsageRecord {
  const filePath = path.join(getCacheDir(cwd), USAGE_FILE);
  if (existsSync(filePath)) {
    try {
      return JSON.parse(readFileSync(filePath, "utf8")) as UsageRecord;
    } catch {
      // Fall through to return empty
    }
  }
  return {
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalEstimatedCostUsd: 0,
    runCount: 0,
    lastUpdated: new Date().toISOString()
  };
}

export function appendUsage(
  cwd: string,
  inputTokens: number,
  outputTokens: number,
  costUsd: number
): void {
  ensureCacheDir(cwd);
  const record = readUsage(cwd);
  record.totalInputTokens += inputTokens;
  record.totalOutputTokens += outputTokens;
  record.totalEstimatedCostUsd += costUsd;
  record.runCount += 1;
  record.lastUpdated = new Date().toISOString();
  const filePath = path.join(getCacheDir(cwd), USAGE_FILE);
  writeFileSync(filePath, JSON.stringify(record, null, 2), "utf8");
}

export function clearUsage(cwd: string): void {
  ensureCacheDir(cwd);
  const filePath = path.join(getCacheDir(cwd), USAGE_FILE);
  const empty: UsageRecord = {
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalEstimatedCostUsd: 0,
    runCount: 0,
    lastUpdated: new Date().toISOString()
  };
  writeFileSync(filePath, JSON.stringify(empty, null, 2), "utf8");
}
