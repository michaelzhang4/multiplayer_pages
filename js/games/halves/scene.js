// The place: a paper theatre at dusk. Every layer is a sheet with a light edge, and stars hang from the top on threads. The sun stands behind
// the two animals that fight.
const star = (x, y, r) => {
  const points = Array.from({ length: 10 }, (_, i) => { const a = (i * 36 - 90) * Math.PI / 180, d = i % 2 ? r * 0.46 : r; return `${(x + d * Math.cos(a)).toFixed(1)} ${(y + d * Math.sin(a)).toFixed(1)}`; });
  return `<path d="M${x} 0V${y - r}" stroke="#a593cf" stroke-width="2"/><path d="M${points.join('L')}Z" fill="#ffe8b0"/>`;
};
const sheet = (d, fill, edge) => `<path d="${d}V1000H0Z" fill="#0b0a1c" opacity=".28" transform="translate(0 -9)"/><path d="${d}V1000H0Z" fill="${fill}"/><path d="${d}" fill="none" stroke="${edge}" stroke-width="5"/>`;
const tree = (x, y, s, fill, edge) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-7 0V-60H7V0Z" fill="#2a2145"/><path d="M0 -190C52 -168 66 -92 40 -56H-40C-66 -92 -52 -168 0 -190Z" fill="${fill}" stroke="${edge}" stroke-width="5"/></g>`;

const bush = (x, y, s, fill, edge) => `<path d="M-150 60C-168 -14 -120 -60 -74 -52 -62 -112 6 -128 42 -86 92 -104 140 -62 128 -18 160 -4 164 34 150 60Z" transform="translate(${x} ${y}) scale(${s})" fill="${fill}" stroke="${edge}" stroke-width="5"/>`;
const flower = (x, y, fill) => `<g transform="translate(${x} ${y})"><path d="M0 0C-4 -22 4 -34 0 -56M0 -18C10 -24 18 -22 22 -32M0 -12C-10 -18 -18 -16 -22 -24" fill="none" stroke="#4f9a7c" stroke-width="5" stroke-linecap="round"/><g fill="${fill}">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-12" rx="7" ry="10" transform="translate(0 -64) rotate(${a})"/>`).join('')}</g><circle cx="0" cy="-64" r="6.500" fill="#5b2f1c"/></g>`;
const toadstool = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-9 0C-12 -20 -8 -34 -8 -42H8C8 -34 12 -20 9 0Z" fill="#f6e7cd" stroke="#a48a68" stroke-width="3"/><path d="M-38 -38C-34 -72 34 -72 38 -38 20 -30 -20 -30 -38 -38Z" fill="#d8485a" stroke="#ff9aa0" stroke-width="4"/><g fill="#fff1dc"><circle cx="-15" cy="-48" r="5"/><circle cx="4" cy="-56" r="6"/><circle cx="20" cy="-45" r="4.500"/></g></g>`;
const tuft = (x, y) => `<path d="M-20 0C-20 -18 -26 -26 -32 -34M-8 0C-9 -24 -8 -36 -14 -48M4 0C5 -24 8 -32 12 -46M16 0C18 -14 24 -24 30 -30" transform="translate(${x} ${y})" fill="none" stroke="#3f8a77" stroke-width="5" stroke-linecap="round"/>`;

export const SCENE_SVG = `<svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="hv-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#181538"/><stop offset=".3" stop-color="#3a2b66"/><stop offset=".46" stop-color="#8b4a7c"/><stop offset=".58" stop-color="#f0a56c"/></linearGradient></defs>`
  + '<rect width="1600" height="1000" fill="url(#hv-sky)"/>'
  + '<g fill="#ffdf9e"><circle cx="800" cy="430" r="300" opacity=".12"/><circle cx="800" cy="430" r="236" opacity=".22"/><circle cx="800" cy="430" r="176" opacity=".95"/></g>'
  + '<g fill="#efe3ff" opacity=".55">' + [[520, 190, 3], [604, 132, 2.5], [668, 206, 2], [742, 112, 2.5], [852, 150, 3], [934, 210, 2], [1002, 126, 2.5], [1086, 186, 3], [330, 262, 2.5], [1290, 250, 2.5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('') + '</g>'
  + [[60, 170, 17], [176, 96, 12], [300, 190, 14], [398, 118, 11], [1204, 124, 12], [1312, 186, 16], [1432, 100, 13], [1546, 176, 17]].map((s) => star(...s)).join('')
  + sheet('M0 520C180 452 360 520 540 486S860 540 1060 476S1430 512 1600 448', '#5d4286', '#8566ad')
  + sheet('M0 590C240 540 420 600 700 566S1260 600 1600 540', '#3b3d78', '#6266a8')
  + tree(330, 640, 0.8, '#2f6a6c', '#4f9a92') + tree(1276, 636, 0.9, '#2f6a6c', '#4f9a92') + tree(438, 650, 0.55, '#37777a', '#5aa79c') + tree(1170, 646, 0.6, '#37777a', '#5aa79c')
  + sheet('M0 660C320 618 620 640 800 644S1300 616 1600 664', '#21514f', '#4b9080')
  + bush(150, 800, 1.15, '#1c4a49', '#3d7a72') + bush(1462, 800, 1.2, '#1c4a49', '#3d7a72') + bush(420, 808, 0.7, '#1f504d', '#458579') + bush(1190, 806, 0.75, '#1f504d', '#458579')
  + sheet('M0 850C420 800 1180 800 1600 850', '#173b3c', '#35706a')
  + [[96, 850, '#ff8f7a'], [250, 842, '#ffd15c'], [356, 850, '#d8b4ff'], [560, 836, '#ffd15c'], [1034, 836, '#ff8f7a'], [1250, 846, '#d8b4ff'], [1378, 838, '#ffd15c'], [1518, 852, '#ff8f7a']].map(([x, y, c]) => flower(x, y, c)).join('')
  + toadstool(306, 868, 1) + toadstool(1322, 872, 1.15) + toadstool(1376, 884, 0.75) + tuft(180, 878) + tuft(470, 860) + tuft(1130, 862) + tuft(1450, 880)
  + '</svg>';
