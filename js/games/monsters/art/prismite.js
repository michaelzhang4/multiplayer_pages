// Prismite → Prismadrake

/**
 * Draws shapes that belong together: first all of them with a thick line, which leaves the outer contour, then each one with a thin inner line.
 * A shape is [id, path, fill, facets clipped inside it]. An open path leaves the joint without a line.
 */
const draw = (u, ...shapes) => `<g stroke-width="7">${shapes.map(([id]) => `<use href="#${u}-${id}"/>`).join('')}</g>${shapes.map(([id, d, fill, shade]) => (shade
  ? `<clipPath id="${u}-${id}c"><path id="${u}-${id}" d="${d}"/></clipPath><use href="#${u}-${id}" fill="${fill}"/><g clip-path="url(#${u}-${id}c)" stroke="none">${shade}</g><use href="#${u}-${id}" fill="none"/>`
  : `<path id="${u}-${id}" d="${d}" fill="${fill}"/>`)).join('')}`;

/** Facets: colour and corner points, colour and corner points, … */
const cut = (...facets) => facets.map((f) => f.split(' ')).map(([fill, ...points]) => `<path d="M${points.join('L')}Z" fill="${fill}"/>`).join('');

const eye = (x, y, sx, sy, turn, iris, light) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${sx} ${sy})"><path d="M-11 3C-12-8-7-14 1-14C8-14 12-7 11 3C10 11 6 14 0 14C-6 14-10 11-11 3Z" fill="#fff" stroke-width="2.5"/><g stroke="none"><ellipse cx="1.5" cy="1" rx="8.5" ry="12" fill="${iris}"/><ellipse cx="1.5" cy="6" rx="6" ry="6" fill="${light}"/><ellipse cx="2" cy="-.5" rx="5" ry="8" fill="#1d1540"/><ellipse cx="-2.5" cy="-5.5" rx="3.8" ry="4.6" fill="#fff"/><circle cx="5.5" cy="6.5" r="2" fill="#fff"/></g><path d="M-13 1C-13-9-7-15.5 1-15.5C8-15.5 12-9 12.5-3" fill="none" stroke-width="4.5"/></g>`;

export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="${u}-iris" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a4fe0"/><stop offset=".5" stop-color="#e0459a"/><stop offset="1" stop-color="#ff9a4a"/></linearGradient></defs>
<g transform="translate(15 25) scale(.88)" fill="#1d1a40" stroke="#1d1a40" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:120px 90px"><path d="M206 62l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5zM44 66l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2zM212 132l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#fff" stroke="none"/></g>
${draw(u, ['c1', 'M52 172L44 148L56 136L70 146L80 128L94 142L104 170Z', '#a05cf0', cut('#d7a6ff 44,148 56,136 60,172 52,172', '#6d34c0 56,136 70,146 70,172 62,172', '#c98bff 80,128 70,146 74,172 82,172', '#6d34c0 80,128 94,142 104,170 88,172')], ['c2', 'M128 168L140 142L154 132L164 146L176 134L186 150L178 172Z', '#a05cf0', cut('#d7a6ff 140,142 154,132 150,172 130,172', '#6d34c0 154,132 164,146 162,172 154,172', '#c98bff 176,134 164,146 166,172 172,172')])}
<g data-part="wing" style="transform-origin:98px 148px">
${draw(u, ['w0', 'M102 146L72 106L70 78L92 104Z', '#5fb8ff', cut('#bfe6ff 70,78 92,104 102,146')], ['w1', 'M100 150L56 118L48 88L80 110Z', '#ff7fb8', cut('#ffc4e2 48,88 80,110 100,150')], ['w2', 'M100 154L50 138L30 112L68 122Z', '#ffcf45', cut('#fff3b0 30,112 68,122 100,154')], ['w3', 'M100 160L56 160L28 142L62 140Z', '#58dca0', cut('#c8ffe6 28,142 62,140 100,160')])}
</g>
<g data-part="body" style="transform-origin:118px 200px">
${draw(u, ['b', 'M96 176L94 150L106 128L150 128L162 150L160 178Z', '#cfe9ff', cut('#f6fbff 94,150 106,128 124,150 116,178 96,176', '#aab4ff 150,128 162,150 160,178 136,178 140,146', '#ffd9ef 116,178 124,150 136,178')])}
<g data-part="head" style="transform-origin:126px 134px">
${draw(u, ['h2', 'M128 72L118 40L136 46L150 70Z', '#7fd6ff', cut('#d4f5ff 118,40 128,72 137,70')], ['h1', 'M98 90L74 54L96 58L120 72Z', '#b98cff', cut('#eedcff 74,54 98,90 107,80')], ['e1', 'M96 120L58 108L66 98L98 98Z', '#58dca0', cut('#c8ffe6 58,108 66,98 98,98 97,108')],
    ['h', 'M92 110L97 86L118 68L146 66L168 78L180 94L196 103L196 119L174 135L134 140L104 132Z', '#e6f3ff', cut('#ffd0ec 97,86 118,68 126,84', '#ffffff 118,68 146,66 150,80 126,84', '#c4ccff 146,66 168,78 150,80', '#c6e6ff 92,110 97,86 126,84 110,114', '#a8b0fc 92,110 110,120 150,132 196,112 196,119 174,135 134,140 104,132', '#c6e6ff 180,94 196,103 196,112 182,110')])}
