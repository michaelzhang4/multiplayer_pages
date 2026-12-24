// The people of Word Spies, drawn in code: spies, passers-by and the assassin, plus the key symbols.
// Everything here is trusted static markup. Faces are built from parts in a 64×64 box; the same drawing, filled with one dark
// colour, is the silhouette in a window.

const line = (d, color, w = 1.6) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d, color) => `<path d="${d}" fill="${color}"/>`;
const dot = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const both = (part) => part + `<g transform="matrix(-1 0 0 1 64 0)">${part}</g>`; // mirrored around the middle of the face

const INK = '#1b1a26', PAPER = '#f5ecd9', RED = '#d8412f', GOLD = '#e9b44c';

// ---------------------------------------------------------------- parts

const SKIN = [['#f3cba5', '#d99f77'], ['#e3ab7d', '#bf8257'], ['#c98a5c', '#a3683e'], ['#9c6540', '#784827'], ['#6f4630', '#4f2f1e'], ['#f7d9c4', '#dfae93']];

const HAIR_BACK = {
  bob: (c) => fill('M17.500 42C13 13 51 13 46.500 42L40 43V24H24V43Z', c),
  long: (c) => fill('M16 55C12 10 52 10 48 55Z', c),
  afro: (c) => dot(32, 22, 17.500, c) + dot(19, 29, 7, c) + dot(45, 29, 7, c),
  bun: (c) => dot(32, 9.500, 6, c),
  tail: (c) => fill('M41 15C55 12 58 26 53 42C50 36 50 28 42 26Z', c),
  braids: (c) => both(line('M21 28C16 34 18 40 16 46', c, 5.500) + dot(16, 48, 2.600, RED)),
  puffs: (c) => both(dot(17, 17, 7.500, c)),
};
const HAIR = {
  short: (c) => fill('M20.500 28C18.500 13 45.500 13 43.500 28C42 22.500 38 21.500 32 21.500S22 22.500 20.500 28Z', c),
  side: (c) => fill('M20.500 28C18 12 46 11 43.500 28L41.500 22.500C36 23.500 29 22 26 18.500C25 22 22 23 20.500 28Z', c),
  fringe: (c) => fill('M20.500 27C20 13 44 13 43.500 27C37 24.500 27 24.500 20.500 27Z', c),
  quiff: (c) => fill('M20.500 27C19 19 23 17 24 14C28 7 42 6 46 12C43 12 44 15 43.500 27C42 21 38 20 33 20.500C27 21 22 22 20.500 27Z', c),
  curls: (c) => [[22, 21], [26, 16.500], [32, 15], [38, 16.500], [42, 21]].map(([x, y]) => dot(x, y, 5, c)).join(''),
  thin: (c) => both(fill('M20.500 31C18.500 26 20 22 23.500 20C22.500 24 22.500 27 22 31Z', c)),
  spiky: (c) => fill('M20.500 28L19 16l5 2.500L26 10l5 5 4-6 3 6.500 6-3-1 7 3 2-2.500 6.500C41 22 37 21.500 32 21.500S22 22.500 20.500 28Z', c),
};
const HAT = {
  fedora: (c, b) => `<g transform="rotate(-6 32 18)">${fill('M20.500 19C20.500 6 26 4.500 29 6.500C31 8 33 8 35 6.500C38 4.500 43.500 6 43.500 19Z', c)}${fill('M20.500 14.500h23V19h-23z', b)}${fill('M10 19C17 16.500 47 16.500 54 19C50 25 40 23.500 32 23.500S14 25 10 19Z', c)}</g>`,
  bowler: (c, b) => fill('M20 20C19 3 45 3 44 20Z', c) + fill('M20 15.500h24V20H20z', b) + fill('M13.500 19C18 22 46 22 50.500 19C50.500 24 44 24.500 32 24.500S13.500 24 13.500 19Z', c),
  wide: (c, b) => `<g transform="rotate(-9 32 18)">${fill('M22 18C22 5 42 5 42 18Z', c)}${fill('M22 13.500h20V18H22z', b)}<ellipse cx="32" cy="19" rx="25.500" ry="5" fill="${c}"/></g>`,
  beret: (c) => fill('M15.500 21C11 9 30 5.500 41 8C51 10.500 52 18 45.500 21.500C36 17.500 25 18 15.500 21Z', c) + line('M33 7.500l.6-3', c, 2.200),
  flat: (c, b) => fill('M18.500 22C16 11 34 6.500 44 12.500C48.500 15.500 51.500 20 50.500 23.500C40 19.500 28 20.500 18.500 22Z', c) + line('M34 9.500C33 13 33.500 16 35 19.500', b, 1.300),
  beanie: (c, b) => fill('M20 21C19 5 45 5 44 21Z', c) + `<rect x="18.500" y="17.500" width="27" height="6.500" rx="3" fill="${b}"/>` + dot(32, 6, 3.600, b),
  scarf: (c, b) => fill('M15.500 47C5 5 59 5 48.500 47Q46 49.500 43.500 46C47 33 42 24.500 32 23.500C22 24.500 17 33 20.500 46Q18 49.500 15.500 47Z', c) + both(dot(23.500, 18.500, 1.400, b) + dot(17, 29, 1.400, b) + dot(17.300, 39, 1.400, b)) + dot(32, 15.500, 1.400, b) + both(fill('M32 45.500L23 43.500L25.500 51Z', c)),
  top: (c, b) => fill('M22 20L20.500 1.500C28 3 36 3 43.500 1.500L42 20Z', c) + fill('M21.700 14.500h20.600L42 20H22z', b) + fill('M13.500 19C20 21.500 44 21.500 50.500 19C49 24.500 42 24 32 24S15 24.500 13.500 19Z', c),
  captain: (c, b) => fill('M16.500 14C17 5 47 5 47.500 14L43.500 20H20.500Z', PAPER) + fill('M20.500 17.500h23V22h-23z', c) + fill('M19.500 22C27 20 37 20 44.500 22C42 26.500 37 25 32 25S22 26.500 19.500 22Z', INK) + dot(32, 14, 2.600, b),
  cloche: (c, b) => fill('M18.500 28C15.500 5 48.500 5 45.500 28C39 22.500 25 22.500 18.500 28Z', c) + line('M19 21.500C27 17 37 17 45 21.500', b, 2.600) + dot(41, 18.500, 3.600, b) + dot(41, 18.500, 1.300, PAPER),
  bush: (c, b) => [[17, 22, 7], [24, 13, 7.500], [33, 9, 7.500], [42, 14, 7], [47, 22, 6.500], [32, 17, 8]].map(([x, y, r]) => dot(x, y, r, c)).join('') + line('M24 15l-3-4M33 12V6M42 16l3-5M17 23l-3-2', b, 1.500) + dot(27, 18, 1.700, RED) + dot(39, 10, 1.700, RED),
};
const EYES = {
  dots: () => both(dot(27.300, 29.500, 1.500, INK)) + both(line('M25 26.300q2.200-1.300 4.300-.3', INK, 1.100)),
  smile: () => both(line('M25.200 29.800q2-2.300 4 0', INK, 1.500)),
  side: () => both(line('M24.800 25.600q2.400-1.500 4.700 0', INK, 1.300)) + dot(27.300, 29.500, 2.900, '#fffaf0') + dot(36.700, 29.500, 2.900, '#fffaf0') + dot(28.700, 29.600, 1.500, INK) + dot(38.100, 29.600, 1.500, INK),
  shades: () => both(fill('M22 26.500h9v3.200a4.300 4.300 0 0 1-8.800.4z', INK) + line('M24.500 28.300l2 2', '#8fa3c7', 1.200)) + fill('M30 26.500h4v1.700h-4z', INK),
  round: () => both(dot(26.800, 29.300, 4.500, INK) + line('M24.800 28.800q.8-1.700 2.400-1.900', '#8fa3c7', 1.200)) + line('M30.800 28.300q1.200-.8 2.400 0', INK, 1.300),
  cat: () => both(fill('M31.500 26.800C28 25.500 24 26 19.500 23.800C20.500 28 21.800 32.800 26 32.800C29.500 32.800 31 30.500 31.500 26.800Z', RED) + fill('M29.800 28C27.500 27.200 25 27.200 22.600 26.600C23.200 29.500 24.300 31.200 26.200 31.200C28.400 31.200 29.500 30 29.800 28Z', INK)) + fill('M31 26.600h2v1.500h-2z', RED),
  monocle: () => dot(27.300, 29.500, 1.500, INK) + line('M24.800 25.900q2.400-1.500 4.700 0', INK, 1.300) + `<circle cx="37" cy="29.300" r="4.400" fill="#fffaf0" fill-opacity=".45" stroke="${GOLD}" stroke-width="1.600"/>` + dot(37, 29.500, 1.500, INK) + line('M41 31.500C44 38 42 46 38 54', GOLD, 1),
  patch: () => line('M20.800 23L43.500 27', INK, 1.300) + fill('M31.500 25.500l9.500 1.500c.3 5-2 7-4.600 7s-5-3.500-4.900-8.500z', INK) + dot(27, 29.500, 1.500, INK) + line('M24.500 25.900q2.400-1.500 4.700 0', INK, 1.300),
  glasses: () => both(`<circle cx="26.900" cy="29.500" r="4" fill="#fffaf0" fill-opacity=".55" stroke="${INK}" stroke-width="1.200"/>` + dot(27.300, 29.700, 1.400, INK)) + line('M30.800 29q1.200-.7 2.400 0', INK, 1.200),
};
const NOSE = (shade) => line('M32 30.500l1.700 4.200h-2.500', shade, 1.300);
const MOUTH = {
  flat: () => line('M29.500 38.300h5', INK, 1.300),
  smirk: () => line('M29 38.500q3.700 1 5.800-1.300', INK, 1.400),
  grin: () => fill('M27.800 36.800h8.400q-.6 4.200-4.200 4.200t-4.200-4.200z', '#fffaf0') + line('M27.800 36.800h8.400q-.6 4.200-4.200 4.200t-4.200-4.200z', INK, 1),
  smile: () => line('M28.700 37.300q3.300 3 6.600 0', INK, 1.400),
  lips: () => fill('M28.500 38.200q1.900-2 3.500-.9q1.600-1.100 3.500.9q-3.500 3.200-7 0z', RED),
  oh: () => `<ellipse cx="32" cy="38.700" rx="1.900" ry="2.300" fill="${INK}"/>`,
  none: () => '',
};
const FUR = {
  handlebar: (c) => both(fill('M32 34.800C29.500 33.200 26.500 34 25.300 36C24.300 37.700 22 37.300 21.300 35.300C20.600 39.800 28 41.800 32 37.800Z', c)),
  brush: (c) => fill('M25.800 38.200C26.500 34 30 33.800 32 35C34 33.800 37.500 34 38.200 38.200C34 37.300 30 37.300 25.800 38.200Z', c),
  pencil: (c) => both(line('M31.200 36q-2-.4-4 .9', c, 1.300)),
  beard: (c) => fill('M20.800 28C22 35.500 25.500 34.800 32 34.800S42 35.500 43.200 28C45 41 39.500 49 32 49S19 41 20.800 28Z', c) + line('M29.500 39.500h5', '#fffaf0', 1.300),
  goatee: (c) => fill('M28.300 40.500h7.400L33.500 48q-1.500 1.500-3 0z', c),
};
const BODY = {
  trench: (c, b) => fill('M5.500 65C7 52 16 48 25 46L32 56L39 46C48 48 57 52 58.500 65Z', c) + both(fill('M25.500 40L17.500 46.500L23 58L32 55L27.500 47Z', b)) + line('M32 56v9', b, 1.300) + dot(29, 61, 1.100, INK) + dot(35, 61, 1.100, INK),
  suit: (c, b) => fill('M5.500 65C7 52 16 48.500 25 46.500H39C48 48.500 57 52 58.500 65Z', c) + fill('M25.500 45.500L32 62L38.500 45.500Z', PAPER) + fill('M30 48h4l-1 3.200 1.800 10L32 65l-2.800-3.800 1.800-10z', b) + both(fill('M25 45L20 51l4 2-1.500 3L31.500 64Z', c) + line('M25 45L20 51l4 2-1.500 3L31.500 64', INK, .8)),
  bow: (c, b) => fill('M5.500 65C7 52 16 48.500 25 46.500H39C48 48.500 57 52 58.500 65Z', c) + fill('M25.500 45.500L32 64L38.500 45.500Z', PAPER) + both(fill('M32 49.500L25.500 46v7.500z', b)) + dot(32, 49.700, 1.700, b),
  roll: (c, b) => fill('M5.500 65C7 52 16 48.500 25 46.500H39C48 48.500 57 52 58.500 65Z', c) + `<rect x="24.500" y="41.500" width="15" height="8" rx="3.400" fill="${b}"/>`,
  wrap: (c, b) => fill('M5.500 65C7 52 16 48.500 25 46.500H39C48 48.500 57 52 58.500 65Z', c) + fill('M37 49l7 2-2 14h-7z', b) + fill('M19.500 45C26 49.500 38 49.500 44.500 45L45.500 51.500C38 56 26 56 18.500 51.500Z', b) + line('M25 48.500l-1 5M32 50v5M39 48.500l1 5', PAPER, 1.300),
  pearls: (c, b) => fill('M8 65C9 53 17 50 24 48.500Q32 58 40 48.500C47 50 55 53 56 65Z', c) + [[24.500, 46.500], [26.500, 49.300], [29.200, 51.200], [32, 51.900], [34.800, 51.200], [37.500, 49.300], [39.500, 46.500]].map(([x, y]) => dot(x, y, 1.700, b)).join(''),
  fur: (c, b) => fill('M5.500 65C7 53 16 49 25 47H39C48 49 57 53 58.500 65Z', c) + [[18, 50], [23, 46.500], [28, 50], [32, 53], [36, 50], [41, 46.500], [46, 50], [24, 53], [40, 53], [32, 58]].map(([x, y]) => dot(x, y, 4.600, b)).join(''),
  tee: (c, b) => fill('M8 65C9 53 17 49 25 47.500Q32 53 39 47.500C47 49 55 53 56 65Z', c) + line('M25 47.500Q32 53 39 47.500', b, 2),
  hood: (c, b) => fill('M8 65C9 53 17 49 25 47H39C47 49 55 53 56 65Z', c) + both(fill('M26 42C17 43 16 50 20 54L32 54L27 46Z', b)) + both(line('M28.500 54v5', PAPER, 1.200)),
};
const PROP = {
  news: () => both(dot(9, 49, 4, '#d99f77')) + fill('M8 36L32 39.500L56 36V65H8Z', PAPER) + line('M32 39.500V65', '#cbbd9f', 1.200) + both(line('M12 41.500l16 2.300', INK, 2.600) + line('M12 47l16 2M12 51l16 2M12 55l16 2M12 59l16 2', '#a89c84', 1.200)),
  spyglass: () => both(fill('M21 24h9.500v9H21z', INK) + dot(24.300, 29.500, 6.300, INK) + dot(24.300, 29.500, 4.300, '#6f8fc4') + line('M22 28q.8-1.900 2.700-2.100', '#dfe9ff', 1.300)) + fill('M30 26h4v5h-4z', INK) + both(dot(16.500, 36, 4.200, '#d99f77')),
  lens: () => line('M42 38l8 12', '#7a4a2a', 4) + `<circle cx="37" cy="29.500" r="8.500" fill="#d9ecf5" stroke="${GOLD}" stroke-width="2.400"/>` + dot(37, 29.500, 5, '#fffaf0') + dot(37.800, 29.800, 2.800, INK) + dot(51, 52, 4.200, '#d99f77'),
  hush: () => fill('M30.300 33.500a1.900 1.900 0 0 1 3.800 0V46h-3.800z', '#e3ab7d') + dot(33.500, 48.500, 5, '#e3ab7d') + line('M31 45.500h5.500M31.500 48.500h6M32 51.300h5', '#bf8257', 1),
  wire: () => line('M43 31C47 33 44 36 46.500 38S44 43 46.500 46', PAPER, 1.300) + dot(43, 30, 1.900, INK),
  rose: () => line('M45 55v9', '#2f7d4f', 1.600) + dot(45, 54, 3.800, RED) + line('M43.500 54q1.500-2 3 0t-2 1.500', '#8f1f16', 1),
  phones: (c) => line('M19.500 30C17 6 47 6 44.500 30', c, 2.800) + both(`<rect x="16.500" y="25.500" width="6" height="10" rx="3" fill="${c}"/>`),
  coffee: () => fill('M44 45h12l-1.500 16h-9z', PAPER) + fill('M43 42.500h14V46H43z', '#7a4a2a') + fill('M44.500 50h11l-.6 6h-9.800z', '#b98352') + dot(44, 56, 3.600, '#d99f77'),
  cone: () => fill('M44 50h11l-5.500 14z', '#d59a4e') + dot(46.500, 47.500, 4, '#f7b9c9') + dot(52.500, 47.500, 4, '#fff3d6') + dot(49.500, 42.500, 4.200, '#a8dcc0'),
  loaf: () => `<g transform="rotate(24 49 48)">${fill('M45.500 26q3.500-4 7 0V50h-7z', '#d59a4e')}${line('M46.500 31l5 2M46.500 37l5 2', '#fbe3b5', 1.300)}</g>` + fill('M41 48h15l1 17H40z', '#c9a77a') + line('M41 48h15', '#a5845a', 1.500),
  cat: () => fill('M13 65C10 53 16 48 22 48S32 54 30 65Z', '#5b5f70') + fill('M12.500 40l4 3h7l4-3 .5 8q-1 6-8 6t-8-6z', '#5b5f70') + dot(17, 47, 1.300, '#e8d36b') + dot(23, 47, 1.300, '#e8d36b') + line('M18.500 50.300l1.500 1 1.500-1', '#f3b7a8', 1.100),
  balloon: () => line('M53 24C51 36 56 44 52 56', PAPER, 1) + `<ellipse cx="53" cy="13" rx="8" ry="9.500" fill="${RED}"/>` + line('M49 9q1-3 3.500-3.500', '#ffc2b8', 1.600),
  brolly: () => line('M51 20v40', '#7a4a2a', 2) + fill('M22 20C24 2 62 -4 66 20Q58.500 15 51 20Q43.500 15 36.500 20Q29 15 22 20Z', '#4f77b8') + line('M51 3v17M36.500 20Q40 6 51 3', '#345487', 1.200),
  camera: () => line('M24 47L32 58L40 47', INK, 1.300) + `<rect x="23" y="53" width="18" height="11.500" rx="2" fill="${INK}"/>` + dot(32, 59, 4, '#8fa3c7') + dot(32, 59, 2, INK),
  baby: () => `<rect x="21" y="49" width="22" height="16" rx="7" fill="#5f86b8"/>` + dot(32, 50, 6.300, '#f3cba5') + fill('M25.600 49C25.600 40.500 38.400 40.500 38.400 49Q32 45.500 25.600 49Z', '#f0c86a') + both(line('M28.500 50.500q1-1 2 0', INK, 1)),
  book: () => fill('M34 47l11 3v14l-11-3z', '#8a3f4f') + fill('M56 47l-11 3v14l11-3z', '#a3505f') + line('M37 51.500l5 1.300M37 55l5 1.300', PAPER, 1.100) + dot(34, 58, 3.600, '#e3ab7d'),
  plant: () => fill('M42 54h14l-2 11h-10z', '#b8623d') + line('M49 54V40M49 48C44 47 42 43 42 39M49 46c5-1 7-5 7-9', '#3f8a5a', 2.600) + dot(49, 38.500, 3.200, '#f0c86a'),
  band: (c) => fill('M20.300 21.500C27 18.500 37 18.500 43.700 21.500L43.400 26C37 23 27 23 20.600 26Z', c),
  visor: (c) => fill('M20.500 21C19 6 45 6 43.500 21Z', c) + fill('M19.500 20.500C27 17.500 45 17.500 56 23C45 24.500 27 22.500 19.500 24Z', c) + dot(32, 9.500, 1.600, PAPER),
  sunhat: (c) => fill('M21.500 19C21.500 6 42.500 6 42.500 19Z', '#e6cf95') + fill('M21.500 14.500h21V19h-21z', c) + '<ellipse cx="32" cy="20" rx="21" ry="4.600" fill="#e6cf95"/>',
  veil: (c, b) => fill('M16.500 58C9 9 55 9 47.500 58C40 52 24 52 16.500 58Z', c) + `<path d="M21.500 29C21.500 17.500 42.500 17.500 42.500 29C42.500 39 37 44 32 44S21.500 39 21.500 29Z" fill="${b}"/>`,
};

