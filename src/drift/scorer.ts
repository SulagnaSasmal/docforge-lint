import type { CodeChange, DriftConfig, DriftRiskLevel } from "../types.js";

const RISK_ORDER: DriftRiskLevel[] = ["LOW", "MEDIUM", "HIGH"];

function escalate(current: DriftRiskLevel, target: DriftRiskLevel): DriftRiskLevel {
  return RISK_ORDER[
    Math.max(RISK_ORDER.indexOf(current), RISK_ORDER.indexOf(target))
  ] as DriftRiskLevel;
}

export interface ScoreResult {
  riskLevel: DriftRiskLevel;
  reasons: string[];
}

export function scoreRisk(
  codeChanges: CodeChange[],
  daysSinceDocUpdate: number,
  config: DriftConfig
): ScoreResult {
  const reasons: string[] = [];
  let level: DriftRiskLevel = "LOW";

  // ── Code-change signals ───────────────────────────────────────────────────

  // API signature change → immediate HIGH
  if (codeChanges.some((c) => c.signatureChanged)) {
    level = escalate(level, "HIGH");
    reasons.push("API signature changed");
  }

  // Removed exports → HIGH (breaking change)
  const removed = codeChanges.flatMap((c) => c.removedExports);
  if (removed.length > 0) {
    level = escalate(level, "HIGH");
    reasons.push(`Removed export${removed.length > 1 ? "s" : ""}: ${removed.slice(0, 3).join(", ")}${removed.length > 3 ? "…" : ""}`);
  }

  // api-change classification → HIGH
  if (codeChanges.some((c) => c.diffClassification === "api-change")) {
    level = escalate(level, "HIGH");
    if (!reasons.some((r) => r.includes("signature"))) {
      reasons.push("API-level changes detected in diff");
    }
  }

  // New exports → MEDIUM signal
  const added = codeChanges.flatMap((c) => c.newExports);
  if (added.length > 0) {
    level = escalate(level, "MEDIUM");
    reasons.push(`New export${added.length > 1 ? "s" : ""}: ${added.slice(0, 3).join(", ")}${added.length > 3 ? "…" : ""}`);
  }

  // Many commits without doc update → HIGH
  const uniqueCommits = new Set(codeChanges.flatMap((c) => c.commits.map((cm) => cm.hash))).size;
  if (uniqueCommits > 5) {
    level = escalate(level, "HIGH");
    reasons.push(`${uniqueCommits} commits without doc update`);
  }

  // Implementation changes → at least MEDIUM
  if (codeChanges.some((c) => c.diffClassification === "implementation")) {
    level = escalate(level, "MEDIUM");
    if (!reasons.some((r) => r.includes("implementation"))) {
      reasons.push("Implementation logic changed");
    }
  }

  // ── Staleness escalation ──────────────────────────────────────────────────

  if (daysSinceDocUpdate > config.risk_thresholds.high_days_stale) {
    const before = level;
    level = escalate(level, "HIGH");
    if (level !== before || level === "HIGH") {
      reasons.push(
        `Doc not updated in ${daysSinceDocUpdate} days (>${config.risk_thresholds.high_days_stale}d threshold)`
      );
    }
  } else if (
    daysSinceDocUpdate > config.risk_thresholds.medium_days_stale &&
    level === "LOW"
  ) {
    level = "MEDIUM";
    reasons.push(
      `Doc not updated in ${daysSinceDocUpdate} days (>${config.risk_thresholds.medium_days_stale}d threshold)`
    );
  }

  // ── Fallback reason ───────────────────────────────────────────────────────

  if (reasons.length === 0) {
    reasons.push("Code changed since last doc update");
  }

  return { riskLevel: level, reasons };
}