<path d="M147 122C160 124 178 122 192 112C192 124 182 133 170 133C158 133 150 129 147 122Z" fill="#8a2a6a"/><path d="M158 130C162 125 174 123 180 127C176 132 166 134 158 130Z" fill="#ff8fc0" stroke="none"/><path d="M153 123.5L158 131L163 123.5ZM178 120L184 125L186 116.5Z" fill="#fff" stroke="none"/>
<g data-part="eyes" style="transform-origin:148px 102px">${eye(131, 101, 1.2, 1.15, 6, `url(#${u}-iris)`, '#ffc4a0')}${eye(169, 95, .88, 1.04, -7, `url(#${u}-iris)`, '#ffc4a0')}</g>
</g>
</g>
${draw(u, ['g', 'M42 170L58 162L76 171L96 165L116 174L138 167L156 173L184 163L187 182L176 204L152 219L120 225L86 223L60 210L46 192Z', '#7a7299', cut('#a39bc4 42,170 58,162 76,171 70,198 46,192', '#8a82aa 76,171 96,165 116,174 104,204 70,198', '#4d4669 184,163 187,182 176,204 152,219 120,225 132,198 158,192', '#5d567c 60,210 104,204 120,225 86,223') + '<path d="M42 171L58 163L76 172L96 166L116 175L138 168L156 174L184 164" fill="none" stroke="#e3bcff" stroke-width="8"/>'])}
<path d="M84 186L90 184M96 192L100 191M142 184L148 182M58 184L62 186M122 208L128 207" fill="none" stroke-width="3.5" stroke="#4d4669"/>
<g data-part="arm" style="transform-origin:108px 152px">
${draw(u, ['p', 'M98 152L116 150L122 168L116 180L108 176L102 182L96 176L88 180L88 168L96 162Z', '#e6f3ff', cut('#aab4ff 112,150 122,168 116,180 108,176 104,166')], ['p2', 'M150 162L164 160L172 170L168 180L161 176L155 181L149 176Z', '#c4ccff'])}
</g>
</g>
</svg>`,
  evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs><radialGradient id="${u}-ray"><stop offset=".2" stop-color="#fff"/><stop offset=".55" stop-color="#ffb8f0" stop-opacity=".9"/><stop offset="1" stop-color="#8f6bff" stop-opacity="0"/></radialGradient></defs>
<g fill="#1d1a40" stroke="#1d1a40" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="wing-far" style="transform-origin:152px 118px" stroke-width="2">
${draw(u, ['f1', 'M156 94L166 37L188 12L188 40L162 96Z', '#b83a72', cut('#e0689a 160,95 188,12 188,40 162,96', '#fff8 161,65 176,67 180,59 163,57')], ['f2', 'M162 96L188 40L216 23L206 54L167 100Z', '#b8783f', cut('#e0a65a 165,98 216,23 206,54 167,100', '#fff8 176,67 188,76 193,69 180,59')], ['f3', 'M167 100L206 54L234 47L218 72L172 104Z', '#4d9a62', cut('#7cc98a 170,102 234,47 218,72 172,104', '#fff8 188,76 195,88 202,83 193,69')], ['f4', 'M172 104L218 72L235 78L214 95L175 110Z', '#3a74b8', cut('#629bdc 174,107 235,78 214,95 175,110', '#fff8 195,88 193,103 199,101 202,83')])}
</g>
<g data-part="tail" style="transform-origin:76px 186px">
${draw(u, ['s1', 'M4 190L4 158L18 180Z', '#ff7fb8', cut('#ffc4e2 4,190 4,158 10,184')], ['s2', 'M14 190L28 164L30 192Z', '#ffcf45', cut('#fff3b0 14,190 28,164 22,192')], ['t', 'M76 164L54 184L34 192L18 188L4 182L6 198L16 210L36 217L64 213L86 202Z', '#cfe9ff', cut('#ffffff 76,164 54,184 34,192 40,200 66,196 84,184', '#ffd0ec 34,192 18,188 4,182 16,200 40,202', '#8f9cf5 4,192 16,200 40,201 66,196 86,202 64,213 36,217 16,210')])}
</g>
${draw(u, ['l2', 'M108 184L132 182L138 204L150 222L108 222L112 206Z', '#8f8cf0', cut('#6a62d0 124,182 132,182 138,204 150,222 126,222')])}
<g data-part="arm" style="transform-origin:174px 160px">
${draw(u, ['a2', 'M168 152L192 156L208 168L213 180L228 187L214 191L219 206L205 197L198 210L193 194L190 180L168 178Z', '#8f8cf0', cut('#b9c2ff 168,152 192,156 208,168 192,170 168,164', '#6a62d0 213,180 228,187 214,191 219,206 205,197 198,210 193,192')])}
</g>
<g data-part="body" style="transform-origin:120px 214px">
<g data-part="wing" style="transform-origin:122px 130px" stroke-width="2">
${draw(u, ['w1', 'M123 108L125 46L106 10L101 45L117 109Z', '#ff5f7f', cut('#ff9fb0 119,108 106,10 101,45 117,109', '#fff8 124,75 108,74 106,65 124,66')], ['w2', 'M117 109L101 45L73 16L76 50L111 111Z', '#ff963a', cut('#ffc07f 113,110 73,16 76,50 111,111', '#fff8 108,74 92,77 87,69 106,65')], ['w3', 'M111 111L76 50L43 34L56 66L106 115Z', '#ffdc3f', cut('#fff09a 108,113 43,34 56,66 106,115', '#fff8 92,77 78,88 72,81 87,69')], ['w4', 'M106 115L56 66L20 60L41 87L103 120Z', '#55d982', cut('#a6f2ba 104,118 20,60 41,87 103,120', '#fff8 78,88 68,101 60,97 72,81')], ['w5', 'M103 120L41 87L11 93L36 112L100 125Z', '#45aaff', cut('#9fd6ff 101,123 11,93 36,112 100,125', '#fff8 68,101 65,118 57,116 60,97')], ['w6', 'M100 125L36 112L9 125L40 136L100 132Z', '#6f66f5', cut('#aca6ff 100,129 9,125 40,136 100,132', '#fff8 65,118 68,134 60,134 57,116')], ['w7', 'M100 132L40 136L29 152L60 153L101 138Z', '#bf62f5', cut('#e0adff 101,135 29,152 60,153 101,138', '#fff8 68,134 81,145 75,147 60,134')])}
</g>
${draw(u, ['b', 'M152 86L140 98L128 112L112 126L96 138L80 150L66 168L70 192L100 202L128 198L156 186L172 172L182 152L180 134L172 122L170 108Z', '#cfe9ff', cut('#ffffff 152,86 140,98 128,112 150,122 170,108', '#e6f3ff 128,112 112,126 140,142 150,122', '#aab4ff 170,108 172,122 180,134 182,152 172,172 156,152 150,122', '#ffd9ef 112,126 96,138 80,150 104,162 140,142', '#c8ffe6 140,142 150,122 156,152', '#8f9cf5 104,162 156,152 172,172 156,186 128,198 100,202')])}
${draw(u, ['l1', 'M64 160L88 146L112 152L124 174L114 196L104 204L114 211L128 223L78 223L76 206L62 184Z', '#e6f3ff', cut('#ffffff 64,160 88,146 92,176 62,184', '#c6e6ff 88,146 112,152 124,174 92,176', '#8f9cf5 92,176 124,174 114,196 104,204 76,206 62,184', '#fff3b0 92,176 124,174 110,186', '#aab4ff 104,204 114,211 128,223 96,223')], ['c1', 'M114 210L136 223H116Z', '#fff'], ['c2', 'M100 212L117 223H100Z', '#fff'])}
<g data-part="head" style="transform-origin:160px 108px">
${draw(u, ['h2', 'M150 90L130 76L122 52L142 66L160 78Z', '#b98cff', cut('#eedcff 122,52 130,76 150,90 146,80')], ['h1', 'M166 76L146 54L142 26L164 48L182 72Z', '#7fd6ff', cut('#d4f5ff 142,26 146,54 166,76 168,66')])}
<path d="M170 116L194 106L230 104L218 124L220 142L190 138Z" fill="#6a1a6a"/><circle cx="203" cy="122" r="19" fill="url(#${u}-ray)" stroke="none"/>
<path d="M186 138L190 124L198 141ZM206 143L212 127L218 142ZM196 105L201 121L208 104ZM219 103L225 121L232 104Z" fill="#fff" stroke-width="2.5"/>
<g data-part="jaw" style="transform-origin:166px 118px">${draw(u, ['j', 'M158 108L172 120L188 135L208 142L221 138L222 149L205 157L180 151L160 132Z', '#aab4ff', cut('#8f8cf0 158,118 180,144 222,143 222,149 205,157 180,151 160,132')])}</g>
${draw(u, ['h', 'M150 98L152 82L166 68L187 68L200 79L217 83L232 90L237 101L229 109L212 105L194 109L177 118L160 114Z', '#e6f3ff', cut('#ffffff 152,82 166,68 187,68 182,80 160,88', '#ffd0ec 187,68 200,79 217,83 232,90 208,95 182,80', '#aab4ff 150,98 164,102 184,106 210,99 237,101 229,109 212,105 194,109 177,118 160,114')])}
<path d="M224 95L228 97" fill="none"/>
<g data-part="eyes" style="transform-origin:186px 90px"><path d="M171 82L199 93C195 104 176 102 171 82Z" fill="#fff"/><ellipse cx="187" cy="94" rx="5.5" ry="6.5" fill="#e0459a" stroke="none"/><ellipse cx="187.5" cy="94" rx="2" ry="5" stroke="none"/><path d="M166 78L203 93" stroke-width="6"/></g>
</g>
<g data-part="arm" style="transform-origin:146px 150px">
${draw(u, ['a1', 'M134 142L160 144L170 168L160 188L164 206L182 223L140 223L144 204L136 182L128 160Z', '#e6f3ff', cut('#ffffff 134,142 146,143 148,172 136,182 128,160', '#aab4ff 160,144 170,168 160,188 164,206 182,223 158,223 152,190 148,172', '#ffd0ec 148,172 170,168 156,180')], ['c3', 'M168 209L192 223H170Z', '#fff'], ['c4', 'M153 211L171 223H153Z', '#fff'], ['g', 'M110 124L122 115L134 123L135 137L123 146L111 138Z', '#bfe6ff', cut('#ffffff 110,124 122,115 122,130 111,138', '#ffd0ec 122,115 134,123 122,130', '#8f9cf5 122,130 135,137 123,146 111,138')])}
</g>

</g>
<g data-part="fx" style="transform-origin:120px 60px"><path d="M140 6l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5zM22 24l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5zM222 160l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5z" fill="#fff" stroke="none"/></g>
</g>
</svg>`,
};
