const styles = `    .canopy-sway { animation: canopy-sway 3.6s steps(2, end) infinite; }
    .sparkle-a { animation: sparkle-twinkle 2.8s steps(1, end) -0.4s infinite; }
    .sparkle-b { animation: sparkle-twinkle 2.8s steps(1, end) -1.8s infinite; }
    /* steps(2, end) samples 0 and 0.5 of the target, yielding exact 0px and 1px pixel steps. */
    @keyframes canopy-sway {
      0% { transform: translateX(0); }
      100% { transform: translateX(2px); }
    }
    @keyframes sparkle-twinkle {
      0%, 62%, 100% { opacity: 0; }
      63%, 92% { opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .canopy-sway, .sparkle-a, .sparkle-b { animation: none; }
      .sparkle-a, .sparkle-b { opacity: 0.85; }
    }`;

const palette = {
  O: "#151424",
  n: "#182252",
  b: "#1C4B73",
  t: "#1B7578",
  e: "#1FA35C",
  g: "#4CE066",
  y: "#9CF278",
  v: "#38143B",
  p: "#5E2546",
  s: "#8F4F32",
  c: "#C78A42",
  h: "#E8B866",
  m: "#9E2647",
  r: "#D94A48",
  a: "#FF9A5A",
  k: "#FFF0A0",
};

const shadowSprite = {
  x: 16,
  y: 56,
  rows: [
    "...OOOOOOOOOOOOOOOOOOOOOOOOOO...",
    "OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO",
    "..OOOOOOOOOOOOOOOOOOOOOOOOOOOO..",
    "......OOOOOOOOOOOOOOOOOOOO......",
  ],
};

const potAndMossSprite = {
  x: 16,
  y: 44,
  rows: [
    ".........OOOOO.....OOOO..........",
    "......OOObegggOOOOOggeOO.........",
    "....OOnbbeggggeOOeggggebOO.......",
    "...OnbtttegeeegeeggggeggtbO......",
    "..OnbtteegegggeeeeggggeebbnO.....",
    ".OOOObbtteeegeegteeegeetbnOOOO...",
    "OakkkkkkkkaaaaaaaaaaaaaaaarrrrO..",
    ".OOOOOOOOOOOOOOOOOOOOOOOOOOOOO...",
    "..OaaaaaaaaaaaaaaaaaaaaaaarrmO...",
    "..OaaakkkkkkkkaaaaaaaaaaaarrmO...",
    "...OaaakkkkkkaaaaaaaaaaaarrmO....",
    "....OaaaaaaaaaaaaaaaaaaarrmO.....",
    ".....OOaaaaaaaaaaaaaaarrmOO......",
    ".......OOOOOOOOOOOOOOOOOO........",
  ],
};

const trunkSprite = {
  x: 16,
  y: 16,
  rows: [
    ".......ss...ss...ss...ss...........",
    ".......OsO..OsO..OsO..OsO..........",
    "........OsO.OcO..OcO.OsO...........",
    ".........OcsOOsOOOsOscO............",
    "..........OcsOcsOsOscO.............",
    "...........OOhcspscsO..............",
    "............OhcspspO......OOsccOO..",
    "...........OOhcspsO....OOOccsccvO..",
    "....OOssccOOOhcsppO..OOccssppvvO...",
    "..OOssccsvOOhcsppOOOccssppvvvvO....",
    "..OsvvvvsvOOhcsppcccssppvvvvOO.....",
    "....OOOOOOOhccspppppvvvvOOOO.......",
    ".........OOhcspppvvOOOOO...........",
    "........OOhchsppvvO................",
    "........OOhchsppvvO................",
    "........OOhchsppvvO................",
    ".........OOhcspppvvO...OOOO........",
    "..........OOhcspppvOOOccchhhOO.....",
    "...........OOhccspvvppccchhssccO...",
    "............OOOhccsppppccsssssccO..",
    "..............OOOOOssssssppvvsspO..",
    "...................OvvvvvppvvsspO..",
    "...................OvvvvppvvsspO...",
    "...................OvvvvppvvsppO...",
    "..................OOvvvpppvvppO....",
    "................OOccvvvppvvppO.....",
    "..............OOchcspvvppvvpO......",
    "............OOchccspvvppvvpO.......",
    "..........OOchcssppvvppvvpO........",
    ".........OchcsspppvvppvvOO.........",
    "........OccssppvvvvppvOO...........",
  ],
};