/** Puts one person together. `p` names the parts; a part may be left out. */
function person(p) {
  const [skin, shade] = SKIN[p.skin ?? 0], hair = p.hair ?? INK, coat = p.coat ?? '#3a4568', trim = p.trim ?? '#566390';
  const head = `<path d="M21.300 27C21.300 15.500 42.700 15.500 42.700 27V31.500C42.700 39.500 37 44 32 44S21.300 39.500 21.300 31.500Z" fill="${skin}"/>`;
  return (p.back ? HAIR_BACK[p.back](hair) : '')
    + fill('M27 37h10v11q-5 5-10 0z', shade)
    + BODY[p.body](coat, trim)
    + (p.wear === 'veil' ? PROP.veil(coat, skin) : both(dot(21, 30.500, 2.500, skin)) + head)
    + (p.cut ? HAIR[p.cut](hair) : '')
    + NOSE(shade) + MOUTH[p.mouth ?? 'flat']() + (p.fur ? FUR[p.fur](p.furColor ?? hair) : '')
    + EYES[p.eyes ?? 'dots']()
    + (p.hat ? HAT[p.hat](p.hatColor ?? coat, p.band ?? trim) : '')
    + (p.prop ? PROP[p.prop](p.propColor ?? trim, skin) : '');
}

// ---------------------------------------------------------------- the cast

