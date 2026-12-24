// Voidling → Singulurk

/**
 * Draws shapes that belong together: first all of them with a thick line, which leaves the outer contour, then each one with a thin inner line.
 * A shape is [id, path, fill, shading clipped inside it]. An open path leaves the joint without a line.
 */
const draw = (u, ...shapes) => `<g stroke-width="7">${shapes.map(([id]) => `<use href="#${u}-${id}"/>`).join('')}</g>${shapes.map(([id, d, fill, shade]) => (shade
  ? `<clipPath id="${u}-${id}c"><path id="${u}-${id}" d="${d}"/></clipPath><use href="#${u}-${id}" fill="${fill}"/><g clip-path="url(#${u}-${id}c)" stroke="none">${shade}</g><use href="#${u}-${id}" fill="none"/>`
  : `<path id="${u}-${id}" d="${d}" fill="${fill}"/>`)).join('')}`;

const eye = (x, y, sx, sy, turn, iris, light) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${sx} ${sy})"><path d="M-11 3C-12-8-7-14 1-14C8-14 12-7 11 3C10 11 6 14 0 14C-6 14-10 11-11 3Z" fill="#fff" stroke-width="2.5"/><g stroke="none"><ellipse cx="1.5" cy="1" rx="8.5" ry="12" fill="${iris}"/><ellipse cx="1.5" cy="6" rx="6" ry="6" fill="${light}"/><ellipse cx="2" cy="-.5" rx="5" ry="8" fill="#150c33"/><ellipse cx="-2.5" cy="-5.5" rx="3.8" ry="4.6" fill="#fff"/><circle cx="5.5" cy="6.5" r="2" fill="#fff"/></g><path d="M-13 1C-13-9-7-15.5 1-15.5C8-15.5 12-9 12.5-3" fill="none" stroke-width="4.5"/></g>`;

export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="${u}-glow"><stop offset=".45" stop-color="#ff9a5c" stop-opacity=".85"/><stop offset="1" stop-color="#ff5fa8" stop-opacity="0"/></radialGradient>
<linearGradient id="${u}-disc"><stop offset="0" stop-color="#ff5fa8"/><stop offset=".25" stop-color="#ffb84a"/><stop offset=".5" stop-color="#fffbe0"/><stop offset=".75" stop-color="#ffc85c"/><stop offset="1" stop-color="#ff5fa8"/></linearGradient>
</defs>
<g transform="translate(9 18) scale(.92)" fill="#170f2e" stroke="#170f2e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:128px 178px">
<path d="M82 62C76 58 78 50 84 45C90 51 90 60 82 62ZM126 42C120 38 121 29 127 24C133 30 133 40 126 42Z" fill="#8f76f5"/>
<path d="M30 118L36 110L46 111L51 120L45 128L34 127Z" fill="#a79dd0"/><path d="M45 128L51 120L46 111L43 120Z" fill="#6a5f9a" stroke="none"/><path d="M208 92L215 86L222 92L219 101L210 101Z" fill="#a79dd0"/><path d="M219 101L222 92L215 86L215 94Z" fill="#6a5f9a" stroke="none"/>
</g>
<g data-part="body" style="transform-origin:124px 222px">
<g data-part="arm" style="transform-origin:188px 158px">
${draw(u, ['fa', 'M186 146C194 142 200 134 204 128C210 122 220 126 219 136C216 150 204 164 188 170', '#4a37a4', '<path d="M188 162C204 154 214 142 214 124L226 130L206 172H188Z" fill="#2f2178"/>'])}
</g>
${draw(u, ['b', 'M38 214C32 205 44 198 56 200C70 200 74 186 73 168C72 138 82 112 102 98C96 90 88 84 76 84C88 74 106 74 118 84C118 72 112 60 98 54C122 50 142 62 147 82C152 75 152 68 149 58C162 66 169 78 169 93C187 107 197 128 195 152C194 168 187 180 186 190C188 199 204 198 208 208C210 218 198 222 180 223C140 225 90 225 60 223C48 222 42 220 38 214Z', '#5f49c8',
    '<path d="M172 70C182 110 184 150 160 176C130 204 80 206 34 206V226H210V70Z" fill="#3a2a90"/><path d="M84 142C87 128 95 118 106 110" stroke="#a890fb" stroke-width="7" fill="none"/><path d="M110 66C122 68 130 74 135 82M54 208C62 208 70 205 76 200" stroke="#a890fb" stroke-width="5.5" fill="none"/><path d="M174 184l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5zM84 208l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5zM184 158l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="#d9c8ff"/><circle cx="168" cy="210" r="1.8" fill="#d9c8ff"/><circle cx="110" cy="216" r="1.5" fill="#d9c8ff"/><circle cx="188" cy="208" r="1.5" fill="#d9c8ff"/>'])}
