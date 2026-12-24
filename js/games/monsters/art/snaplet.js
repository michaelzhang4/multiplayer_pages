// Snaplet → Hydrapetal

/**
 * Draws shapes that belong together: first all of them with a thick line, which leaves the outer contour, then each one with a thin inner line.
 * A shape is [id, path, fill, shading clipped inside it]. An open path leaves the joint without a line.
 */
const draw = (u, ...shapes) => `<g stroke-width="7">${shapes.map(([id]) => `<use href="#${u}-${id}"/>`).join('')}</g>${shapes.map(([id, d, fill, shade]) => (shade
  ? `<clipPath id="${u}-${id}c"><path id="${u}-${id}" d="${d}"/></clipPath><use href="#${u}-${id}" fill="${fill}"/><g clip-path="url(#${u}-${id}c)" stroke="none">${shade}</g><use href="#${u}-${id}" fill="none"/>`
  : `<path id="${u}-${id}" d="${d}" fill="${fill}"/>`)).join('')}`;

const eye = (x, y, sx, sy, turn, iris, light) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${sx} ${sy})"><path d="M-11 3C-12-8-7-14 1-14C8-14 12-7 11 3C10 11 6 14 0 14C-6 14-10 11-11 3Z" fill="#fff" stroke-width="2.5"/><g stroke="none"><ellipse cx="1.5" cy="1" rx="8.5" ry="12" fill="${iris}"/><ellipse cx="1.5" cy="6" rx="6" ry="6" fill="${light}"/><ellipse cx="2" cy="-.5" rx="5" ry="8" fill="#1a1236"/><ellipse cx="-2.5" cy="-5.5" rx="3.8" ry="4.6" fill="#fff"/><circle cx="5.5" cy="6.5" r="2" fill="#fff"/></g><path d="M-13 1C-13-9-7-15.5 1-15.5C8-15.5 12-9 12.5-3" fill="none" stroke-width="4.5"/></g>`;

export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="${u}-sky" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#1c0f45"/><stop offset=".6" stop-color="#4a1f8f"/><stop offset="1" stop-color="#9a4fe0"/></linearGradient></defs>
<g transform="translate(11 18) scale(.92)" fill="#14202f" stroke="#14202f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="leg" style="transform-origin:102px 210px">
${draw(u, ['r1', 'M80 206C66 200 50 208 46 219C53 225 64 225 70 220C76 225 88 225 94 220', '#3aa06a', '<path d="M46 222C60 215 78 215 98 218V227H46Z" fill="#1c6a5a"/>'], ['r2', 'M124 206C138 200 154 208 158 219C151 225 140 225 134 220C128 225 116 225 110 220', '#3aa06a', '<path d="M108 216C128 212 146 214 160 222V227H108Z" fill="#1c6a5a"/>'])}
</g>
<g data-part="arm" style="transform-origin:112px 172px">
${draw(u, ['la', 'M106 172C120 156 152 154 170 168C178 176 180 188 172 198C166 188 156 188 146 188C130 190 116 186 108 180Z', '#3aa06a', '<path d="M106 178C130 170 156 172 178 186V200H108Z" fill="#1c6a5a"/>'])}
<path d="M120 172C136 166 154 168 166 178" fill="none" stroke="#1c6a5a"/>
</g>
<g data-part="body" style="transform-origin:102px 220px">
${draw(u, ['pt', 'M66 188C68 204 72 214 78 220C90 225 114 225 126 220C132 214 136 204 138 188Z', '#6a58c8', '<path d="M108 184C114 202 112 216 106 227H144V184Z" fill="#43358c"/><path d="M72 194C74 206 77 214 82 220" stroke="#9d90ee" stroke-width="5" fill="none"/>'],
    ['rm', 'M58 178C58 171 76 168 102 168C128 168 146 171 146 178V188C146 195 128 198 102 198C76 198 58 195 58 188Z', '#8576e0', '<path d="M56 184C82 192 122 192 148 182V201H56Z" fill="#5646ab"/>'])}