const crownSprite = {
  x: 16,
  y: 7,
  rows: [
    "............OOOOOOOOO............",
    ".........OOOtgegyyygeOOO.........",
    ".......OObbteegggyygggeOO........",
    ".....OObbtteeeggggyggggeeOO......",
    "....OnbbtteeeggggggggeeggeOO.....",
    "...OnnbbtttteeggggeegggggeebO....",
    "..OnnbbbtttegeegggeeeggggebbnO...",
    ".OnnnbbttteegeegteeeegeegebbnnO..",
    "OnnnnbbbtbbtteetbbbttteebbbbnnnO.",
    "OOnnnnbbbbbbbbnnnbbbbbbbbnnnnnOO.",
    "..OOOOOnnnbbbbnOOnbbnnnnnOOOOO...",
    ".......OOOOOOOO..OOOOOOOO........",
  ],
};

const leftPadsSprite = {
  x: 5,
  y: 20,
  rows: [
    ".........OOOOOOO........",
    "......OOOtgegyygOO......",
    "....OObbteeggggggeOO....",
    "..OOnbbtttegeggggebbO...",
    ".OnnnbbbttteeegeebbnnO..",
    "OnnnnnbbbbbbbbbbbbnnnO..",
    ".OOOOnnnnnnnnnnnnnOOOO..",
    "..OOnbbttteebbbnnO......",
    ".OnnbbtttteeeebnnO......",
    ".OOnnnbbbbbbbbnnO.......",
    "...OOOnnnnnnnnOO........",
    "......OOOOOOOO..........",
  ],
};

const rightPadsSprite = {
  x: 39,
  y: 19,
  rows: [
    ".....OOOOOOO.......",
    "...OOtgegyygOO.....",
    "..ObbteeggggebO....",
    ".OnnbbttteebbbnO...",
    ".OOnnnbbbbbbbnnO...",
    "...OOOOOOnnnOOO....",
    ".....OOtgegggeOO...",
    "...OObbteeggggebO..",
    "..OnnbbttteeeebbnO.",
    ".OnnnnbbbbbbbbbbnnO",
    "..OOOnnnnnnnnnnnOO.",
    ".....OOOOOOOOOOO...",
  ],
};

const sparkleASprite = {
  x: 46,
  y: 9,
  rows: [
    ".y.",
    "yky",
    ".y.",
  ],
};

const sparkleBSprite = {
  x: 9,
  y: 16,
  rows: [
    ".k.",
    "kyk",
    ".k.",
  ],
};

const bonsaiSprite = {
  name: "bonsai",
  width: 64,
  height: 64,
  scale: 3,
  title: "Hue-shifted pixel art bonsai tree",
  desc: "Animated 64x64 pixel-art bonsai tree with an exaggerated S-curve trunk, five hue-shifted foliage pads swaying gently in the breeze, mossy soil, and a shallow ceramic bowl.",
  styles,
  palette,
  layers: [
    {
      id: "shadow",
      fillOpacity: 0.32,
      sprites: [shadowSprite],
    },
    {
      id: "pot-and-moss",
      sprites: [potAndMossSprite],
    },
    {
      id: "trunk",
      sprites: [trunkSprite],
    },
    {
      id: "canopy",
      className: "canopy-sway",
      sprites: [crownSprite, leftPadsSprite, rightPadsSprite],
    },
    {
      id: "sparkles",
      children: [
        {
          id: "sparkle-a",
          className: "sparkle-a",
          sprites: [sparkleASprite],
        },
        {
          id: "sparkle-b",
          className: "sparkle-b",
          sprites: [sparkleBSprite],
        },
      ],
    },
  ],
};

export default bonsaiSprite;