<circle cx="128" cy="184" r="38" fill="url(#${u}-glow)" stroke="none"/>
<path transform="translate(128 184) rotate(-16)" d="M-42 0C-42-16 42-16 42 0C34-9-34-9-42 0Z" fill="#ff8a7a" stroke="none"/><circle cx="128" cy="184" r="18" fill="#0b0620" stroke="#ffb84a" stroke-width="6"/><circle cx="128" cy="184" r="17.5" fill="none" stroke="#fff6cf" stroke-width="2.5"/>
<path transform="translate(128 184) rotate(-16)" d="M-42 0C-42 19 42 19 42 0C34 10-34 10-42 0Z" fill="url(#${u}-disc)" stroke="none"/>
<g data-part="head" style="transform-origin:148px 150px">
<path d="M140 143C149 148 163 147 173 139C173 152 165 158 156 157C147 156 141 151 140 143Z" fill="#8f2464"/><path d="M149 152C153 148 162 148 166 152C162 156 153 157 149 152Z" fill="#ff7fb8" stroke="none"/><path d="M144 145L149 152L153 146.5Z" fill="#fff" stroke="none"/>
<g data-part="eyes" style="transform-origin:150px 122px">${eye(129, 124, 1.25, 1.2, 9, '#f0962e', '#ffe07a')}${eye(176, 118, .97, 1.08, -9, '#f0962e', '#ffe07a')}</g>
</g>
<g data-part="arm" style="transform-origin:80px 160px">
${draw(u, ['na', 'M84 150C74 148 66 142 60 134C54 126 42 130 43 141C46 156 60 170 80 174', '#5f49c8', '<path d="M42 144C52 160 66 169 82 174V178H42Z" fill="#4a37a4"/>'])}
</g>
</g>
</g>
</svg>`,
  evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="${u}-hole"><stop offset=".3" stop-color="#05020f"/><stop offset=".75" stop-color="#2c0f5e"/><stop offset="1" stop-color="#a12fa0"/></radialGradient>
<radialGradient id="${u}-glow"><stop offset=".55" stop-color="#ff9a5c" stop-opacity=".95"/><stop offset="1" stop-color="#ff5fa8" stop-opacity="0"/></radialGradient>
<linearGradient id="${u}-disc"><stop offset="0" stop-color="#ff5fa8"/><stop offset=".25" stop-color="#ffb84a"/><stop offset=".5" stop-color="#fffbe0"/><stop offset=".75" stop-color="#ffc85c"/><stop offset="1" stop-color="#ff5fa8"/></linearGradient>
<path id="${u}-sw" d="M2-42C26-40 40-22 38 6C32-12 20-24 2-26C-12-26-20-16-20-6C-26-24-18-42 2-42Z"/>
<g id="${u}-ro"><path d="M-13 1L-8-9L3-12L12-5L13 5L4 12L-8 10Z" fill="#b3a9da"/><path d="M-8 10L-3 4L6 4L13 5L4 12ZM12-5L6 4L13 5Z" fill="#6a5f9a" stroke="none"/><path d="M-5-4C-3-6 0-6 1-4" fill="none" stroke-width="2.5"/></g>
</defs>
<g fill="#170f2e" stroke="#170f2e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:134px 140px">
<use href="#${u}-ro" transform="translate(216 38) rotate(40) scale(.9)"/><use href="#${u}-ro" transform="translate(24 62) scale(.75)"/>
</g>
<g data-part="arm" style="transform-origin:200px 104px">
${draw(u, ['fa', 'M190 86C212 78 228 96 232 120C236 142 234 162 228 176C234 188 238 200 236 214C230 208 228 202 225 198C226 208 224 216 218 222C214 214 212 206 211 198C208 208 204 214 197 218C196 208 198 200 200 194C194 198 188 200 182 200C186 188 196 180 206 174C208 156 204 140 190 130', '#3a2990', '<path d="M188 128C206 138 210 156 207 174C196 180 187 188 180 202" stroke="#d65aa8" stroke-width="6" fill="none"/><path d="M176 200H240V226H176Z" fill="#b39cff"/>'])}
</g>
<g data-part="body" style="transform-origin:134px 222px">
${draw(u, ['b', 'M70 223C84 214 94 204 92 188C78 170 72 150 72 132C60 120 52 104 58 88C64 72 78 62 92 58C84 46 66 36 44 36C66 22 96 26 112 40C110 24 100 12 84 5C114 2 138 14 148 34C152 24 150 14 144 5C166 12 180 30 182 50C190 46 194 38 194 28C206 40 208 60 200 74C212 84 214 100 208 114C204 140 192 168 176 186C174 202 186 214 206 222C184 226 168 222 158 214C154 220 146 226 136 227C130 224 126 218 124 212C116 222 92 228 70 223Z', '#4d39b0',
    `<path d="M176 30C196 90 190 150 160 190C140 206 110 204 70 210V228H214V30Z" fill="#2b1d70"/><circle cx="134" cy="138" r="72" fill="url(#${u}-glow)"/><path d="M66 100C66 86 78 74 96 68M62 38C78 34 94 38 106 48M106 12C120 16 132 24 140 36" stroke="#a890fb" stroke-width="6" fill="none"/><path d="M106 200l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5zM168 24l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5zM164 200l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1zM156 48l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="#d9c8ff"/>`])}
