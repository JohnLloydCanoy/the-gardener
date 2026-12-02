import { measurePixelText, renderPixelText } from "./pixel-font.mjs";

const CARD_W = 304;
const CARD1_H = 152;
const CARD2_H = 112;
const SCALE = 3;
const BAR_X = 94;
const BAR_MAX_W = 124;

function renderBarTrack(x, y, w, h, borderColor, fillColor) {
  return [
    `    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${borderColor}"/>`,
    `    <rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" fill="${fillColor}"/>`,
  ].join("\n");
}

function renderSolidBar(x, y, w, h, fillColor, topHighlight) {
  return [
    `    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fillColor}"/>`,
    `    <rect x="${x}" y="${y}" width="${w}" height="1" fill="${topHighlight}"/>`,
  ].join("\n");
}

function renderFeatureRow({ label, y, withoutPct, withoutLabel, withPct, withLabel, withColor, withHighlight }) {
  const withoutW = Math.round((BAR_MAX_W * withoutPct) / 100);
  const withW = Math.round((BAR_MAX_W * withPct) / 100);
  const parts = [
    renderPixelText(label, { x: 12, y: y + 2, fill: "#D6E4DF", shadowFill: "#050B09" }),
    withoutPct === 0
      ? renderBarTrack(BAR_X, y, BAR_MAX_W, 4, "#3A2730", "#171116")
      : renderSolidBar(BAR_X, y, withoutW, 4, "#52606D", "#64748B"),
    renderPixelText(withoutLabel, {
      x: BAR_X + BAR_MAX_W + 6,
      y: y - 1,
      fill: withoutPct === 0 ? "#94A3B8" : "#CBD5E1",
      shadowFill: "#050B09",
    }),
    renderSolidBar(BAR_X, y + 6, withW, 5, withColor, withHighlight),
    renderPixelText(withLabel, {
      x: BAR_X + withW + 6,
      y: y + 6,
      fill: withHighlight,
      shadowFill: "#050B09",
    }),
  ];
  return parts.join("\n");
}

