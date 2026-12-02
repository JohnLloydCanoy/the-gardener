import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import bonsaiSprite from "../gardener/bonsai-sprite.mjs";
import gardenerSprite from "../gardener/gardener-sprite.mjs";

const SCENE_BG = "#0C1B17";
const BANNER_DATE = "December 1, 2026";
const BANNER_QUOTE = [
  '"Cut the AI bloat. Keep your code',
  'lean, strictly typed, and clean."',
];

function parseHex(hex) {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function ansiFg(hex) {
  const [r, g, b] = parseHex(hex);
  return `\x1b[38;2;${r};${g};${b}m`;
}

function ansiBg(hex) {
  const [r, g, b] = parseHex(hex);
  return `\x1b[48;2;${r};${g};${b}m`;
}

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";
const ITALIC = "\x1b[3m";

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
  const rawW = 116;
  const rawH = 66;
  const canvas = Array.from({ length: rawH }, () => Array(rawW).fill(null));
  // Bonsai first, then gardener so silver shears overlap the left foliage pad cleanly.
  stampLayers(canvas, bonsaiSprite, 49, 2);
  stampLayers(canvas, gardenerSprite, 0, 0);
  return canvas;
}

function pickDominantColor(canvas, x0, y0, stepX, stepY) {
  const counts = new Map();
  const outlines = new Set(["#2A1A2E", "#151424"]);
  let fillTotal = 0;
  let outlineTotal = 0;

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
      if (outlines.has(hex)) {
        outlineTotal += 1;
      } else {
        fillTotal += 1;
      }
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }

  if (fillTotal === 0 && outlineTotal === 0) {
    return SCENE_BG;
  }

  let bestHex = SCENE_BG;
  let bestScore = -1;
  const hasSkin = counts.has("#FFCA9F") || counts.has("#FFE7C8") || counts.has("#FFFDF7");
  for (const [hex, count] of counts) {
    const isOutline = outlines.has(hex);
    // Preserve dark eyes on skin and keep vibrant fills crisp over outer outlines.
    const score = isOutline
      ? hasSkin
        ? count * 1.45
        : fillTotal >= 2
          ? count * 0.6
          : count * 1.1
      : count * 1.25;
    if (score > bestScore) {
      bestScore = score;
      bestHex = hex;
    }
  }
  return bestHex;
}

function downsampleScene(canvas, crop, stepX, stepY) {
  const rows = [];
  for (let y = crop.y0; y < crop.y1; y += stepY) {
    const row = [];
    for (let x = crop.x0; x < crop.x1; x += stepX) {
      row.push(pickDominantColor(canvas, x, y, stepX, stepY));
    }
    rows.push(row);
  }
  return rows;
}

function renderHalfBlockRows(pixels) {
  const lines = [];
  for (let y = 0; y < pixels.length; y += 2) {
    const topRow = pixels[y];
    const botRow = pixels[y + 1] ?? Array(topRow.length).fill(SCENE_BG);
    let line = "";
    let prevFg = "";
    let prevBg = "";

    for (let x = 0; x < topRow.length; x++) {
      const fg = topRow[x];
      const bg = botRow[x];
      if (fg !== prevFg) {
        line += ansiFg(fg);
        prevFg = fg;
      }
      if (bg !== prevBg) {
        line += ansiBg(bg);
        prevBg = bg;
      }
      line += "▀";
    }
    lines.push(`${line}${RESET}`);
  }
  return lines;
}

function padRightVisible(text, visibleLen, width) {
  return text + " ".repeat(Math.max(0, width - visibleLen));
}

