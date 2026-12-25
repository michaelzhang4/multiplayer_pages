// Eggs. The shell says which type sleeps inside: by its colours, by its pattern, and by what grows on top of it, so that nobody has to rely on colour.

const SHELL = 'M120 50C154 50 188 104 188 154C188 198 157 222 120 222C83 222 52 198 52 154C52 104 86 50 120 50Z';
/** Where it breaks. */
const BREAK = 'L56 128L76 142L94 122L112 144L131 121L149 143L167 123L184 136';

const LOOKS = {
  fire: {
    ink: '#2a0818', shell: '#ffd08a', shade: '#f0923f',
    pattern: '<path d="M40 232V168C52 176 58 160 62 142C74 154 78 166 84 172C92 160 92 146 102 130C112 146 114 160 122 168C130 156 134 146 142 134C150 150 152 164 160 170C168 160 172 150 178 144C182 156 190 166 200 166V232Z" fill="#ff6a3a"/><path d="M40 232V200C56 204 62 194 68 184C78 194 82 202 92 204C100 196 104 188 110 180C118 192 124 200 134 202C142 196 148 188 154 182C162 194 176 204 200 200V232Z" fill="#c4283c"/><g fill="#ff6a3a"><circle cx="96" cy="96" r="7"/><circle cx="146" cy="88" r="5"/><circle cx="124" cy="112" r="4"/></g>',
    top: ['M121 58C102 54 95 36 106 23C109 32 114 35 118 32C113 17 122 6 131 0C134 14 148 22 146 40C145 51 135 60 121 58Z', '#ff6a3a', '<path d="M122 55C111 52 109 41 116 33C119 39 122 39 124 36C124 29 127 25 130 22C132 31 138 34 137 43C136 50 130 56 122 55Z" fill="#ffe27a"/>'],
  },
  water: {
    ink: '#0a1236', shell: '#bfeeff', shade: '#6db7f2',
    pattern: '<path d="M40 150C56 136 70 136 84 150S112 164 126 150S154 136 168 150S190 158 200 152V232H40Z" fill="#3f9dff"/><path d="M40 186C56 172 70 172 84 186S112 200 126 186S154 172 168 186S190 194 200 188V232H40Z" fill="#2453c9"/><path d="M52 145C62 138 74 138 84 150S112 164 126 150S154 136 168 150S182 157 190 155" fill="none" stroke="#f4fcff" stroke-width="6" stroke-linecap="round"/><g fill="#fff"><circle cx="98" cy="112" r="7"/><circle cx="142" cy="98" r="5"/><circle cx="118" cy="88" r="4"/></g>',
    top: ['M92 62C86 34 106 10 136 12C156 14 162 32 150 40C143 45 135 40 137 32C126 32 122 44 128 58Z', '#3f9dff', '<path d="M106 18C120 8 150 10 156 26C159 36 150 44 142 41C150 36 146 24 134 24C120 24 110 34 108 48C100 40 98 26 106 18Z" fill="#f4fcff"/>'],
  },
  leaf: {
    ink: '#08201c', shell: '#dcf7a8', shade: '#8fcf6a',
    pattern: '<g fill="#4fc562"><path d="M52 186C74 150 104 160 116 196C92 212 66 208 52 186Z"/><path d="M126 206C130 168 160 154 190 170C186 204 156 218 126 206Z"/><path d="M84 124C82 100 98 86 118 90C120 112 104 128 84 124Z"/><path d="M140 128C138 106 150 96 168 104C168 122 156 132 140 128Z"/></g><path d="M58 186C76 182 96 184 116 196M126 206C146 190 166 178 190 170M84 124C96 114 106 104 118 90M140 128C148 118 156 110 168 104" fill="none" stroke="#1d7f58" stroke-width="4" stroke-linecap="round"/>',
    top: ['M118 56C119 48 118 42 117 38C100 44 84 36 80 18C98 12 112 20 119 32C124 14 140 4 160 10C160 30 144 42 125 39C125 44 125 50 126 56Z', '#4fc562', '<path d="M88 22C100 24 110 30 118 37M152 15C140 20 130 28 124 37" fill="none" stroke="#1d7f58" stroke-width="4" stroke-linecap="round"/>'],
  },
  spark: {
    ink: '#1f0f3a', shell: '#fff3b0', shade: '#f3b63a',
    pattern: '<path d="M40 138L70 156L92 130L116 160L140 130L164 158L200 134V166L164 190L140 162L116 192L92 162L70 188L40 170Z" fill="#ffb02e" stroke="#7a3fb8" stroke-width="5" stroke-linejoin="round"/><g fill="#7a3fb8"><path d="M100 84L88 104H98L92 120L112 98H101L108 84Z"/><path d="M146 92L138 106H146L142 118L156 102H148L153 92Z"/></g>',
    top: ['M134 -2L100 32H116L106 58H130L150 22H132L146 -2Z', '#ffd23f', '<path d="M132 6L112 28H124L116 50" fill="none" stroke="#fffbe0" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>'],
  },
  stone: {
    ink: '#171428', shell: '#d9cdbd', shade: '#9c9099',
    pattern: '<path d="M40 176L74 158L104 180L136 156L168 178L200 160V232H40Z" fill="#8d8290"/><path d="M40 176L74 158L104 180L136 156L168 178L200 160M104 180L98 224M168 178L160 222M74 158L66 122L92 104M136 156L146 118L128 96M146 118L178 124" fill="none" stroke="#4b4768" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><g fill="#7fe6dc" stroke="#4b4768" stroke-width="4" stroke-linejoin="round"><path d="M112 126L122 112L132 126L122 142Z"/><path d="M76 196L84 184L92 196L84 208Z"/></g>',
    top: ['M90 60L84 32L98 14L112 30L118 4L136 -4L146 18L142 34L156 30L160 48L150 60Z', '#7fe6dc', '<path d="M98 14L104 56M118 4L124 56M136 -4L134 54M156 30L144 56" fill="none" stroke="#3fa9b4" stroke-width="4" stroke-linecap="round"/><path d="M91 32L97 24M124 12L131 7" stroke="#e9fffb" stroke-width="5" stroke-linecap="round"/>'],
  },
  sky: {
    ink: '#132a5c', shell: '#f4fbff', shade: '#a6c9ee',
    pattern: '<g fill="#a9dcff"><path d="M46 176C44 160 62 152 72 160C76 146 100 146 104 162C118 158 126 172 118 182C100 192 62 194 46 176Z"/><path d="M132 206C128 192 142 182 152 188C158 174 182 178 184 194C196 196 196 212 184 216H146C138 216 134 212 132 206Z"/><path d="M130 122C128 110 142 104 150 110C154 98 174 100 176 114C186 116 186 128 176 130H140C134 130 131 127 130 122Z"/></g><path d="M78 122C88 112 100 112 104 120C106 128 96 130 96 122M92 96C104 84 120 86 122 96C122 104 112 104 112 98" fill="none" stroke="#6c9be0" stroke-width="5" stroke-linecap="round"/>',
    top: ['M88 60C74 54 76 36 90 34C90 16 112 8 122 20C132 4 158 10 156 30C170 34 168 54 154 60Z', '#ffffff', '<path d="M88 60C78 56 78 46 82 42C96 54 130 50 146 34C150 42 162 46 160 54L154 60Z" fill="#c9e4ff"/>'],
  },
  dark: {
    ink: '#0b0526', shell: '#8a63ea', shade: '#4a2fb0',
    pattern: '<path d="M40 232V186C70 164 100 200 130 182S180 168 200 180V232Z" fill="#2b1d70"/><g fill="#fff2c4"><path d="M92 104C94 116 98 120 110 122C98 124 94 128 92 140C90 128 86 124 74 122C86 120 90 116 92 104Z"/><path d="M148 134C149 143 152 146 161 147C152 148 149 151 148 160C147 151 144 148 135 147C144 146 147 143 148 134Z"/><path d="M134 82C135 88 137 90 143 91C137 92 135 94 134 100C133 94 131 92 125 91C131 90 133 88 134 82Z"/><circle cx="108" cy="168" r="4"/><circle cx="168" cy="110" r="4"/><circle cx="82" cy="196" r="5"/><circle cx="142" cy="202" r="4"/></g>',
    top: ['M122 60C94 54 82 26 100 0C102 26 124 40 152 28C154 46 142 62 122 60Z', '#fff2c4', '<path d="M100 16C104 36 124 46 146 38C142 50 134 58 122 57C104 53 96 36 100 16Z" fill="#e2b35c"/>'],
  },
};

