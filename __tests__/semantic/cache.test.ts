import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, rmSync, existsSync } from "node:fs";
import path from "node:path";
import {
  cacheKey,
  readCacheEntry,
  writeCacheEntry,
  clearCache,
  getCacheStats,
  appendHistory,
  readHistory,
  appendUsage,
  readUsage,
  clearUsage,
  type CacheEntry
} from "../../src/semantic/cache.js";

const TMP = path.resolve("__tests__/tmp-cache");

beforeEach(() => {
  mkdirSync(TMP, { recursive: true });
});

afterEach(() => {
  if (existsSync(TMP)) rmSync(TMP, { recursive: true });
});

describe("cacheKey", () => {
  it("returns consistent SHA256 hex string", () => {
    const k1 = cacheKey("content", "rule/id", "model-x");
    const k2 = cacheKey("content", "rule/id", "model-x");
    expect(k1).toBe(k2);
    expect(k1).toMatch(/^[0-9a-f]{64}$/);
  });

  it("differs for different inputs", () => {
    expect(cacheKey("a", "r", "m")).not.toBe(cacheKey("b", "r", "m"));
    expect(cacheKey("a", "r", "m")).not.toBe(cacheKey("a", "r2", "m"));
    expect(cacheKey("a", "r", "m")).not.toBe(cacheKey("a", "r", "m2"));
  });
});

describe("readCacheEntry / writeCacheEntry", () => {
  it("returns null for missing entry", () => {
    expect(readCacheEntry(TMP, "nonexistent", 7)).toBeNull();
  });

  it("round-trips a cache entry", () => {
    const entry: CacheEntry = {
      timestamp: Date.now(),
      model: "test-model",
      results: {
        "rule/a": {
          findings: [],
          tokens: { input: 100, output: 30 }
        }
      }
    };
    const key = cacheKey("content", "rule/a", "test-model");
    writeCacheEntry(TMP, key, entry);
    const retrieved = readCacheEntry(TMP, key, 7);
    expect(retrieved).not.toBeNull();
    expect(retrieved!.model).toBe("test-model");
    expect(retrieved!.results["rule/a"]!.tokens.input).toBe(100);
  });

  it("returns null for expired entry (ttl=0)", () => {
    const key = cacheKey("content", "rule/a", "m");
    writeCacheEntry(TMP, key, { timestamp: Date.now() - 1000, model: "m", results: {} });
    expect(readCacheEntry(TMP, key, 0)).toBeNull();
  });

  it("returns entry within TTL", () => {
    const key = cacheKey("content", "rule/b", "m");
    writeCacheEntry(TMP, key, { timestamp: Date.now(), model: "m", results: {} });
    expect(readCacheEntry(TMP, key, 7)).not.toBeNull();
  });
});

describe("clearCache", () => {
  it("returns 0 when no cache dir exists", () => {
    expect(clearCache(path.join(TMP, "nonexistent"))).toBe(0);
  });

  it("removes cache entry files and returns count", () => {
    const key = cacheKey("x", "r", "m");
    writeCacheEntry(TMP, key, { timestamp: Date.now(), model: "m", results: {} });
    const count = clearCache(TMP);
    expect(count).toBeGreaterThanOrEqual(1);
    expect(readCacheEntry(TMP, key, 7)).toBeNull();
  });
});

describe("getCacheStats", () => {
  it("returns zero stats for empty dir", () => {
    const { entries, sizeBytes } = getCacheStats(path.join(TMP, "empty"));
    expect(entries).toBe(0);
    expect(sizeBytes).toBe(0);
  });

  it("counts entries and reports positive size", () => {
    const key = cacheKey("content", "rule", "model");
    writeCacheEntry(TMP, key, { timestamp: Date.now(), model: "model", results: {} });
    const { entries, sizeBytes } = getCacheStats(TMP);
    expect(entries).toBeGreaterThanOrEqual(1);
    expect(sizeBytes).toBeGreaterThan(0);
  });
});

describe("history tracking", () => {
  it("appends and reads history entries", () => {
    appendHistory(TMP, { timestamp: "2025-01-01T00:00:00Z", aggregateScore: 85, totalFiles: 10, findingsCount: 5 });
    appendHistory(TMP, { timestamp: "2025-01-02T00:00:00Z", aggregateScore: 88, totalFiles: 10, findingsCount: 3 });
    const history = readHistory(TMP);
    expect(history).toHaveLength(2);
    expect(history[0]!.aggregateScore).toBe(85);
    expect(history[1]!.aggregateScore).toBe(88);
  });

  it("returns empty array when no history file exists", () => {
    expect(readHistory(path.join(TMP, "new"))).toEqual([]);
  });
});

describe("usage tracking", () => {
  it("starts at zero", () => {
    const usage = readUsage(TMP);
    expect(usage.totalInputTokens).toBe(0);
    expect(usage.runCount).toBe(0);
  });

  it("accumulates usage across calls", () => {
    appendUsage(TMP, 100, 40, 0.002);
    appendUsage(TMP, 200, 60, 0.004);
    const usage = readUsage(TMP);
    expect(usage.totalInputTokens).toBe(300);
    expect(usage.totalOutputTokens).toBe(100);
    expect(usage.runCount).toBe(2);
    expect(usage.totalEstimatedCostUsd).toBeCloseTo(0.006);
  });

  it("clearUsage resets to zero", () => {
    appendUsage(TMP, 500, 100, 0.01);
    clearUsage(TMP);
    const usage = readUsage(TMP);
    expect(usage.totalInputTokens).toBe(0);
    expect(usage.runCount).toBe(0);
  });
});