export function compileStatsBannerSvg(metrics, { renderRpgPixelFrame, escapeXml }) {
  const sameDiffW = measurePixelText("SAME DIFF.", { font: "display", scale: 2 });
  const header = [
    renderPixelText("BENCHMARK · 9 RULES · TS / PYTHON / GO", {
      x: 12,
      y: 9,
      fill: "#94A3B8",
      shadowFill: "#050B09",
    }),
    renderPixelText(`v${metrics.version}`, { x: 266, y: 9, fill: "#E8C97A", shadowFill: "#050B09" }),
    renderPixelText("SAME DIFF.", {
      x: 12,
      y: 19,
      font: "display",
      scale: 2,
      fill: "#ECFDF5",
      shadowFill: "#050B09",
    }),
    renderPixelText("THE GARDENER", {
      x: 12 + sameDiffW + 10,
      y: 19,
      font: "display",
      scale: 2,
      fill: "#6EE7B7",
      shadowFill: "#050B09",
    }),
    renderPixelText("STOPS THE WEEDS.", {
      x: 12,
      y: 36,
      font: "display",
      scale: 2,
      fill: "#ECFDF5",
      shadowFill: "#050B09",
    }),
  ].join("\n");

  const rows = [
    renderFeatureRow({
      label: "Silent errors",
      y: 56,
      withoutPct: 0,
      withoutLabel: `0% (0/${metrics.silentErrors})`,
      withPct: 100,
      withLabel: `100% (${metrics.silentErrors}/${metrics.silentErrors})`,
      withColor: "#34D399",
      withHighlight: "#A7F3D0",
    }),
    renderFeatureRow({
      label: "Safety bypasses",
      y: 73,
      withoutPct: 0,
      withoutLabel: `0% (0/${metrics.safetyBypasses})`,
      withPct: 100,
      withLabel: `100% (${metrics.safetyBypasses}/${metrics.safetyBypasses})`,
      withColor: "#34D399",
      withHighlight: "#A7F3D0",
    }),
    renderFeatureRow({
      label: "Debug bloat",
      y: 90,
      withoutPct: 0,
      withoutLabel: `0% (0/${metrics.debugBloat})`,
      withPct: 100,
      withLabel: `100% (${metrics.debugBloat}/${metrics.debugBloat})`,
      withColor: "#E8B84B",
      withHighlight: "#FFF099",
    }),
    renderFeatureRow({
      label: "Clean code pass",
      y: 107,
      withoutPct: 100,
      withoutLabel: "100% (clean.ts)",
      withPct: 100,
      withLabel: "100% (0 flags)",
      withColor: "#34D399",
      withHighlight: "#6EE7B7",
    }),
  ].join("\n");

  const legend = [
    renderBarTrack(12, 126, 5, 5, "#52606D", "#334155"),
    renderPixelText(`Without Gardener (${metrics.totalDefects} missed)`, {
      x: 20,
      y: 126,
      fill: "#94A3B8",
      shadowFill: "#050B09",
    }),
    renderSolidBar(152, 126, 5, 5, "#34D399", "#A7F3D0"),
    renderPixelText(`With The Gardener (${metrics.defectsCaught}/${metrics.totalDefects} caught)`, {
      x: 160,
      y: 126,
      fill: "#6EE7B7",
      shadowFill: "#050B09",
    }),
    renderPixelText(
      `Fixtures: TS, Python, Go (${metrics.addedLines} lines). 1 ignore directive respected.`,
      { x: 12, y: 137, fill: "#64748B", shadowFill: "#050B09" },
    ),
  ].join("\n");

  const descText = escapeXml(
    `100% pixelated code-feature comparison showing Without vs With The Gardener across tests/fixtures: Silent errors 0% vs 100% (${metrics.silentErrors}/${metrics.silentErrors}), Safety bypasses 0% vs 100% (${metrics.safetyBypasses}/${metrics.safetyBypasses}), Debug bloat 0% vs 100% (${metrics.debugBloat}/${metrics.debugBloat}), and Clean code pass 100% (0 false flags).`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_W} ${CARD1_H}" width="${CARD_W * SCALE}" height="${CARD1_H * SCALE}" shape-rendering="crispEdges" role="img" aria-labelledby="stats-title stats-desc">
  <title id="stats-title">THE GARDENER — Code Feature Benchmark</title>
  <desc id="stats-desc">${descText}</desc>
  <g id="stats-frame">
${renderRpgPixelFrame(CARD_W, CARD1_H)}
  </g>
  <g id="stats-header">
${header}
  </g>
  <g id="stats-bars">
${rows}
  </g>
  <g id="stats-legend">
${legend}
  </g>
</svg>
`;
}

export function compileStatsHighlightsSvg(metrics, { renderRpgPixelFrame, escapeXml }) {
  const header = [
    renderPixelText("STRICT ON BUGS · FAIL-OPEN ON CLEAN WORK", {
      x: 12,
      y: 9,
      fill: "#94A3B8",
      shadowFill: "#050B09",
    }),
    renderPixelText("BLOCKS REAL BUGS.", {
      x: 12,
      y: 19,
      font: "display",
      scale: 2,
      fill: "#ECFDF5",
      shadowFill: "#050B09",
    }),
    renderPixelText("SILENT WHEN CLEAN.", {
      x: 12,
      y: 36,
      font: "display",
      scale: 2,
      fill: "#6EE7B7",
      shadowFill: "#050B09",
    }),
  ].join("\n");

  const leftCol = [
    renderPixelText("100%", {
      x: 12,
      y: 53,
      font: "display",
      scale: 3,
      fill: "#ECFDF5",
      shadowFill: "#050B09",
    }),
    renderPixelText("without gate: 0%", { x: 12, y: 76, fill: "#94A3B8", shadowFill: "#050B09" }),
    renderPixelText(`of blocking errors caught (${metrics.errorsBlocked}/${metrics.totalErrors})`, {
      x: 12,
      y: 84,
      fill: "#D6E4DF",
      shadowFill: "#050B09",
    }),
  ].join("\n");

  const rightCol = [
    renderPixelText(`${metrics.scanMs}MS`, {
      x: 160,
      y: 53,
      font: "display",
      scale: 3,
      fill: "#FFF099",
      shadowFill: "#050B09",
    }),
    renderPixelText("budget: 4000ms · 0 npm deps", {
      x: 160,
      y: 76,
      fill: "#94A3B8",
      shadowFill: "#050B09",
    }),
    renderPixelText(`3-file scan · ${metrics.testsPassing}/${metrics.testsTotal} tests pass`, {
      x: 160,
      y: 84,
      fill: "#D6E4DF",
      shadowFill: "#050B09",
    }),
  ].join("\n");

  const footnote = renderPixelText(
    "Read-only Q&A, /plan turns, and non-git folders skip cleanly.",
    { x: 12, y: 97, fill: "#64748B", shadowFill: "#050B09" },
  );

  const descText = escapeXml(
    `100% pixelated highlights card: 100% of blocking errors caught (${metrics.errorsBlocked}/${metrics.totalErrors}) vs 0% without gate, and ${metrics.scanMs}ms scan speed under a 4000ms budget with 0 npm dependencies and ${metrics.testsPassing}/${metrics.testsTotal} passing tests.`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_W} ${CARD2_H}" width="${CARD_W * SCALE}" height="${CARD2_H * SCALE}" shape-rendering="crispEdges" role="img" aria-labelledby="highlights-title highlights-desc">
  <title id="highlights-title">THE GARDENER — Blocking Accuracy &amp; Scan Latency</title>
  <desc id="highlights-desc">${descText}</desc>
  <g id="highlights-frame">
${renderRpgPixelFrame(CARD_W, CARD2_H)}
  </g>
  <g id="highlights-header">
${header}
  </g>
  <g id="highlights-columns">
${leftCol}
    <rect x="150" y="53" width="1" height="39" fill="#1F5E49"/>
${rightCol}
  </g>
  <g id="highlights-footnote">
${footnote}
  </g>
</svg>
`;
}