/** Spies: vivid, and every one of them is trying not to be noticed. More than the 15 a game needs. */
const SPIES = [
  { bg: '#1f7a72', glow: '#2f9a90', skin: 0, body: 'trench', coat: '#c99a5b', trim: '#a87a40', cut: 'short', hat: 'fedora', hatColor: '#8a5f34', band: '#3b2a20', eyes: 'shades', mouth: 'flat' },
  { bg: '#8f2f45', glow: '#b04058', skin: 5, body: 'pearls', coat: '#23263a', trim: '#fff6e4', back: 'bob', cut: 'fringe', hair: '#d9772f', eyes: 'cat', mouth: 'lips' },
  { bg: '#3d4f94', glow: '#5267b5', skin: 1, body: 'suit', coat: '#2b2f45', trim: '#b8433a', cut: 'thin', hair: '#4a2f22', hat: 'bowler', hatColor: '#23242f', band: '#5b2f3a', eyes: 'monocle', mouth: 'none', fur: 'handlebar' },
  { bg: '#c0822a', glow: '#dba044', skin: 3, body: 'roll', coat: '#5a2d50', trim: '#7d4170', back: 'afro', hair: '#241a1c', eyes: 'shades', mouth: 'smirk' },
  { bg: '#5d3f86', glow: '#7a58a8', skin: 0, body: 'trench', coat: '#d8cbb0', trim: '#b5a584', hat: 'scarf', hatColor: '#d9503f', band: '#fbe9cf', eyes: 'round', mouth: 'lips' },
  { bg: '#2c6c4a', glow: '#3f8d63', skin: 1, body: 'roll', coat: '#23263a', trim: '#3a3f58', cut: 'side', hair: '#3a261d', hat: 'beret', hatColor: '#b8433a', eyes: 'side', mouth: 'smirk', fur: 'goatee' },
  { bg: '#a4482c', glow: '#c4623f', skin: 2, body: 'suit', coat: '#6d6a52', trim: '#2b2f45', cut: 'short', hair: '#33231c', hat: 'flat', hatColor: '#7d7a5e', band: '#55533f', eyes: 'side', mouth: 'none', prop: 'news' },
  { bg: '#2a5f8c', glow: '#3f7fb3', skin: 4, body: 'wrap', coat: '#2b2f45', trim: '#d9503f', cut: 'short', hair: '#17141c', hat: 'beanie', hatColor: '#e0a63c', band: '#b87f22', eyes: 'dots', mouth: 'flat', prop: 'spyglass' },
  { bg: '#6a3357', glow: '#8c4a75', skin: 2, body: 'pearls', coat: '#1f5f63', trim: '#f0c86a', back: 'long', hair: '#231a24', hat: 'wide', hatColor: '#23263a', band: '#d9503f', eyes: 'side', mouth: 'lips' },
  { bg: '#74703a', glow: '#94904f', skin: 1, body: 'tee', coat: '#4a5a34', trim: '#33401f', hat: 'bush', hatColor: '#3f8a4f', band: '#235a30', eyes: 'side', mouth: 'oh' },
  { bg: '#24526a', glow: '#376f8c', skin: 0, body: 'roll', coat: '#243356', trim: '#e8e0cc', hair: '#c9c4ba', hat: 'captain', hatColor: '#243356', band: '#e9b44c', eyes: 'patch', mouth: 'none', fur: 'beard' },
  { bg: '#39406b', glow: '#525b91', skin: 5, body: 'bow', coat: '#1f2130', trim: '#b8433a', cut: 'thin', hair: '#1b1a26', hat: 'top', hatColor: '#1f2130', band: '#b8433a', eyes: 'round', mouth: 'smirk', fur: 'pencil' },
  { bg: '#99592b', glow: '#b97740', skin: 3, body: 'trench', coat: '#7b2f3b', trim: '#5e212c', back: 'bun', cut: 'fringe', hair: '#2a1c1a', eyes: 'glasses', mouth: 'flat', prop: 'hush' },
  { bg: '#2f7360', glow: '#45947d', skin: 0, body: 'suit', coat: '#8a5a3a', trim: '#2f5f4a', cut: 'curls', hair: '#b5552f', eyes: 'dots', mouth: 'smirk', prop: 'lens' },
  { bg: '#46395f', glow: '#645385', skin: 2, body: 'trench', coat: '#2e3350', trim: '#454c74', back: 'tail', cut: 'side', hair: '#4a2c1e', eyes: 'shades', mouth: 'smirk', prop: 'wire' },
  { bg: '#7e3a3a', glow: '#a05050', skin: 5, body: 'fur', coat: '#4a3a5a', trim: '#e9dcc7', hair: '#d8d4cc', back: 'puffs', hat: 'cloche', hatColor: '#6a4f86', band: '#e0a63c', eyes: 'round', mouth: 'lips' },
  { bg: '#1f6480', glow: '#3384a3', skin: 1, body: 'bow', coat: '#f0e6d0', trim: '#1b1a26', cut: 'quiff', hair: '#e2b354', eyes: 'shades', mouth: 'grin', prop: 'rose' },
  { bg: '#5a6b2f', glow: '#788c45', skin: 4, body: 'wrap', coat: '#8a4a2a', trim: '#e0a63c', back: 'braids', hair: '#1c1518', hat: 'flat', hatColor: '#4a5a86', band: '#33406a', eyes: 'side', mouth: 'smirk' },
];

