import type { DriftHistoryEntry, DriftReport, DriftResult } from "../types.js";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function riskBadge(level: string): string {
  const colors: Record<string, string> = {
    HIGH: "#dc2626",
    MEDIUM: "#ca8a04",
    LOW: "#2563eb"
  };
  const c = colors[level] ?? "#6b7280";
  return `<span style="background:${c};color:#fff;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700">${escapeHtml(level)}</span>`;
}

// ── Staleness heatmap (91-day calendar) ───────────────────────────────────────

function renderHeatmap(results: DriftResult[]): string {
  const CELL = 11;
  const GAP = 2;
  const STRIDE = CELL + GAP;
  const WEEKS = 13;
  const DAYS = 7;
  const LABEL_LEFT = 22;
  const LABEL_TOP = 18;
  const W = LABEL_LEFT + WEEKS * STRIDE;
  const H = LABEL_TOP + DAYS * STRIDE + 4;

  // For each day 0..90 (0=today), collect max risk
  const dayRisk = new Map<number, string>();
  for (const r of results) {
    const d = r.daysSinceDocUpdate;
    if (d >= 0 && d <= 90) {
      const current = dayRisk.get(d);
      const order: Record<string, number> = { HIGH: 2, MEDIUM: 1, LOW: 0 };
      if (!current || (order[r.riskLevel] ?? 0) > (order[current] ?? 0)) {
        dayRisk.set(d, r.riskLevel);
      }
    }
  }

  const riskToColor: Record<string, string> = {
    HIGH: "#dc2626",
    MEDIUM: "#f97316",
    LOW: "#86efac"
  };

  const cells: string[] = [];
  const today = new Date();
  const dayOfWeek = today.getDay(); // 0=Sun

  // Generate 91 cells, newest on the right
  const totalCells = WEEKS * DAYS;
  for (let i = 0; i < totalCells; i++) {
    // i=0 is the oldest cell (top-left)
    const daysAgo = totalCells - 1 - i;
    const week = Math.floor(i / DAYS);
    const day = i % DAYS;
    const x = LABEL_LEFT + week * STRIDE;
    const y = LABEL_TOP + day * STRIDE;

    const color = daysAgo <= 90
      ? (riskToColor[dayRisk.get(daysAgo) ?? ""] ?? "#ebedf0")
      : "#f3f4f6";

    // Tooltip: date
    const d = new Date(today.getTime() - daysAgo * 86400000);
    const label = d.toISOString().slice(0, 10);
    const riskLabel = dayRisk.has(daysAgo) ? ` (${dayRisk.get(daysAgo)} risk)` : "";

    cells.push(
      `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${color}">` +
        `<title>${label}${riskLabel}</title></rect>`
    );
  }

  // Day-of-week labels (Mon, Wed, Fri)
  const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const shownDays = [1, 3, 5];
  const dayLabelSvg = shownDays
    .map(
      (d) =>
        `<text x="${LABEL_LEFT - 2}" y="${LABEL_TOP + d * STRIDE + CELL - 1}" ` +
        `font-size="8" text-anchor="end" fill="#9ca3af">${dayLabels[d]}</text>`
    )
    .join("");

  // Month labels at top
  const monthLabels: string[] = [];
  let lastMonth = -1;
  for (let week = 0; week < WEEKS; week++) {
    const daysAgo = totalCells - 1 - week * DAYS;
    const d = new Date(today.getTime() - daysAgo * 86400000);
    if (d.getMonth() !== lastMonth) {
      lastMonth = d.getMonth();
      const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      monthLabels.push(
        `<text x="${LABEL_LEFT + week * STRIDE}" y="12" font-size="9" fill="#6b7280">${months[d.getMonth()]}</text>`
      );
    }
  }

  return `
  <div style="margin-bottom:20px">
    <h2 style="font-size:16px;margin:16px 0 8px;color:#374151">Staleness heatmap (last 91 days)</h2>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="max-width:${W}px;font-family:sans-serif">
      ${monthLabels.join("")}
      ${dayLabelSvg}
      ${cells.join("")}
    </svg>
    <div style="display:flex;gap:8px;align-items:center;margin-top:4px;font-size:11px;color:#6b7280">
      Less
      <span style="display:inline-flex;gap:2px">
        <span style="width:10px;height:10px;background:#ebedf0;border-radius:2px;display:inline-block"></span>
        <span style="width:10px;height:10px;background:#86efac;border-radius:2px;display:inline-block"></span>
        <span style="width:10px;height:10px;background:#f97316;border-radius:2px;display:inline-block"></span>
        <span style="width:10px;height:10px;background:#dc2626;border-radius:2px;display:inline-block"></span>
      </span>
      More
    </div>
  </div>`;
}

