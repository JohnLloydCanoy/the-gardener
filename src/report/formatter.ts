import type { DiffSkipReason, Finding, ScanReport, Severity } from "../types.js";

const MAX_STOP_BLOCKING_ITEMS = 20;
const MAX_STOP_WARNING_ITEMS = 10;

const SKIP_REASON_LABELS: Readonly<Record<DiffSkipReason, string>> = {
  "not-a-git-repo": "not a git repository",
  "git-unavailable": "git binary not found on PATH",
  "max-changed-files-exceeded": "changed files exceeded limit",
  "deadline-exceeded": "scan deadline exceeded",
};

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function formatCheckReportText(report: ScanReport): string {
  if (report.skipReason !== undefined) {
    return `The Gardener — Check Skipped (${SKIP_REASON_LABELS[report.skipReason]})\n`;
  }

  const header = `The Gardener Check (${plural(report.changedFiles, "changed file")}, ${plural(report.addedLines, "added line")} — ${report.durationMs}ms)`;

  if (report.findings.length === 0) {
    return `${header}\n\nNo issues found.\n`;
  }

  const byFile = new Map<string, Finding[]>();
  for (const finding of report.findings) {
    const list = byFile.get(finding.filePath);
    if (list) {
      list.push(finding);
    } else {
      byFile.set(finding.filePath, [finding]);
    }
  }

  const lines: string[] = [header, ""];
  for (const [filePath, fileFindings] of byFile) {
    lines.push(`  ${filePath}`);
    for (const f of fileFindings) {
      const loc = `${f.line}:${f.col}`.padStart(6);
      const tag = f.severity === "error" ? "[ERROR]" : "[WARN] ";
      const rule = f.ruleId.padEnd(34);
      lines.push(`  ${loc}   ${tag} ${rule} ${f.message}`);
    }
    lines.push("");
  }

  lines.push(`Summary: ${plural(report.errorCount, "error")}, ${plural(report.warnCount, "warning")}`);
  return `${lines.join("\n")}\n`;
}

export function formatCheckReportJson(report: ScanReport): string {
  const payload = {
    findings: report.findings,
    summary: {
      errors: report.errorCount,
      warnings: report.warnCount,
      changedFiles: report.changedFiles,
      addedLines: report.addedLines,
      durationMs: report.durationMs,
      diffHash: report.diffHash,
      skippedFiles: report.skippedFiles,
      truncatedByDeadline: report.truncatedByDeadline,
      ...(report.skipReason !== undefined ? { skipReason: report.skipReason } : {}),
    },
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function formatCompactFinding(f: Finding): string {
  const tag = f.severity === "error" ? "[ERROR]" : "[WARN] ";
  return `  ${tag} ${f.filePath}:${f.line}  ${f.ruleId} — ${f.message}`;
}

export function formatStopHookReason(report: ScanReport, blockOn: Severity): string {
  const blocking =
    blockOn === "warn" ? report.findings : report.findings.filter((f) => f.severity === "error");
  const informational =
    blockOn === "warn" ? [] : report.findings.filter((f) => f.severity === "warn");

  const lines: string[] = [
    `The Gardener detected ${plural(blocking.length, "blocking issue")} in your current git diff:`,
    "",
  ];

  for (const f of blocking.slice(0, MAX_STOP_BLOCKING_ITEMS)) {
    lines.push(formatCompactFinding(f));
  }
  if (blocking.length > MAX_STOP_BLOCKING_ITEMS) {
    lines.push(`  ...and ${blocking.length - MAX_STOP_BLOCKING_ITEMS} more blocking issues`);
  }

  if (informational.length > 0) {
    lines.push("", "Warnings (informational):");
    for (const f of informational.slice(0, MAX_STOP_WARNING_ITEMS)) {
      lines.push(formatCompactFinding(f));
    }
    if (informational.length > MAX_STOP_WARNING_ITEMS) {
      lines.push(`  ...and ${informational.length - MAX_STOP_WARNING_ITEMS} more warnings`);
    }
  }

  lines.push(
    "",
    `Please fix the blocking ${blockOn === "warn" ? "items" : "[ERROR] items"} directly (or add \`// gardener-ignore-next-line <rule-id>\` / \`# gardener-ignore-next-line <rule-id>\` with a brief justification if strictly intentional), then finish your response.`,
  );

  return lines.join("\n");
}
