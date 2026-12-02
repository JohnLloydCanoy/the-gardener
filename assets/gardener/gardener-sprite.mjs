const PALETTE = {
  // Cool plum-charcoal 1px outline, eyes, and smile
  O: "#2A1A2E",
  // Brass finial, overall buttons, and shears pivot
  F: "#FFF099",
  f: "#E8B84B",
  B: "#9E6424",
  // Salakot woven bamboo/rattan & cool plum brim underside
  H: "#F5D678",
  Y: "#DCA94F",
  N: "#B3773B",
  U: "#69393E",
  u: "#482332",
  // Salakot crimson/terracotta decorative band
  R: "#CF5040",
  r: "#9A3238",
  q: "#682133",
  // Chibi face & skin (warm highlights -> cool dusty-rose shadow) & eye sclera
  W: "#FFFDF7",
  S: "#FFE7C8",
  s: "#FFCA9F",
  p: "#E89B74",
  P: "#F29580",
  v: "#B3645A",
  // Hair & eyebrows
  k: "#8C4B38",
  K: "#66322D",
  d: "#421E2A",
  // Sunlit yellow-green farmer shirt
  L: "#EBF27E",
  l: "#B5D65A",
  m: "#6B9B5E",
  // Hue-shifted green overalls & rolled cuffs
  G: "#63BC6E",
  g: "#3E8E63",
  T: "#265D5C",
  t: "#1B3B48",
  C: "#84B064",
  c: "#568055",
  e: "#32564D",
  // Sturdy leather boots & shears wooden handles
  a: "#C47B47",
  A: "#9E593C",
  D: "#6E342D",
  // Pruning shears steel blades
  I: "#F2F7FA",
  i: "#C5D6E6",
  M: "#8AA2BA",
  Q: "#566A82",
  // Static oval ground shadow
  Z: "#5B6785",
};

const STYLES = `    .gardener-bob {
      animation: gardener-bob 3.2s steps(2, end) infinite;
    }
    .shears-snip {
      animation: shears-snip 2.4s steps(2, end) infinite;
    }
    @keyframes gardener-bob {
      0% { transform: translateY(0); }
      100% { transform: translateY(-2px); }
    }
    @keyframes shears-snip {
      0% { transform: translate(0, 0); }
      100% { transform: translate(-2px, 0); }
    }
    @media (prefers-reduced-motion: reduce) {
      .gardener-bob,
      .shears-snip {
        animation: none;
      }
    }`;

const GROUND_SHADOW = {
  x: 14,
  y: 58,
  rows: [
    ".....ZZZZZZZZZZZZZZZZZZZZZZZZZ.....",
    "..ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ..",
    "ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ",
    "..ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ..",
    "......ZZZZZZZZZZZZZZZZZZZZZZZ......",
  ],
};

// Outer (right) pruning shears blade; shifts -1px left on step 2 of shears-snip
const SHEARS_OUTER_BLADE = {
  x: 50,
  y: 21,
  rows: [
    ".........OO.",
    "........OIMO",
    ".......OIiQO",
    "......OIiQO.",
    ".....OIiMQO.",
    "....OIiMQO..",
    "...OIiMQO...",
    "..OIiMQO....",
    ".OIiMQO.....",
    ".OiMQO......",
    "OiMQO.......",
    "MMQO........",
    "MMQO........",
    "QQO.........",
  ],
};

