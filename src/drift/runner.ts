import type { DriftConfig, DriftReport, DriftResult } from "../types.js";
import {
  readMappingFile,
  writeMappingFile,
  appendDriftHistory,
  readDriftHistory
} from "./mapping-file.js";
import { isShallowClone, normalizeSince, getChangedFiles, getFileLastModified } from "./git.js";
import { scoreRisk } from "./scorer.js";

const RISK_ORDER: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** 5-minute wall-clock timeout for an entire drift check run */
const RUN_TIMEOUT_MS = 5 * 60 * 1000;

export async function runDriftCheck(
  cwd: string,
  config: DriftConfig,
  sinceOverride?: string
): Promise<DriftReport> {
  const deadline = Date.now() + RUN_TIMEOUT_MS;
  const warnings: string[] = [];
  const checkedAt = new Date().toISOString();

  // Warn about shallow clones
  if (await isShallowClone(cwd)) {
    warnings.push(
      "Shallow clone detected — drift history may be incomplete. " +
        "Run `git fetch --unshallow` for full accuracy."
    );
  }

  // Load mapping file
  const mappingData = readMappingFile(cwd, config.mapping_file);
  if (!mappingData) {
    throw new Error(
      `No mapping file found at ${config.mapping_file}. Run 'dochealth drift init' first.`
    );
  }

  // Resolve `since` to a commit hash
  const rawSince =
    sinceOverride ??
    mappingData.lastChecked ??
    new Date(Date.now() - 30 * 86400000).toISOString();

  let sinceCommit: string | null;
  try {
    sinceCommit = await normalizeSince(cwd, rawSince);
  } catch (err) {
    warnings.push(`Could not resolve since reference "${rawSince}": ${(err as Error).message}`);
    sinceCommit = null;
  }

  const results: DriftResult[] = [];

  if (sinceCommit) {
    // Get all changed code files in that range
    const allCodeChanges = await getChangedFiles(cwd, sinceCommit, config.ignore_code);
    const changesByFile = new Map(allCodeChanges.map((c) => [c.file, c]));

    for (const mapping of mappingData.mappings) {
      if (Date.now() > deadline) {
        warnings.push("5-minute run timeout reached — remaining docs skipped.");
        break;
      }

      // Find code changes for this mapping's linked code files
      const relevantChanges = mapping.codeFiles
        .map((f) => changesByFile.get(f))
        .filter((c): c is NonNullable<typeof c> => c !== undefined);

      if (relevantChanges.length === 0) continue;

      // Was the doc itself updated in this range?
      let docUpdatedInRange = false;
      try {
        const docLog = await getChangedFiles(cwd, sinceCommit, []);
        docUpdatedInRange = docLog.some((c) => c.file === mapping.docFile);
      } catch { /* treat as not updated */ }

      if (docUpdatedInRange) continue; // doc kept up to date — no drift

      // Days since last doc update (ever)
      const lastDocDate = await getFileLastModified(cwd, mapping.docFile);
      const daysSinceDocUpdate = lastDocDate
        ? Math.floor((Date.now() - new Date(lastDocDate).getTime()) / 86400000)
        : 999;

      // Days since most recent code change
      const allDates = relevantChanges
        .flatMap((c) => c.commits.map((cm) => new Date(cm.date).getTime()))
        .filter((d) => !isNaN(d));
      const daysSinceCodeChange =
        allDates.length > 0
          ? Math.floor((Date.now() - Math.max(...allDates)) / 86400000)
          : 0;

      const uniqueCommits = new Set(
        relevantChanges.flatMap((c) => c.commits.map((cm) => cm.hash))
      );

      const { riskLevel, reasons } = scoreRisk(relevantChanges, daysSinceDocUpdate, config);

      results.push({
        docFile: mapping.docFile,
        riskLevel,
        codeChanges: relevantChanges,
        daysSinceDocUpdate,
        daysSinceCodeChange,
        commitCount: uniqueCommits.size,
        reasons
      });
    }
  }

  // Sort by severity
  results.sort((a, b) => RISK_ORDER[a.riskLevel]! - RISK_ORDER[b.riskLevel]!);

  const summary = {
    high: results.filter((r) => r.riskLevel === "HIGH").length,
    medium: results.filter((r) => r.riskLevel === "MEDIUM").length,
    low: results.filter((r) => r.riskLevel === "LOW").length,
    total: results.length
  };

  // Persist last-checked timestamp + append to trend history
  writeMappingFile(cwd, config.mapping_file, { ...mappingData, lastChecked: checkedAt });
  appendDriftHistory(cwd, summary);
  const history = readDriftHistory(cwd);

  return {
    since: rawSince,
    checkedAt,
    results,
    summary,
    history,
    warnings
  };
}