/** Passers-by: nothing to hide. Painted in washed-out colours by the stylesheet. */
const PASSERS = [
  { skin: 3, body: 'hood', coat: '#c77d4a', trim: '#a86236', cut: 'spiky', hair: '#2a1c1a', eyes: 'smile', mouth: 'smile', prop: 'phones', propColor: '#4a5a86' },
  { skin: 0, body: 'tee', coat: '#7fa0b8', trim: '#5f7f98', cut: 'short', hair: '#7a4a2a', eyes: 'dots', mouth: 'smile', prop: 'baby' },
  { skin: 1, body: 'tee', coat: '#d6a04a', trim: '#b88236', back: 'puffs', cut: 'fringe', hair: '#4a2c1e', eyes: 'smile', mouth: 'grin', prop: 'cone' },
  { skin: 2, body: 'suit', coat: '#6f7487', trim: '#4f77b8', cut: 'side', hair: '#241a1c', eyes: 'glasses', mouth: 'flat', prop: 'coffee' },
  { skin: 5, body: 'pearls', coat: '#8f7fa8', trim: '#fff6e4', back: 'bun', cut: 'curls', hair: '#cfcac2', eyes: 'glasses', mouth: 'smile', prop: 'cat' },
  { skin: 4, body: 'tee', coat: '#5f9a7a', trim: '#46795e', cut: 'short', hair: '#17141c', eyes: 'dots', mouth: 'grin', wear: 'cap', prop: 'balloon' },
  { skin: 0, body: 'wrap', coat: '#54648f', trim: '#c9a24e', back: 'long', cut: 'fringe', hair: '#a8642f', eyes: 'dots', mouth: 'smile', prop: 'brolly' },
  { skin: 1, body: 'tee', coat: '#b56a5a', trim: '#955041', cut: 'thin', hair: '#5a4030', eyes: 'dots', mouth: 'none', fur: 'brush', prop: 'loaf' },
  { skin: 2, body: 'tee', coat: '#4fa09a', trim: '#38807a', back: 'tail', cut: 'short', hair: '#33231c', eyes: 'smile', mouth: 'oh', prop: 'band', propColor: '#e8e0cc' },
  { skin: 1, body: 'tee', coat: '#7a8fc0', trim: '#5f73a3', wear: 'veil', eyes: 'smile', mouth: 'smile', prop: 'book' },
  { skin: 3, body: 'tee', coat: '#a5793f', trim: '#86602f', cut: 'curls', hair: '#1c1518', eyes: 'glasses', mouth: 'smile', prop: 'plant' },
  { skin: 5, body: 'tee', coat: '#c98f8f', trim: '#a97070', back: 'bob', hair: '#e0c07a', eyes: 'dots', mouth: 'grin', prop: 'camera', wear: 'sunhat' },
];
for (const p of PASSERS) { if (p.wear === 'cap') p.extra = PROP.visor('#c9503f'); if (p.wear === 'sunhat') p.extra = PROP.sunhat('#5f7f98'); }