export function renderTrueColorBanner(version) {
  const canvas = buildCompositeScene();
  const pixels = downsampleScene(canvas, { x0: 10, y0: 4, x1: 108, y1: 60 }, 2, 2);
  const artRows = renderHalfBlockRows(pixels); // 49 cols x 14 rows
  const artW = pixels[0].length;
  const rightW = 37;
  const innerW = artW + 3 + rightW;

  const bg = ansiBg(SCENE_BG);
  const border = ansiFg("#1F5E49");
  const gemMint = ansiFg("#34D399");
  const gemGold = ansiFg("#E8B84B");

  const rightLines = [
    { text: "", len: 0 },
    {
      text: `${BOLD}${ansiFg("#ECFDF5")}THE ${ansiFg("#6EE7B7")}GARDENER${RESET}${bg}`,
      len: 12,
    },
    { text: `${ansiFg("#34D399")}version ${version}${RESET}${bg}`, len: 8 + version.length },
    { text: `${ansiFg("#E8C97A")}${BANNER_DATE}${RESET}${bg}`, len: BANNER_DATE.length },
    {
      text: `${ansiFg("#34D399")}━━━━━━━━${ansiFg("#6EE7B7")}━━━━${ansiFg("#E8B84B")}━━━${RESET}${bg}`,
      len: 15,
    },
    { text: "", len: 0 },
    { text: `${ITALIC}${ansiFg("#D6E4DF")}${BANNER_QUOTE[0]}${RESET}${bg}`, len: BANNER_QUOTE[0].length },
    { text: `${ITALIC}${ansiFg("#D6E4DF")}${BANNER_QUOTE[1]}${RESET}${bg}`, len: BANNER_QUOTE[1].length },
  ];

  const topOffset = Math.floor((artRows.length - rightLines.length) / 2);
  const out = [];
  out.push(
    `${bg}${border}╭─${gemMint}▪${gemGold}▪${border}${"─".repeat(innerW - 4)}${gemGold}▪${gemMint}▪${border}─╮${RESET}`,
  );

  for (let i = 0; i < artRows.length; i++) {
    const rightEntry = rightLines[i - topOffset] ?? { text: "", len: 0 };
    const divChar = i === Math.floor(artRows.length / 2) ? `${gemGold}◆` : `${border}│`;
    const paddedRight = padRightVisible(rightEntry.text, rightEntry.len, rightW);
    out.push(
      `${bg}${border}│${bg} ${artRows[i]}${bg} ${divChar}${bg} ${paddedRight} ${border}│${RESET}`,
    );
  }

  out.push(`${bg}${border}╰─${gemMint}▪${border}${"─".repeat(innerW - 2)}${gemMint}▪${border}─╯${RESET}`);
  return `${out.join("\n")}\n`;
}

const MONOCHROME_ART = [
  "      /\\             .~~~.  ",
  "   __/══\\__        .(  ~  ).",
  "  /________\\  \\/  ( ~   ~  )",
  "    |  • •|   /\\   `~\\|/~~´ ",
  "    |   ‿ |  /  \\     │     ",
  "  ╭─┴─────┴─╯        _│_    ",
  "  │  [██]  │       ╭─────╮  ",
  "    │    │          \\___/   ",
  "    ▀▀  ▀▀                  ",
];

export function renderUnicodeBanner(version) {
  const artW = MONOCHROME_ART[0].length;
  const rightW = 35;
  const innerW = artW + 3 + rightW;

  const rightLines = [
    "THE GARDENER",
    `version ${version}`,
    BANNER_DATE,
    "━━━━━━━━━━━━━━━",
    "",
    BANNER_QUOTE[0],
    BANNER_QUOTE[1],
  ];
  const topOffset = Math.max(0, Math.floor((MONOCHROME_ART.length - rightLines.length) / 2));

  const lines = [`╭${"─".repeat(innerW + 2)}╮`];
  for (let i = 0; i < MONOCHROME_ART.length; i++) {
    const text = rightLines[i - topOffset] ?? "";
    const div = i === Math.floor(MONOCHROME_ART.length / 2) ? "◆" : "│";
    lines.push(`│ ${MONOCHROME_ART[i]} ${div} ${text.padEnd(rightW)} │`);
  }
  lines.push(`╰${"─".repeat(innerW + 2)}╯`);
  return lines.join("\n");
}

function readPackageVersion(rootDir) {
  const pkg = JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8"));
  if (typeof pkg.version !== "string" || pkg.version.length === 0) {
    throw new Error("Missing valid version in package.json");
  }
  return pkg.version;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const version = readPackageVersion(rootDir);
  if (process.argv.includes("--unicode")) {
    process.stdout.write(`${renderUnicodeBanner(version)}\n`);
  } else {
    process.stdout.write(renderTrueColorBanner(version));
  }
}