const GARDENER_BODY = {
  x: 0,
  y: 0,
  rows: [
    "................................................................",
    "................................................................",
    "................................................................",
    "................................................................",
    "..............................O.................................",
    ".............................OFO................................",
    ".............................OfO................................",
    "............................OFfBO...............................",
    "...........................OBBBBO...............................",
    ".........................OOHHYYNNOO.............................",
    "........................OHHYYNYYNYNNO...........................",
    "......................OOHHHYYYYYYNYNNOO.........................",
    ".....................OHHHYNYHYYYNYNYYNNO........................",
    "....................ORRRRRRRRRFRRRrrrrqqO.......................",
    "...................ORRRRRRRRRRfRRRRrrrrqqO......................",
    "................OOOHHHYYYYYYYYYYYYYYNNNNNNOOO...................",
    ".............OOOHHHHHYYYYYNYHYYYYYYNYNNNNNNNNOOO................",
    "...........OOHHHHHHYYYYYYYYYYYYYYYYYNNNNNNNNNNNNOO..............",
    "..........OHHHHHYYYYYYYYYYYYYYYYYYYYYYNNNNNNNNNNNNO.............",
    "...........OOuuuuUUUUUUUUUUUUUUUUUUUUUUUUUUUUuuuuOO.............",
    ".............OOOuuuuuuuuuuuuuuuuuuuuuuuuuuuuuOOO................",
    "................OOOOuOKkKKpppKkkKpppKKKOuOOOO....OO.............",
    "....................OkKSssKKKssssKKKssKO........OIMO............",
    "....................OspSSsWOOssssWOOsspO........OIiiO...........",
    "....................OsvSssWOOssssWOOssvO........OIiQO...........",
    ".....................OKSsssOOsspssOOssO.........OIiQO...........",
    "......................OSsPPsssspsssPPpO........OIiQO............",
    "......................OssssssOsssOssspO........OIiQO............",
    ".......................OpsssssOOOsspvO.........OIiMO............",
    "........................OOppssssspvOO..........OIiMO............",
    "..........................OOOvvvOOO...........OIiQO.............",
    "........................OOTTOpppOTTOO.........OIiQO.............",
    "......................OOLlTgOLLLLggTlLOO......OiMQO.............",
    ".....................OLLlLTgOllllGGTllLlO.....OiMMQO............",
    "....................OLlLmlTGgGGGGgGTlmLllO.....OMFfQO...........",
    "...................OLllmlmTGFGGGGFGTmlmllmO.....OfBQO...........",
    "...................OllmlOmTGGGGGGGGTmOllmmO...OOSaAAO...........",
    "...................OllmO.OTgGTTTTGgTO.OllmOOOOSSpSaAO...........",
    "..................OSssO..OTgGTgTgGgTO..OssssSSppsspaO...........",
    ".................OSssO...OTgGTgTgGgTO...OvppvvppssvaO...........",
    ".................OSssO...OTgGTTTTGgTO....OOOOvvppvaDAO..........",
    ".................OsspppOOOTggGGGGggTO.......OaAOOOODAAO.........",
    "..................OsppppvOTTTggggTTTO......OGgAO..OGgDAO........",
    "...................OspppvOTggGGGGggTO......OggGO..OggGAO........",
    "....................OvpvvOTggGggGggTO......OgTAO..OGTgAO........",
    ".....................OOOOOTggGTtGgGTO.......OTO....OOTO.........",
    "........................OTggGOO.OOgGTO..........................",
    "........................OTggGO...OgGTO..........................",
    "........................OTggGO...OgGTO..........................",
    "........................OTggTO...OgGTO..........................",
    "........................OTggTO...OgGTO..........................",
    ".......................OOCcceO...OOCcceO........................",
    ".......................OCccceO...OCccceO........................",
    ".......................OeeeeeO...OeeeeeO........................",
    "........................OAADDO...OAADDO.........................",
    "........................OADDDO...OADDDO.........................",
    ".....................OOOAADDDO...OADDDAOOO......................",
    "....................OAAADDDDDO...ODDDDDAAAO.....................",
    "....................OADDDDDDdO...OdDDDDDDAO.....................",
    "....................ODddddddDO...ODddddddDO.....................",
    "....................OOOOOOOOOO...OOOOOOOOOO.....................",
    "................................................................",
    "................................................................",
    "................................................................",
  ],
};

export default {
  name: "gardener",
  width: 64,
  height: 64,
  scale: 3,
  title: "The Gardener",
  desc: "Chibi pixel-art gardener wearing a traditional Filipino salakot hat and green farmer overalls while holding pruning shears.",
  palette: PALETTE,
  styles: STYLES,
  layers: [
    {
      id: "ground-shadow",
      fillOpacity: 0.35,
      sprites: [GROUND_SHADOW],
    },
    {
      id: "gardener-figure",
      className: "gardener-bob",
      children: [
        {
          id: "shears-blade-outer",
          className: "shears-snip",
          sprites: [SHEARS_OUTER_BLADE],
        },
        {
          id: "gardener-body",
          sprites: [GARDENER_BODY],
        },
      ],
    },
  ],
};