export const CAST = { spies: SPIES.length, passers: PASSERS.length };
const at = (list, k) => list[((Math.trunc(k) || 0) % list.length + list.length) % list.length];
const SPY_ART = SPIES.map((p) => person(p)), PASSER_ART = PASSERS.map((p) => person(p) + (p.extra ?? ''));

/** The bare drawing, to be placed inside another picture. */
export const spyShape = (k) => at(SPY_ART, k);
export const spyColor = (k) => at(SPIES, k).bg;

const bust = (cls, inner, box = '0 0 64 64') => `<svg class="${cls}" viewBox="${box}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${inner}</svg>`;
export const spySVG = (k) => bust('ws-bust', `<circle cx="32" cy="34" r="27" fill="${at(SPIES, k).glow}"/>${at(SPY_ART, k)}`);
export const passerSVG = (k) => bust('ws-bust', at(PASSER_ART, k));

/** Only ever a shape: hat, shoulders, two cold eyes and a blade that catches the light. */
export const assassinSVG = () => bust('ws-bust', '<circle cx="32" cy="30" r="27" fill="#c22a22"/><circle cx="32" cy="30" r="20" fill="#e2452f"/>'
  + '<path d="M-6 66C0 50 14 46 24 43L22 31C17 30 10 28 6 24C14 20 19 20 21 19C21 4 27 3 32 5C37 3 43 4 43 19C45 20 50 20 58 24C54 28 47 30 42 31L40 43C50 46 64 50 70 66Z" fill="#0d0a12"/>'
  + '<path d="M24.500 28.500l6 2.200-5.200 1zM39.500 28.500l-6 2.200 5.200 1z" fill="#ffe9d8"/><path d="M46.500 50V31L50.500 19L54.500 31V50Z" fill="#e6edf4"/><path d="M50.500 50V19L54.500 31V50Z" fill="#9fb0c2"/><path d="M42.500 49.500h16v3.600h-16z" fill="#d8a548"/><circle cx="50.500" cy="58.500" r="6.500" fill="#0d0a12"/>');

