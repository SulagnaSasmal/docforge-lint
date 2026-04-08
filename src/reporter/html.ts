import type { FileLintResult, Finding, LintSummary, ScoreHistoryEntry } from "../types.js";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function scoreColor(score: number): string {
  if (score >= 90) return "#16a34a";
  if (score >= 80) return "#ca8a04";
  return "#dc2626";
}

function severityBadge(severity: string): string {
  const colors: Record<string, string> = {
    error: "#dc2626",
    warning: "#ca8a04",
    suggestion: "#2563eb"
  };
  const color = colors[severity] ?? "#6b7280";
  return `<span style="background:${color};color:#fff;padding:2px 7px;border-radius:4px;font-size:11px;font-weight:600">${escapeHtml(severity)}</span>`;
}

function renderFindingsRows(findings: Finding[]): string {
  if (findings.length === 0) return "";
  return findings
    .map(
      (f) => `
        <tr>
          <td style="padding:4px 8px">${severityBadge(f.severity)}</td>
          <td style="padding:4px 8px;color:#374151;font-size:12px">${escapeHtml(f.ruleId)}</td>
          <td style="padding:4px 8px">${f.line}:${f.column}</td>
          <td style="padding:4px 8px">${escapeHtml(f.message)}</td>
        </tr>`
    )
    .join("\n");
}

function renderFileSection(file: FileLintResult): string {
  const color = scoreColor(file.score);
  const findingRows = renderFindingsRows(file.findings);
  const aiTag =
    typeof file.aiReadinessScore === "number"
      ? ` &nbsp; <span style="font-size:11px;color:#6b7280">AI: ${file.aiReadinessScore}</span>`
      : "";
  return `
  <details style="margin-bottom:8px">
    <summary style="cursor:pointer;padding:8px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;display:flex;justify-content:space-between;align-items:center">
      <span style="font-family:monospace;font-size:13px">${escapeHtml(file.relativePath)}</span>
      <span>
        <span style="color:#6b7280;font-size:12px">${file.topicType ?? ""} &nbsp; ${file.wordCount}w &nbsp;</span>
        <strong style="color:${color}">${file.score.toFixed(1)}</strong>${aiTag}
      </span>
    </summary>
    ${
      file.findings.length > 0
        ? `<table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:4px">
        <thead>
          <tr style="background:#f3f4f6">
            <th style="padding:4px 8px;text-align:left">Severity</th>
            <th style="padding:4px 8px;text-align:left">Rule</th>
            <th style="padding:4px 8px;text-align:left">Line</th>
            <th style="padding:4px 8px;text-align:left">Message</th>
          </tr>
        </thead>
        <tbody>${findingRows}</tbody>
      </table>`
        : `<p style="padding:8px 12px;color:#16a34a;font-size:13px">&#10003; No findings</p>`
    }
  </details>`;
}

function renderTrendChart(history: ScoreHistoryEntry[]): string {
  if (history.length < 2) return "";

  const W = 600;
  const H = 120;
  const PAD = 24;
  const innerW = W - PAD * 2;
  const innerH = H - PAD * 2;

  const scores = history.map((h) => h.aggregateScore);
  const minScore = Math.max(0, Math.min(...scores) - 5);
  const maxScore = Math.min(100, Math.max(...scores) + 5);
  const range = maxScore - minScore || 1;

  const points = history.map((h, i) => {
    const x = PAD + (i / (history.length - 1)) * innerW;
    const y = PAD + innerH - ((h.aggregateScore - minScore) / range) * innerH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const polyline = points.join(" ");

  // Area fill path
  const firstX = PAD;
  const lastX = PAD + innerW;
  const baseY = PAD + innerH;
  const areaPath = `M${firstX},${baseY} L${points.join(" L")} L${lastX},${baseY} Z`;

  const lastScore = scores[scores.length - 1]!;
  const lastColor = scoreColor(lastScore);
  const lastX2 = PAD + innerW;
  const lastY = PAD + innerH - ((lastScore - minScore) / range) * innerH;

  const labels = history.length <= 10
    ? history.map((h, i) => {
        const x = PAD + (i / (history.length - 1)) * innerW;
        const date = h.timestamp.slice(0, 10);
        return `<text x="${x.toFixed(1)}" y="${H - 4}" font-size="8" text-anchor="middle" fill="#9ca3af">${date}</text>`;
      }).join("")
    : "";

  return `
  <div style="margin-bottom:20px">
    <h2 style="font-size:16px;margin:16px 0 8px;color:#374151">Score trend</h2>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;border:1px solid #e5e7eb;border-radius:6px;background:#fafafa">
      <path d="${areaPath}" fill="${lastColor}" fill-opacity="0.08"/>
      <polyline points="${polyline}" fill="none" stroke="${lastColor}" stroke-width="2"/>
      <circle cx="${lastX2.toFixed(1)}" cy="${lastY.toFixed(1)}" r="4" fill="${lastColor}"/>
      <text x="${(lastX2 - 4).toFixed(1)}" y="${(lastY - 7).toFixed(1)}" font-size="10" text-anchor="end" fill="${lastColor}" font-weight="bold">${lastScore.toFixed(1)}</text>
      ${labels}
    </svg>
  </div>`;
}

function renderAiReadinessDistribution(files: FileLintResult[]): string {
  const withScores = files.filter((f) => typeof f.aiReadinessScore === "number");
  if (withScores.length === 0) return "";

  // Bucket into 0-49, 50-69, 70-84, 85-100
  const buckets: Record<string, number> = { "0–49": 0, "50–69": 0, "70–84": 0, "85–100": 0 };
  for (const f of withScores) {
    const s = f.aiReadinessScore!;
    if (s < 50) buckets["0–49"]!++;
    else if (s < 70) buckets["50–69"]!++;
    else if (s < 85) buckets["70–84"]!++;
    else buckets["85–100"]!++;
  }

  const rows = Object.entries(buckets)
    .map(
      ([range, count]) =>
        `<tr><td style="padding:4px 8px">${range}</td><td style="padding:4px 8px">${count}</td></tr>`
    )
    .join("");

  return `
  <div>
    <h2 style="font-size:16px;margin:16px 0 8px;color:#374151">AI readiness distribution</h2>
    <table style="border-collapse:collapse;width:100%">
      <thead><tr style="background:#f3f4f6"><th style="padding:4px 8px;text-align:left;font-size:12px;color:#6b7280">Score range</th><th style="padding:4px 8px;text-align:left;font-size:12px;color:#6b7280">Files</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