<ellipse cx="102" cy="177" rx="36" ry="5" fill="#3a2452"/>
<path d="M85 203L87 208L92 210L87 212L85 217L83 212L78 210L83 208ZM102 211L103.5 214.5L107 216L103.5 217.5L102 221L100.5 217.5L97 216L100.5 214.5ZM122 200L124 205L129 207L124 209L122 214L120 209L115 207L120 205Z" fill="#ffd9f2" stroke="none"/>
${draw(u, ['st', 'M89 179C70 162 70 136 92 116L118 128C100 142 100 160 115 179C106 182 97 182 89 179Z', '#4fbf5f', '<path d="M110 114C82 142 88 164 104 184H130V114Z" fill="#1f8566"/><path d="M80 142C78 152 81 160 85 166" stroke="#a5ea86" stroke-width="5" fill="none"/>'])}
<g data-part="head" style="transform-origin:98px 126px"><g transform="translate(9 11) rotate(-4 98 110) scale(.92)">
${draw(u, ['p1', 'M104 82C94 66 96 48 110 36C124 46 132 60 128 76Z', '#e0559f', '<path d="M110 36C108 54 112 68 122 82L140 60Z" fill="#ff86bd"/>'], ['p2', 'M94 92C74 82 66 62 70 42C90 46 108 60 112 80Z', '#ff86bd', '<path d="M70 42C78 64 88 80 102 92L80 100L60 70Z" fill="#c23f98"/>'],
    ['p3', 'M94 104C72 108 52 96 44 78C62 68 86 74 100 90Z', '#ff86bd', '<path d="M44 78C60 90 80 98 100 98V116H44Z" fill="#c23f98"/>'], ['p4', 'M96 110C86 128 66 136 48 130C52 112 72 98 92 98Z', '#e0559f', '<path d="M48 130C64 124 82 116 96 104V140H48Z" fill="#a93391"/>'],
    ['mo', 'M92 108C124 122 168 112 200 96C206 108 202 120 192 126C162 142 118 138 92 108Z', `url(#${u}-sky)`, '<path d="M146 118l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5zM176 108l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z" fill="#fff"/><circle cx="190" cy="116" r="1.5" fill="#fff"/>'])}