// ---------------------------------------------------------------- symbols: what a word is on a key

const SYMBOL = {
  agent: '<path d="M6 10.200C6 3.600 9 2.700 12 4.300C15 2.700 18 3.600 18 10.200C20 10.500 21.800 11 23 11.900C19.500 13.900 4.500 13.900 1 11.900C2.200 11 4 10.500 6 10.200Z" fill="currentColor"/><path d="M4.200 15.300h6.900c.6-.4 1.200-.4 1.800 0h6.900c0 4-1.300 6-3.600 6s-3.200-1.700-3.600-3.900h-1.200c-.4 2.200-1.300 3.900-3.600 3.900s-3.600-2-3.600-6z" fill="currentColor"/>',
  assassin: '<path d="M12 .8L15.200 6V14.500H8.800V6Z" fill="currentColor"/><path d="M5 15.200h14v2.600H5zM10.400 17.800h3.200v3.400h-3.200z" fill="currentColor"/><circle cx="12" cy="21.900" r="1.900" fill="currentColor"/>',
  bystander: '<circle cx="12" cy="7.500" r="4.600" fill="currentColor"/><path d="M3 22C3 15.500 7 13.500 12 13.500S21 15.500 21 22Z" fill="currentColor"/>',
};
export const symbolSVG = (kind) => (Object.hasOwn(SYMBOL, kind) ? `<svg class="ws-sym" viewBox="0 0 24 24" aria-hidden="true">${SYMBOL[kind]}</svg>` : '');