export function renderHtml(summary: LintSummary): string {
  const scoreVal = summary.aggregateScore.toFixed(1);
  const scoreCol = scoreColor(summary.aggregateScore);
  const statusLabel = summary.passed ? "PASS" : "FAIL";
  const statusColor = summary.passed ? "#16a34a" : "#dc2626";

  const fileSections = summary.files.map(renderFileSection).join("\n");

  const topRules = summary.stats.topViolatedRules
    .map(
      (r) =>
        `<tr><td style="padding:4px 8px;font-family:monospace;font-size:12px">${escapeHtml(r.ruleId)}</td><td style="padding:4px 8px">${r.count}</td></tr>`
    )
    .join("");

  const topicRows = Object.entries(summary.stats.filesByTopicType)
    .map(
      ([t, c]) =>
        `<tr><td style="padding:4px 8px">${escapeHtml(t)}</td><td style="padding:4px 8px">${c}</td></tr>`
    )
    .join("");

  const trendChart = summary.scoreHistory ? renderTrendChart(summary.scoreHistory) : "";
  const aiDist = renderAiReadinessDistribution(summary.files);

  const semanticSection = summary.semanticUsage
    ? `<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:10px 14px;margin-bottom:16px;font-size:13px">
      <strong>Semantic analysis</strong>: ~$${summary.semanticUsage.estimatedCostUsd.toFixed(4)} &nbsp;
      ${summary.semanticUsage.inputTokens.toLocaleString()} input / ${summary.semanticUsage.outputTokens.toLocaleString()} output tokens
      ${summary.semanticUsage.runsFromCache > 0 ? `&nbsp; (${summary.semanticUsage.runsFromCache} from cache)` : ""}
    </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>dochealth report</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    *{box-sizing:border-box}
    body{font-family:'Inter',system-ui,sans-serif;margin:0;padding:24px;background:#fff;color:#111;max-width:1100px;margin:0 auto;padding:24px}
    h1{font-size:22px;margin:0 0 4px}
    h2{font-size:16px;margin:16px 0 8px;color:#374151}
    .meta{font-size:13px;color:#6b7280;margin-bottom:16px}
    .score{font-size:48px;font-weight:700;color:${scoreCol};font-family:'JetBrains Mono',monospace}
    .badge{display:inline-block;padding:4px 14px;border-radius:6px;font-weight:700;font-size:14px;background:${statusColor};color:#fff}
    table{border-collapse:collapse;width:100%}
    th{text-align:left;font-size:12px;color:#6b7280;border-bottom:1px solid #e5e7eb}
    .card{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px}
    @media print{.no-print{display:none}}
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
    <h1>dochealth lint report</h1>
    <button class="no-print" onclick="window.print()" style="padding:6px 14px;border:1px solid #d1d5db;border-radius:6px;background:#fff;cursor:pointer;font-size:13px">Export PDF</button>
  </div>
  <div class="meta">Generated ${new Date().toISOString()}</div>

  <div style="display:flex;align-items:center;gap:24px;margin-bottom:20px;flex-wrap:wrap">
    <div class="card" style="min-width:160px">
      <div style="font-size:12px;color:#6b7280;margin-bottom:4px">Project score</div>
      <div class="score">${escapeHtml(scoreVal)}</div>
      <div style="font-size:12px;color:#6b7280">/ 100 &nbsp;&bull;&nbsp; threshold ${summary.threshold}</div>
      <div style="margin-top:8px"><span class="badge">${statusLabel}</span></div>
    </div>
    <div class="card" style="flex:1;min-width:200px">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <div><div style="font-size:11px;color:#6b7280">Files</div><div style="font-size:20px;font-weight:600">${summary.stats.totalFiles}</div></div>
        <div><div style="font-size:11px;color:#6b7280">Words</div><div style="font-size:20px;font-weight:600">${summary.stats.totalWords.toLocaleString()}</div></div>
        <div><div style="font-size:11px;color:#dc2626">Errors</div><div style="font-size:20px;font-weight:600;color:#dc2626">${summary.stats.findingsBySeverity.error}</div></div>
        <div><div style="font-size:11px;color:#ca8a04">Warnings</div><div style="font-size:20px;font-weight:600;color:#ca8a04">${summary.stats.findingsBySeverity.warning}</div></div>
        <div><div style="font-size:11px;color:#2563eb">Suggestions</div><div style="font-size:20px;font-weight:600;color:#2563eb">${summary.stats.findingsBySeverity.suggestion}</div></div>
      </div>
    </div>
  </div>

  ${semanticSection}

  ${
    summary.warnings.length > 0
      ? `<div style="background:#fef9c3;border:1px solid #fde047;border-radius:6px;padding:10px 14px;margin-bottom:16px;font-size:13px">
      ${summary.warnings.map((w) => `<div>&#9888;  ${escapeHtml(w)}</div>`).join("")}
    </div>`
      : ""
  }

  ${trendChart}

  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:20px">
    ${
      topRules
        ? `<div>
      <h2>Top violated rules</h2>
      <table>
        <thead><tr><th style="padding:4px 8px">Rule</th><th style="padding:4px 8px">Count</th></tr></thead>
        <tbody>${topRules}</tbody>
      </table>
    </div>`
        : ""
    }
    ${
      topicRows
        ? `<div>
      <h2>Files by topic type</h2>
      <table>
        <thead><tr><th style="padding:4px 8px">Type</th><th style="padding:4px 8px">Files</th></tr></thead>
        <tbody>${topicRows}</tbody>
      </table>
    </div>`
        : ""
    }
    ${aiDist}
  </div>

  <h2>File results</h2>
  <div style="margin-bottom:8px">
    <label style="font-size:13px;color:#6b7280">
      Sort by:
      <select id="sortSel" style="margin-left:6px;padding:2px 6px;font-size:13px;border:1px solid #d1d5db;border-radius:4px">
        <option value="path">Path (A–Z)</option>
        <option value="score-asc">Score (low first)</option>
        <option value="score-desc">Score (high first)</option>
        <option value="issues">Most issues</option>
      </select>
    </label>
  </div>
  <div id="fileList">
  ${fileSections}
  </div>

  <script>
  (function(){
    const data = ${JSON.stringify(
      summary.files.map((f) => ({
        path: f.relativePath,
        score: f.score,
        issues: f.findings.length,
        id: f.relativePath.replace(/[^a-z0-9]/gi, "-")
      }))
    )};

    const container = document.getElementById("fileList");
    const details = container ? Array.from(container.querySelectorAll("details")) : [];

    document.getElementById("sortSel")?.addEventListener("change", function(){
      const sorted = [...data];
      if(this.value==="score-asc") sorted.sort((a,b)=>a.score-b.score);
      else if(this.value==="score-desc") sorted.sort((a,b)=>b.score-a.score);
      else if(this.value==="issues") sorted.sort((a,b)=>b.issues-a.issues);
      else sorted.sort((a,b)=>a.path.localeCompare(b.path));

      const map = new Map(details.map(d=>{
        const key = d.querySelector("summary span")?.textContent?.trim() ?? "";
        return [key, d];
      }));
      sorted.forEach(item=>{
        const el = map.get(item.path);
        if(el && container) container.appendChild(el);
      });
    });
  })();
  </script>
</body>
</html>`;
}