<path transform="translate(134 142) rotate(-14)" d="M-88 0C-88-32 88-32 88 0C70-19-70-19-88 0Z" fill="#ff8a7a" stroke="none"/>
<ellipse cx="134" cy="138" rx="44" ry="46" fill="url(#${u}-hole)" stroke="#ffb84a" stroke-width="8"/>
<g transform="translate(134 138)" stroke="none" fill="#c04ad0"><use href="#${u}-sw"/><use href="#${u}-sw" transform="rotate(120)" fill="#ff7fa8"/><use href="#${u}-sw" transform="rotate(240)" fill="#8a45e0"/><circle r="20" fill="#05020f"/></g>
<path d="M102 104C106 112 112 120 120 126C122 116 122 106 120 95ZM148 94C146 104 148 114 152 122C158 116 161 108 161 97ZM112 178C113 170 117 164 122 158C126 164 129 172 129 182ZM142 182C142 174 146 166 151 160C156 166 158 170 158 177Z" fill="#efe6ff"/>
<ellipse cx="134" cy="138" rx="44" ry="46" fill="none" stroke="#ffb84a" stroke-width="8"/><ellipse cx="134" cy="138" rx="43" ry="45" fill="none" stroke="#fff6cf" stroke-width="3"/>
<g data-part="head" style="transform-origin:140px 90px">
<g data-part="eyes" style="transform-origin:148px 70px"><path d="M108 56L144 75C138 90 114 84 108 56Z" fill="#ffd95a"/><ellipse cx="128" cy="74" rx="3" ry="6.5" stroke="none"/><path d="M103 53L148 77" stroke-width="6"/><path d="M190 52L163 73C169 86 186 80 190 52Z" fill="#ffd95a"/><ellipse cx="176" cy="72" rx="2.5" ry="6" stroke="none"/><path d="M160 76L194 49" stroke-width="6"/></g>
</g>
<g data-part="arm" style="transform-origin:66px 100px">
${draw(u, ['na', 'M88 84C70 70 42 78 28 104C14 128 10 156 16 176C10 186 6 200 9 216C14 210 18 206 23 201C24 210 28 218 35 224C38 216 40 208 41 201C46 210 52 217 61 221C61 212 59 204 56 197C64 202 73 205 82 204C76 192 66 182 54 175C50 156 60 140 86 132C98 116 98 96 88 84Z', '#5f49c8', '<path d="M54 80C40 110 40 150 56 180L98 200V80Z" fill="#3a2990"/><path d="M88 131C60 138 48 156 54 178" stroke="#ff7fa8" stroke-width="7" fill="none"/><path d="M4 202H90V226H4Z" fill="#d9c8ff"/><path d="M22 160C20 140 26 118 38 104" stroke="#a890fb" stroke-width="6" fill="none"/>'])}
</g>
</g>
<g data-part="fx" style="transform-origin:134px 140px">
<path transform="translate(134 142) rotate(-14)" d="M-88 0C-88 38 88 38 88 0C70 21-70 21-88 0Z" fill="url(#${u}-disc)" stroke="none"/>
<use href="#${u}-ro" transform="translate(204 146)"/><use href="#${u}-ro" transform="translate(68 184) rotate(60) scale(.8)"/>
</g>
</g>
</svg>`,
};
