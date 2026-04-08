import type { DriftConfig, DriftReport, OutputFormat } from "../types.js";
import { runDriftCheck } from "../drift/runner.js";
import { sendSlackNotification } from "../drift/notifier.js";
import { renderDriftPretty, renderDriftJson, renderDriftGitHub } from "../reporter/drift.js";
import { renderDriftHtml } from "../reporter/drift-html.js";

export interface DriftCheckOptions {
  since?: string;
  format?: OutputFormat;
}

export async function runDriftCheckCommand(
  cwd: string,
  config: DriftConfig,
  options: DriftCheckOptions = {}
): Promise<{ report: DriftReport; output: string }> {
  const report = await runDriftCheck(cwd, config, options.since);

  const format = options.format ?? "pretty";
  let output: string;

  switch (format) {
    case "json":
      output = renderDriftJson(report);
      break;
    case "github":
      output = renderDriftGitHub(report);
      break;
    case "html":
      output = renderDriftHtml(report);
      break;
    default:
      output = renderDriftPretty(report);
  }

  // Send Slack notification if configured
  if (config.notifications.slack_webhook && report.summary.total > 0) {
    try {
      await sendSlackNotification(config.notifications.slack_webhook, report);
    } catch (err) {
      process.stderr.write(`warning: Slack notification failed: ${(err as Error).message}\n`);
    }
  }

  return { report, output };
}
