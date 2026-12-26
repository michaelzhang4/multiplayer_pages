// The four animals of a caravan, one for each seat, told apart by their outline: camel, elephant, yak, tortoise. They look to the right.
// Box: 200 x 116. The load of ten spices stands on their back, from 6,0 to 156,60. It is not part of the drawing: the page puts it there.
// The saddle cloth is in the player's colour (--c), and every order they deliver sews another gold star on it.
const INK = '#16122b';
export const ANIMALS = ['camel', 'elephant', 'yak', 'tortoise'];

const eye = (x, y, r = 3.4) => `<g class="cv-eye"><circle cx="${x}" cy="${y}" r="${r}" fill="${INK}" stroke="none"/><circle cx="${x + r * 0.32}" cy="${y - r * 0.35}" r="${r * 0.36}" fill="#fff" stroke="none"/></g>`;
const leg = (x, w, top, fill, foot = 113) => `<path d="M${x} ${top}V${foot - 3}q0 3 3 3h${w - 6}q3 0 3-3V${top}" fill="${fill}"/>`;

/** Each: what stands behind the load, the body with its legs, and the head. */
const DRAWN = {
  camel: () => {
    const fur = '#e0ab68', dark = '#bd8347', light = '#f4d09a';
    return {
      back: `${leg(26, 12, 88, dark)}${leg(120, 12, 88, dark)}<path d="M6 74C-2 80-1 92 3 100" fill="none" stroke-width="7"/><path d="M6 74C-2 80-1 92 3 100" fill="none" stroke="${dark}" stroke-width="2.500"/>`,
      body: `<path d="M4 78C2 66 3 40 11 40 19 40 20 58 26 62H136C142 58 142 36 151 36 160 36 160 54 161 66 164 76 170 72 171 60L172 40C172 30 178 24 186 24 194 24 200 29 200 36 200 42 195 44 189 44 187 44 186 46 186 50L185 74C184 92 166 100 148 99H30C14 99 5 92 4 78Z" fill="${fur}"/>${leg(12, 13, 90, fur)}${leg(134, 13, 90, fur)}<path d="M13.500 95h10M135.500 95h10" stroke="${fur}" stroke-width="6"/>`,
      head: `<path d="M176 27C172 22 173 17 178 16 180 19 181 22 180 25" fill="${fur}"/><path d="M187 43.500C196 45 200 42 200 36 200 32 197 29 193 29 190 34 187 38 187 43.500Z" fill="${light}"/><path d="M196 40.500q-3 1.500-6 .500" fill="none" stroke-width="1.800"/><path d="M196.500 34.500v.100" stroke-width="2.600"/>${eye(184.500, 32.500, 2.900)}<path d="M180.600 29.600q3.500-3 7.500-.800" fill="none" stroke-width="2"/>`,
    };
  },
  elephant: () => {
    const skin = '#8f9ccf', dark = '#6470a8', pink = '#c9a3cf', light = '#b7c1e8';
    return {
      back: `${leg(34, 20, 86, dark)}${leg(110, 20, 86, dark)}<path d="M7 70C-1 76 0 88 2 96" fill="none" stroke-width="7"/><path d="M7 70C-1 76 0 88 2 96" fill="none" stroke="${skin}" stroke-width="2.500"/>`,
      body: `<path d="M4 80C4 66 12 60 26 60H140C156 60 162 72 160 84 158 96 146 100 134 100H28C12 100 4 94 4 80Z" fill="${skin}"/>${leg(10, 22, 86, skin)}${leg(130, 22, 86, skin)}<path d="M12 92h18M132 92h18" stroke="${skin}" stroke-width="7"/><path d="M14 110v-3M20 110v-3M136 110v-3M142 110v-3" stroke="${light}" stroke-width="2.400"/>`,
      head: `<path d="M158 36C174 26 192 36 193 54 194 68 190 76 190 84 190 90 193 92 197 90" fill="none" stroke-width="17"/><path d="M158 36C174 26 192 36 193 54 194 68 190 76 190 84 190 90 193 92 197 90" fill="none" stroke="${skin}" stroke-width="11"/><path d="M150 52C150 38 160 29 173 30 186 31 195 41 194 56 193 70 184 78 172 78 159 78 150 68 150 52Z" fill="${skin}"/><path d="M183 71.500q3 9 11 8.500 1-6-5-11.500Z" fill="#fff6dd"/><path d="M168 37C158 28 143 32 141 47 139 62 147 76 157 76 166 76 171 64 171 53 171 46 171 41 168 37Z" fill="${skin}"/><path d="M163.500 44C157 39 149 42 148 51 147 61 152 69 157.500 69 163 69 165.500 60 165.500 53 165.500 49 165 46 163.500 44Z" fill="${pink}" stroke="none"/>${eye(180.500, 50, 3.300)}<path d="M176.500 43.500q4-3 8 0" fill="none" stroke-width="2"/>`,
    };
  },
  yak: () => {
    const fur = '#7b5470', dark = '#553a55', light = '#e9cfc0', horn = '#ffe9c4';
    return {
      back: `<path d="M10 62C-4 62-3 84 2 98 6 94 12 92 14 84Z" fill="${dark}"/>${leg(24, 15, 90, dark)}${leg(116, 15, 90, dark)}`,
      body: `<path d="M5 78C5 64 14 58 28 59H132C142 44 160 46 166 60 170 72 168 86 160 96L153 91 147 102 138 92 130 103 121 92 112 103 103 92 94 103 85 92 76 103 67 92 58 103 49 92 40 103 31 92 22 102 14 92C8 90 5 86 5 78Z" fill="${fur}"/>${leg(14, 14, 96, light)}${leg(134, 14, 96, light)}`,
      head: `<path d="M158 58C150 50 146 40 150 30 154 38 160 44 170 47" fill="${horn}"/><path d="M184 50C194 46 199 38 197 28 191 35 184 40 174 44" fill="${horn}"/><path d="M155 62C155 50 164 43 175 43 187 43 194 51 195 62 196 74 197 78 196 84 195 91 188 93 180 93 170 93 164 88 161 80 158 74 155 70 155 62Z" fill="${fur}"/><path d="M157 60C151 58 146 61 146 66 152 69 157 68 160 65Z" fill="${dark}"/><path d="M196 74C199 80 198 93 183 93 172 93 168 86 170 79 173 72 190 68 196 74Z" fill="${light}"/><path d="M181 83v.200M191 81.500v.200" stroke-width="3.400"/><path d="M160 47C166 40 182 39 189 47L185 58 180 51 175 60 170 51 164 58Z" fill="${dark}"/>${eye(172.500, 66, 3.200)}${eye(189, 65, 3)}`,
    };
  },
  tortoise: () => {
    const shell = '#3f9d86', plate = '#6cc7a4', skin = '#b8d984', dark = '#86ad5c';
    return {
      back: `<path d="M8 92C0 92-3 97-3 102 3 103 9 101 14 98Z" fill="${dark}"/>${leg(34, 22, 92, dark)}${leg(108, 22, 92, dark)}`,
      body: `${leg(12, 24, 92, skin)}${leg(126, 24, 92, skin)}<path d="M4 90C4 68 18 59 36 59H126C144 59 158 68 158 90Z" fill="${shell}"/><path d="M1 90C1 86 4 84 8 84H154C158 84 161 86 161 90 161 95 157 98 152 98H10C5 98 1 95 1 90Z" fill="${plate}"/><path d="M17 111v-3M24 111v-3M131 111v-3M138 111v-3" stroke="${dark}" stroke-width="2.400"/>`,
      head: `<path d="M150 88C158 90 163 84 166 74 168 58 175 48 185 48 195 48 200 55 200 63 200 72 194 77 186 78 181 88 172 98 158 98Z" fill="${skin}"/><path d="M196 68.500C193 72 188 72.500 184 70.500" fill="none" stroke-width="2"/><path d="M196.500 59v.100" stroke-width="2.400"/>${eye(186, 60, 3.500)}<path d="M181.500 54.500q4.500-3.500 9 0" fill="none" stroke-width="2"/><circle cx="183" cy="67" r="0" />`,
    };
  },
};