<path d="M121 142L130 121L141 144ZM149 146L159 122L169 142ZM176 139L184 117L193 130Z" fill="#fff6d8" stroke-width="2.5"/>
${draw(u, ['lo', 'M92 108C80 124 86 148 110 157C136 166 170 162 190 149C202 141 207 132 205 125C202 118 194 121 189 125C164 142 122 140 92 108Z', '#4fbf5f', '<path d="M82 132C108 158 172 158 210 122V168H82Z" fill="#1f8566"/><path d="M92 110C122 142 164 144 204 122" stroke="#ff9fc9" stroke-width="10" fill="none"/>'])}
<path d="M106 110L116 139L128 112ZM133 112L145 143L156 110ZM161 106L174 134L181 100ZM186 98L200 118L205 92Z" fill="#fff6d8" stroke-width="2.5"/>
${draw(u, ['up', 'M92 110C78 92 84 66 106 55C124 47 148 45 166 49C192 54 210 70 212 86C213 95 206 99 198 101C172 113 126 124 92 110Z', '#4fbf5f', '<path d="M82 98C116 114 170 98 214 62V122H82Z" fill="#1f8566"/><path d="M88 108C126 122 172 112 212 90" stroke="#ff9fc9" stroke-width="10" fill="none"/><path d="M94 88C94 81 97 74 101 69M132 53C138 52 144 52 150 53" stroke="#b9f294" stroke-width="5.5" fill="none"/>'])}
<g data-part="eyes" style="transform-origin:148px 82px">${eye(127, 83, 1.2, 1.12, 9, '#7a3fd0', '#c79bff')}${eye(177, 74, .92, 1.03, -10, '#7a3fd0', '#c79bff')}</g>
<path d="M107 63C111 58 117 56 123 57" fill="none" stroke="#1f8566" stroke-width="4"/>
</g></g>
<g data-part="arm" style="transform-origin:92px 172px">
${draw(u, ['na', 'M94 168C82 150 56 144 34 156C28 170 32 186 44 194C48 184 58 184 68 186C82 188 92 184 98 178Z', '#4fbf5f', '<path d="M96 176C74 176 54 168 32 160V198H100Z" fill="#1f8566"/>'])}
<path d="M46 164C62 166 76 170 88 172" fill="none" stroke="#1f8566"/>
</g>
</g>
</g>
</svg>`,
  evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="${u}-sky" x1="0" y1="0" x2="1" y2=".2"><stop offset="0" stop-color="#1c0f45"/><stop offset=".55" stop-color="#4a1f8f"/><stop offset="1" stop-color="#a65cf0"/></linearGradient>
<path id="${u}-pe" d="M4-6C18-22 46-20 68 0C46 18 18 20 4 6Z"/>
<g id="${u}-pg"><use href="#${u}-pe" fill="#ff7fb8"/><path d="M4 0C24-2 46 0 68 0C46 18 18 20 4 6Z" fill="#c23f98" stroke="none"/><use href="#${u}-pe" fill="none"/></g>
<g id="${u}-side">
<g stroke-width="8.5"><use href="#${u}-pe" transform="translate(0-12) rotate(-98) scale(.66)"/><use href="#${u}-pe" transform="translate(-4-12) rotate(-136) scale(.7)"/><use href="#${u}-pe" transform="translate(-4-10) rotate(-174) scale(.6)"/></g>
<use href="#${u}-pg" transform="translate(0-12) rotate(-98) scale(.66)"/><use href="#${u}-pg" transform="translate(-4-10) rotate(-174) scale(.6)"/><use href="#${u}-pg" transform="translate(-4-12) rotate(-136) scale(.7)"/>
${draw(u, ['si', 'M-2 2C14-10 30-18 52-22C44-12 42 0 50 6C34 16 14 14-2 2Z', `url(#${u}-sky)`])}
<path d="M41-22C41-14 44-6 47 0C51-8 54-16 55-24ZM25-18C26-10 28-4 31 1C35-6 37-12 38-20ZM35 14C35 6 38-1 41-6C45 0 47 6 48 12ZM19 14C20 8 22 3 25-1C28 4 31 9 32 14Z" fill="#fff6d8" stroke-width="2.5"/>
${draw(u, ['sl', 'M-2 2C-12 10-10 26 4 32C20 40 42 36 56 26C64 20 66 12 62 6C58 2 54 4 50 6C34 16 14 14-2 2Z', '#43b55c', '<path d="M-12 18C10 32 40 30 66 8V38H-12Z" fill="#17705f"/><path d="M-2 4C14 18 36 20 62 6" stroke="#ff9fc9" stroke-width="7" fill="none"/>'],
      ['su', 'M-2 2C-16-6-18-26-6-36L4-44C18-50 38-50 52-44L64-34C70-28 68-20 60-18C56-22 52-22 48-20C30-18 14-10-2 2Z', '#43b55c', '<path d="M-14-6C8-12 40-28 68-34V4H-14Z" fill="#17705f"/><path d="M-4 2C14-12 32-20 66-22" stroke="#ff9fc9" stroke-width="7" fill="none"/><path d="M-8-28C-4-34 2-39 10-42" stroke="#b9f294" stroke-width="5" fill="none"/>'])}
<path d="M11-34L38-24C34-14 18-17 11-34Z" fill="#f3e0ff" stroke-width="2.5"/><ellipse cx="28" cy="-24" rx="4.5" ry="5" fill="#8a45e0" stroke="none"/><ellipse cx="28" cy="-23" rx="1.5" ry="4" stroke="none"/><path d="M7-38L41-25" stroke-width="5.5"/>
</g>
</defs>
<g fill="#14202f" stroke="#14202f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="leg" style="transform-origin:112px 210px">
${draw(u, ['r1', 'M88 198C64 190 32 194 12 212C24 216 34 216 42 212C38 218 36 222 34 226C48 226 58 222 64 216C72 222 86 224 98 220Z', '#2f9a5c', '<path d="M12 214C40 206 70 208 100 216V228H14Z" fill="#17705f"/>'], ['r2', 'M134 200C158 194 190 200 210 217C198 220 188 219 182 215C184 220 186 224 188 227C174 226 164 222 160 216C150 222 138 224 126 220Z', '#2f9a5c', '<path d="M126 212C152 206 184 208 210 219V228H126Z" fill="#17705f"/>'])}
</g>
<g data-part="body" style="transform-origin:112px 220px">
${draw(u, ['n2', 'M80 196C78 178 68 168 52 160L64 134C92 142 104 164 108 196Z', '#2f9a5c', '<path d="M50 158C74 162 90 174 94 200H112V160L80 134Z" fill="#17705f"/>'], ['n3', 'M112 196C116 164 142 150 180 164L172 188C152 178 142 184 140 198Z', '#2f9a5c', '<path d="M124 198C130 176 150 168 180 178V200H120Z" fill="#17705f"/>'])}
<g data-part="head" style="transform-origin:58px 146px"><use href="#${u}-side" transform="translate(61 146) scale(-.81 .81) rotate(-10)"/></g>
<g data-part="head" style="transform-origin:174px 174px"><use href="#${u}-side" transform="translate(174 174) rotate(5) scale(.86)"/></g>
${draw(u, ['n1', 'M96 196C80 170 82 132 108 94L138 102C120 130 122 162 142 196Z', '#43b55c', '<path d="M126 90C104 128 104 166 120 200H146V90Z" fill="#17705f"/><path d="M95 142C91 154 92 166 97 178" stroke="#b9f294" stroke-width="5" fill="none"/>'])}
${draw(u, ['pt', 'M70 184L80 174L90 188L102 174L116 190L130 176L140 186L152 172L158 186C156 202 152 214 146 221C128 226 100 226 82 221C76 212 72 200 70 184Z', '#6a58c8', '<path d="M128 176C134 200 132 216 124 226H160V170Z" fill="#43358c"/><path d="M77 192C79 204 82 213 86 220" stroke="#9d90ee" stroke-width="5" fill="none"/>'])}
<path d="M94 198L96.5 204L102.5 206.5L96.5 209L94 215L91.5 209L85.5 206.5L91.5 204ZM138 197L140 202L145 204L140 206L138 211L136 206L131 204L136 202Z" fill="#ffd9f2" stroke="none"/>
<path d="M113 188L108 198L112 205L106 217L116 206L125 210L116 201L122 194L114 198Z" fill="#e6c2ff" stroke-width="2.5"/>
<g data-part="head" style="transform-origin:116px 94px"><g transform="translate(116 94) rotate(-5) scale(.81)">
<g stroke-width="8.5"><use href="#${u}-pe" transform="translate(2-28) rotate(-86) scale(1.05)"/><use href="#${u}-pe" transform="translate(-6-26) rotate(-118) scale(1.08)"/><use href="#${u}-pe" transform="translate(-6-24) rotate(-150) scale(1.12)"/><use href="#${u}-pe" transform="translate(-6-20) rotate(178) scale(1.08)"/><use href="#${u}-pe" transform="translate(-6-16) rotate(146)"/></g>
<use href="#${u}-pg" transform="translate(2-28) rotate(-86) scale(1.05)"/><use href="#${u}-pg" transform="translate(-6-26) rotate(-118) scale(1.08)"/><use href="#${u}-pg" transform="translate(-6-16) rotate(146)"/><use href="#${u}-pg" transform="translate(-6-20) rotate(178) scale(1.08)"/><use href="#${u}-pg" transform="translate(-6-24) rotate(-150) scale(1.12)"/>
${draw(u, ['mi', 'M-4 4C30-26 70-46 98-52C82-38 72-12 86 8L84 10C58 26 24 26-4 4Z', `url(#${u}-sky)`, '<path d="M66-14l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM36-4l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z" fill="#fff"/><circle cx="50" cy="-16" r="1.5" fill="#fff"/><circle cx="20" cy="2" r="1.5" fill="#fff"/>'])}
<path d="M84-54C84-40 88-28 94-18C100-30 103-42 104-56ZM62-46C62-32 66-22 71-12C77-24 79-36 80-50ZM42-36C43-24 46-14 52-6C57-16 59-28 60-42ZM24-24C26-14 30-6 35 0C39-8 41-18 41-32ZM74 20C75 6 79-6 84-14C89-4 92 6 92 18ZM52 28C54 14 58 4 62-4C67 6 70 14 71 26ZM32 28C34 18 38 10 42 4C46 10 49 18 50 28Z" fill="#fff6d8" stroke-width="2.5"/>
<g data-part="jaw" style="transform-origin:0px 4px">${draw(u, ['ml', 'M-4 4C-18 16-16 38 2 50L16 58C40 66 68 60 88 46C102 36 108 22 102 12C98 4 90 6 84 10C58 26 24 26-4 4Z', '#43b55c', '<path d="M-16 26C20 52 66 50 106 14V64H-16Z" fill="#17705f"/><path d="M-4 6C26 32 64 32 104 10" stroke="#ff9fc9" stroke-width="10" fill="none"/><path d="M14 57C40 65 68 59 88 45C98 38 104 28 104 18" stroke="#9a7bff" stroke-width="8" fill="none"/>'])}</g>
${draw(u, ['mu', 'M-4 4C-22-6-30-30-18-50L-6-64C8-76 26-84 46-89C62-92 78-90 90-84L106-72C116-62 116-50 105-45C100-50 96-52 92-50C68-44 30-26-4 4Z', '#43b55c', '<path d="M-24-10C20-24 70-60 112-76V4H-24Z" fill="#17705f"/><path d="M-6 4C30-28 70-48 112-52" stroke="#ff9fc9" stroke-width="10" fill="none"/><path d="M-14-40C-8-54 4-64 18-71M30-77L38-80" stroke="#b9f294" stroke-width="6" fill="none"/>'])}
<g data-part="eyes" style="transform-origin:56px -58px"><path d="M24-62L58-52C54-38 32-40 24-62Z" fill="#f3e0ff"/><ellipse cx="44" cy="-51" rx="6" ry="7" fill="#8a45e0" stroke="none"/><ellipse cx="44" cy="-50" rx="2" ry="5" stroke="none"/><path d="M18-67L63-52" stroke-width="7"/><path d="M76-62L96-73C97-60 86-53 76-62Z" fill="#f3e0ff"/><ellipse cx="86" cy="-63" rx="3.5" ry="5.5" fill="#8a45e0" stroke="none"/><path d="M72-60L99-76" stroke-width="6"/></g>
</g></g>
</g>
<g data-part="fx" style="transform-origin:112px 180px" stroke-width="3"><path d="M52 184L62 170L68 184ZM36 190L42 180L46 192ZM212 210L220 200L224 212Z" fill="#8576e0"/></g>
</g>
</svg>`,
};
