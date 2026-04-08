import { clearCache, getCacheStats } from "../semantic/cache.js";

export function runCacheClearCommand(cwd = process.cwd()): void {
  const count = clearCache(cwd);
  process.stdout.write(`✓ Cleared ${count} cache entries from .dochealth-cache/\n`);
}

export function runCacheStatusCommand(cwd = process.cwd()): void {
  const { entries, sizeBytes } = getCacheStats(cwd);
  const kb = (sizeBytes / 1024).toFixed(1);
  process.stdout.write(`Cache: ${entries} entries, ${kb} KB  (.dochealth-cache/)\n`);
}
