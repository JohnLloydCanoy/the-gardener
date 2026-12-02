import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import bonsaiSprite from "../gardener/bonsai-sprite.mjs";
import gardenerSprite from "../gardener/gardener-sprite.mjs";

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";
const OUTLINES = new Set(["#2A1A2E", "#151424"]);
const SKIN_HEXES = new Set(["#FFCA9F", "#FFE7C8", "#FFFDF7", "#E69E73"]);
const ASCII_RAMP = ".:-=+*#%@";
const SWATCH_COLORS = [
  "#0F6E5C",
  "#18A88C",
  "#34D399",
  "#A7F3D0",
  "#E8B84B",
  "#FFF099",
  "#F59E6C",
  "#C94A5A",
];

function parseHex(hex) {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function liftDarkColor(hex) {
  const [r, g, b] = parseHex(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum >= 0.34) {
    return [r, g, b];
  }
  const boost = 0.34 - lum;
  return [
    Math.min(255, Math.round(r + (255 - r) * boost * 0.72)),
    Math.min(255, Math.round(g + (255 - g) * boost * 0.72)),
    Math.min(255, Math.round(b + (255 - b) * boost * 0.72)),
  ];
}

function ansiFg(hex) {
  const [r, g, b] = liftDarkColor(hex);
  return `\x1b[38;2;${r};${g};${b}m`;
}

function luminance(hex) {
  const [r, g, b] = parseHex(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function stampLayers(canvas, spec, ox, oy) {
  const visit = (layer) => {
    if (layer.fillOpacity !== undefined) {
      return;
    }
    if (layer.sprites) {
      for (const sprite of layer.sprites) {
        for (let dy = 0; dy < sprite.rows.length; dy++) {
          const row = sprite.rows[dy];
          for (let dx = 0; dx < row.length; dx++) {
            const ch = row[dx];
            if (ch === "." || ch === " ") {
              continue;
            }
            const x = ox + sprite.x + dx;
            const y = oy + sprite.y + dy;
            if (y >= 0 && y < canvas.length && x >= 0 && x < canvas[0].length) {
              canvas[y][x] = spec.palette[ch];
            }
          }
        }
      }
    }
    if (layer.children) {
      layer.children.forEach(visit);
    }
  };
  spec.layers.forEach(visit);
}

function buildCompositeScene() {
  const canvas = Array.from({ length: 66 }, () => Array(116).fill(null));
  // Bonsai first, then gardener so silver shears overlap the left foliage pad cleanly.
  stampLayers(canvas, bonsaiSprite, 49, 2);
  stampLayers(canvas, gardenerSprite, 0, 0);
  return canvas;
}

function sampleAsciiCell(canvas, x0, y0, stepX, stepY) {
  const counts = new Map();
  let fillCount = 0;
  let outlineCount = 0;
  let hasSkin = false;

  for (let dy = 0; dy < stepY; dy++) {
    const row = canvas[y0 + dy];
    if (!row) {
      continue;
    }
    for (let dx = 0; dx < stepX; dx++) {
      const hex = row[x0 + dx];
      if (!hex) {
        continue;
      }
      if (SKIN_HEXES.has(hex)) {
        hasSkin = true;
      }
      if (OUTLINES.has(hex)) {
        outlineCount += 1;
      } else {
        fillCount += 1;
        counts.set(hex, (counts.get(hex) ?? 0) + 1);
      }
    }
  }

  const total = fillCount + outlineCount;
  if (total === 0) {
    return { ch: " ", hex: null };
  }
  if (fillCount === 0) {
    // Keep thin outer silhouettes subtle on dark terminals without muddy blocks.
    return outlineCount >= 2 ? { ch: ".", hex: "#52606D" } : { ch: " ", hex: null };
  }

  let bestHex = "#34D399";
  let bestCount = -1;
  for (const [hex, count] of counts) {
    if (count > bestCount) {
      bestCount = count;
      bestHex = hex;
    }
  }

  // Highlight chibi eyes when dark pupils sit inside skin pixels.
  if (hasSkin && outlineCount >= 2 && bestCount <= outlineCount) {
    return { ch: "@", hex: "#E2E8F0" };
  }

  const density = Math.min(1, fillCount / (stepX * stepY));
  const lum = luminance(bestHex);
  const weight = Math.min(0.999, Math.max(0.08, lum * 0.65 + density * 0.35));
  const ch = ASCII_RAMP[Math.floor(weight * ASCII_RAMP.length)];
  return { ch, hex: bestHex };
}

function buildAsciiArtGrid() {
  const canvas = buildCompositeScene();
  const crop = { x0: 12, y0: 4, x1: 106, y1: 60 };
  const stepX = 2;
  const stepY = 4;
  const grid = [];

  for (let y = crop.y0; y < crop.y1; y += stepY) {
    const row = [];
    for (let x = crop.x0; x < crop.x1; x += stepX) {
      row.push(sampleAsciiCell(canvas, x, y, stepX, stepY));
    }
    grid.push(row);
  }
  return grid;
}

function formatArtRow(row, color) {
  if (!color) {
    return row.map((c) => c.ch).join("");
  }
  let out = "";
  let prevHex = null;
  for (const cell of row) {
    if (!cell.hex) {
      if (prevHex !== null) {
        out += RESET;
        prevHex = null;
      }
      out += cell.ch;
      continue;
    }
    if (cell.hex !== prevHex) {
      out += ansiFg(cell.hex);
      prevHex = cell.hex;
    }
    out += cell.ch;
  }
  return prevHex !== null ? `${out}${RESET}` : out;
}

function buildInfoLines(version, color) {
  const entries = [
    ["Version", version],
    ["Rules", "9 (7 error, 2 warn)"],
    ["Hook", "Stop (git diff gate)"],
    ["Latency", "<200ms (0 runtime deps)"],
    ["Runtime", "Node >=20 · Git >=2.20"],
    ["License", "MIT"],
    ["Repo", "JohnLloydCanoy/the-gardener"],
  ];

  const header = color
    ? `${BOLD}${ansiFg("#6EE7B7")}the-gardener${RESET}${ansiFg("#E8B84B")}@${BOLD}${ansiFg("#ECFDF5")}antigravity${RESET}`
    : "the-gardener@antigravity";
  const divider = color
    ? `${ansiFg("#2DB88A")}------------------------${RESET}`
    : "------------------------";
  const kvLines = entries.map(([key, val]) =>
    color
      ? `${BOLD}${ansiFg("#34D399")}${key}:${RESET} ${ansiFg("#E2E8F0")}${val}${RESET}`
      : `${key}: ${val}`,
  );
  const swatches = color
    ? SWATCH_COLORS.map((hex) => `${ansiFg(hex)}███`).join(" ") + RESET
    : "### ### ### ### ### ### ### ###";

  return [header, divider, ...kvLines, "", swatches];
}

export function renderNeofetchBanner(version, { color = true } = {}) {
  const grid = buildAsciiArtGrid();
  const infoLines = buildInfoLines(version, color);
  const artWidth = grid[0]?.length ?? 0;
  const totalRows = Math.max(grid.length, infoLines.length);
  const infoOffset = Math.max(0, Math.floor((totalRows - infoLines.length) / 2));
  const out = [];

  for (let i = 0; i < totalRows; i++) {
    const art = grid[i] ? formatArtRow(grid[i], color) : " ".repeat(artWidth);
    const info = infoLines[i - infoOffset] ?? "";
    const line = info ? `  ${art}   ${info}` : `  ${art}`.trimEnd();
    out.push(line);
  }
  return `${out.join("\n")}\n`;
}

function readPackageVersion(rootDir) {
  const pkg = JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8"));
  if (typeof pkg.version !== "string" || pkg.version.length === 0) {
    throw new Error("Missing valid version in package.json");
  }
  return pkg.version;
}

function syncCliBannerSource(rootDir, version) {
  const colored = renderNeofetchBanner(version, { color: true });
  const plain = renderNeofetchBanner(version, { color: false });
  const target = resolve(rootDir, "src/report/banner.ts");
  const content = [
    "// Generated from assets/terminal/render-banner.mjs --sync (single source of truth).",
    `const COLOR_TEMPLATE = ${JSON.stringify(colored)};`,
    `const PLAIN_TEMPLATE = ${JSON.stringify(plain)};`,
    "",
    "export function renderGardenerBanner(version: string, color: boolean): string {",
    "  const template = color ? COLOR_TEMPLATE : PLAIN_TEMPLATE;",
    "  return template.replace(/(Version:(?:\\x1b\\[[0-9;]*m)*\\s+(?:\\x1b\\[[0-9;]*m)*)([^\\s\\x1b]+)/, `$1${version}`);",
    "}",
    "",
  ].join("\n");
  writeFileSync(target, content, "utf8");
  process.stdout.write(`Synced ${target}\n`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const version = readPackageVersion(rootDir);
  const plain = process.argv.includes("--plain") || Boolean(process.env["NO_COLOR"]);
  if (process.argv.includes("--sync")) {
    syncCliBannerSource(rootDir, version);
  } else {
    process.stdout.write(renderNeofetchBanner(version, { color: !plain }));
  }
}