const STAR = 'M0-6.600 1.900-2.200 6.600-1.700 3.100 1.500 4.100 6.200 0 3.700-4.100 6.200-3.100 1.500-6.600-1.700-1.900-2.200Z';

/** One star by itself: the sign for a delivered order. */
export const STARRED = `<svg viewBox="-9 -9 18 18" aria-hidden="true"><path d="${STAR}" fill="#ffc83d" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></svg>`;

/** The saddle cloth with a place for every order that is needed. The tassels hang below it. */
function cloth(goal, done) {
  const n = Math.max(1, Math.min(6, goal)), many = Math.max(0, Math.min(8, done)), step = Math.min(20, 112 / Math.max(n, many)), left = 81 - ((Math.max(n, many) - 1) * step) / 2;
  const tassels = Array.from({ length: 9 }, (_, i) => `<path d="M${29 + i * 13} 86v6" stroke="${INK}" stroke-width="6.500"/><path d="M${29 + i * 13} 86v6" stroke="var(--c)" stroke-width="3"/>`).join('');
  return `<g class="cv-cloth">${tassels}<path d="M21 63H141V83Q141 87 137 87H25Q21 87 21 83Z" fill="var(--c)"/><path d="M27 63v24M135 63v24" stroke="${INK}" stroke-opacity=".35" stroke-width="2"/>${
    Array.from({ length: Math.max(n, many) }, (_, i) => `<path transform="translate(${left + i * step} 75)${step < 16 ? 'scale(.85)' : ''}" d="${STAR}" class="${i < many ? 'cv-star is-sewn' : 'cv-star'}" fill="${i < many ? '#ffe07a' : INK}" fill-opacity="${i < many ? 1 : 0.32}" stroke="${INK}" stroke-width="${i < many ? 1.8 : 0}"/>`).join('')
  }</g>`;
}

/** @param {number} kind  0 to 3 */
export function animalSVG(kind, { goal = 5, done = 0, plain = false } = {}) {
  const name = ANIMALS[kind] ?? ANIMALS[0], { back, body, head } = DRAWN[name]();
  return `<svg class="cv-animal is-${name}" viewBox="-6 0 212 116" aria-hidden="true"><g fill="none" stroke="${INK}" stroke-width="2.800" stroke-linejoin="round" stroke-linecap="round">${back}${body}${plain ? '' : cloth(goal, done)}<g class="cv-head">${head}</g></g></svg>`;
}