/**
 * The egg of a type, standing where a pet would stand. `u` keeps the ids inside apart. With `broken` it comes in two pieces, `cup` and `lid`,
 * each a group with that data-part.
 */
export function eggSVG(type, u, broken = false) {
  const { ink, shell, shade, pattern, top: [d, fill, inside] } = LOOKS[type] ?? LOOKS.sky;
  const egg = `<path d="${SHELL}" fill="${shell}"/><g clip-path="url(#${u}-shell)">${pattern}<path d="M176 80C196 150 178 214 104 218L120 236H200V70Z" fill="${shade}" opacity=".55"/><path d="M78 118C82 96 92 80 104 72" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="10" stroke-linecap="round"/></g><path d="${SHELL}" fill="none" stroke="${ink}" stroke-width="7"/>`;
  const crown = `<path d="${d}" fill="${fill}" stroke="${ink}" stroke-width="7" stroke-linejoin="round"/>${inside}`;
  const half = (part, box) => `<g data-part="${part}" style="transform-origin:120px ${part === 'lid' ? 134 : 222}px"><g clip-path="url(#${u}-${part})">${part === 'lid' ? crown : ''}${egg}</g><path d="M${box}" fill="none" stroke="${ink}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/></g>`;
  return `<svg viewBox="0 0 240 240" aria-hidden="true"><defs><clipPath id="${u}-shell"><path d="${SHELL}"/></clipPath>${broken ? `<clipPath id="${u}-lid"><path d="M-10 -10H250V130${BREAK.split('L').slice(1).reverse().map((p) => `L${p}`).join('')}L-10 130Z"/></clipPath><clipPath id="${u}-cup"><path d="M-10 250V130${BREAK}L250 130V250Z"/></clipPath>` : ''}</defs>${broken ? half('cup', BREAK.slice(1)) + half('lid', BREAK.slice(1)) : `${crown}${egg}`}</svg>`;
}
/** The line where it breaks, for whoever wants to show the first crack in a whole one. */
export const CRACK = `M${BREAK.slice(1)}`;