// ── Trend chart ───────────────────────────────────────────────────────────────

function renderDriftTrend(history: DriftHistoryEntry[]): string {
  if (history.length < 2) return "";
  const W = 500;
  const H = 100;
  const PAD = 20;
  const innerW = W - PAD * 2;
  const innerH = H - PAD * 2;

  const totals = history.map((h) => h.total);
  const maxTotal = Math.max(...totals, 1);

  const makePoints = (values: number[]): string =>
    values
      .map((v, i) => {
        const x = PAD + (i / (values.length - 1)) * innerW;
        const y = PAD + innerH - (v / maxTotal) * innerH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const highPoints = makePoints(history.map((h) => h.high));
  const medPoints = makePoints(history.map((h) => h.medium));
  const lowPoints = makePoints(history.map((h) => h.low));

  const labels =
    history.length <= 10
      ? history
          .map((h, i) => {
            const x = PAD + (i / (history.length - 1)) * innerW;
            return `<text x="${x.toFixed(1)}" y="${H - 2}" font-size="8" text-anchor="middle" fill="#9ca3af">${h.timestamp.slice(0, 10)}</text>`;
          })
          .join("")
      : "";

  return `
  <div style="margin-bottom:20px">
    <h2 style="font-size:16px;margin:16px 0 8px;color:#374151">Drift trend</h2>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;border:1px solid #e5e7eb;border-radius:6px;background:#fafafa">
      <polyline points="${lowPoints}" fill="none" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="3,2" opacity="0.6"/>
      <polyline points="${medPoints}" fill="none" stroke="#ca8a04" stroke-width="1.5"/>
      <polyline points="${highPoints}" fill="none" stroke="#dc2626" stroke-width="2"/>
      ${labels}
    </svg>
    <div style="display:flex;gap:12px;margin-top:4px;font-size:11px;color:#6b7280">
      <span style="color:#dc2626">— HIGH</span>
      <span style="color:#ca8a04">— MEDIUM</span>
      <span style="color:#2563eb">- - LOW</span>
    </div>
  </div>`;
}

// ── Results table ─────────────────────────────────────────────────────────────

function renderDriftTable(results: DriftResult[]): string {
  if (results.length === 0) {
    return `<p style="color:#16a34a;padding:12px;background:#f0fdf4;border-radius:6px">&#10003; No drift detected — all docs are up to date.</p>`;
  }

  const rows = results
    .map((r) => {
      const daysDoc =
        r.daysSinceDocUpdate === 999 ? "unknown" : `${r.daysSinceDocUpdate}d`;
      const daysCode = `${r.daysSinceCodeChange}d`;
      const reasonHtml = r.reasons
        .slice(0, 3)
        .map((s) => `<li>${escapeHtml(s)}</li>`)
        .join("");
      return `
        <tr>
          <td style="padding:8px">${riskBadge(r.riskLevel)}</td>
          <td style="padding:8px;font-family:monospace;font-size:12px">${escapeHtml(r.docFile)}</td>
          <td style="padding:8px;font-size:12px;color:#6b7280">${daysDoc}</td>
          <td style="padding:8px;font-size:12px;color:#6b7280">${r.commitCount}</td>
          <td style="padding:8px;font-size:12px"><ul style="margin:0;padding-left:14px">${reasonHtml}</ul></td>
        </tr>`;
    })
    .join("\n");

  return `
  <table style="width:100%;border-collapse:collapse;font-size:13px" id="driftTable" data-results='${escapeHtml(JSON.stringify(results.map((r) => ({ file: r.docFile, risk: r.riskLevel, days: r.daysSinceDocUpdate }))))}'>
    <thead style="background:#f3f4f6">
      <tr>
        <th style="padding:8px;text-align:left;cursor:pointer" onclick="sortDrift('risk')">Risk ⇕</th>
        <th style="padding:8px;text-align:left;cursor:pointer" onclick="sortDrift('file')">Doc file ⇕</th>
        <th style="padding:8px;text-align:left;cursor:pointer" onclick="sortDrift('days')">Days stale ⇕</th>
        <th style="padding:8px;text-align:left">Commits</th>
        <th style="padding:8px;text-align:left">Reasons</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

// ── Summary stat cards ────────────────────────────────────────────────────────

function renderSummaryCards(report: DriftReport): string {
  const { high, medium, low } = report.summary;
  return `
  <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:20px">
    <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 20px;min-width:100px">
      <div style="font-size:11px;color:#dc2626;font-weight:600">HIGH</div>
      <div style="font-size:32px;font-weight:700;color:#dc2626">${high}</div>
    </div>
    <div style="background:#fefce8;border:1px solid #fde68a;border-radius:8px;padding:12px 20px;min-width:100px">
      <div style="font-size:11px;color:#ca8a04;font-weight:600">MEDIUM</div>
      <div style="font-size:32px;font-weight:700;color:#ca8a04">${medium}</div>
    </div>
    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 20px;min-width:100px">
      <div style="font-size:11px;color:#2563eb;font-weight:600">LOW</div>
      <div style="font-size:32px;font-weight:700;color:#2563eb">${low}</div>
    </div>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px 20px;min-width:100px">
      <div style="font-size:11px;color:#6b7280;font-weight:600">TOTAL</div>
      <div style="font-size:32px;font-weight:700;color:#374151">${report.summary.total}</div>
    </div>
  </div>`;
}

// ── Main export ───────────────────────────────────────────────────────────────

export function renderDriftHtml(report: DriftReport): string {
  const since = report.since.length > 10 ? report.since.slice(0, 10) : report.since;
  const heatmap = renderHeatmap(report.results);
  const trend = report.history && report.history.length >= 2
    ? renderDriftTrend(report.history)
    : "";
  const cards = renderSummaryCards(report);
  const table = renderDriftTable(report.results);

  const warningBanner =
    report.warnings.length > 0
      ? `<div style="background:#fef9c3;border:1px solid #fde047;border-radius:6px;padding:10px 14px;margin-bottom:16px;font-size:13px">
          ${report.warnings.map((w) => `<div>&#9888;  ${escapeHtml(w)}</div>`).join("")}
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>dochealth drift report</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    *{box-sizing:border-box}
    body{font-family:'Inter',system-ui,sans-serif;margin:0 auto;padding:24px;max-width:1100px;background:#fff;color:#111}
    h1{font-size:22px;margin:0 0 4px}
    h2{font-size:16px;margin:16px 0 8px;color:#374151}
    table tr:hover{background:#f9fafb}
    th{border-bottom:2px solid #e5e7eb}
    @media print{.no-print{display:none}}
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4px">
    <h1>dochealth drift report</h1>
    <button class="no-print" onclick="window.print()" style="padding:6px 14px;border:1px solid #d1d5db;border-radius:6px;background:#fff;cursor:pointer;font-size:13px">Export PDF</button>
  </div>
  <div style="font-size:13px;color:#6b7280;margin-bottom:16px">
    Since: <code>${escapeHtml(since)}</code> &nbsp;·&nbsp; Generated: ${new Date().toISOString()}
  </div>

  ${warningBanner}
  ${cards}
  ${heatmap}
  ${trend}

  <h2 style="margin-top:24px">Drifted docs</h2>
  <div style="margin-bottom:8px;font-size:13px;color:#6b7280">Sorted by risk level. Click column headers to resort.</div>
  ${table}

  <script>
  (function(){
    const RISK_ORDER = {HIGH:0,MEDIUM:1,LOW:2};
    let sortAsc = {};
    window.sortDrift = function(col) {
      const tbl = document.getElementById('driftTable');
      if (!tbl) return;
      const data = JSON.parse(tbl.dataset.results || '[]');
      const asc = sortAsc[col] = !sortAsc[col];
      data.sort((a,b) => {
        let va = a[col], vb = b[col];
        if (col === 'risk') { va = RISK_ORDER[va]??9; vb = RISK_ORDER[vb]??9; }
        return (va < vb ? -1 : va > vb ? 1 : 0) * (asc ? 1 : -1);
      });
      const rows = tbl.querySelectorAll('tbody tr');
      const sorted = data.map(d => Array.from(rows).find(r => r.querySelector('td:nth-child(2)')?.textContent?.trim() === d.file));
      const tbody = tbl.querySelector('tbody');
      if(tbody) sorted.forEach(r => r && tbody.appendChild(r));
    };
  })();
  </script>
</body>
</html>`;
}
