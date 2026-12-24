// Narlet → Lancetide

/**
 * Draws shapes that belong together: first all of them with a thick line, which leaves the outer contour, then each one with a thin inner line.
 * A shape is [id, path, fill, shading clipped inside it]. An open path leaves the joint without a line.
 */
const draw = (u, ...shapes) => `<g stroke-width="7">${shapes.map(([id]) => `<use href="#${u}-${id}"/>`).join('')}</g>${shapes.map(([id, d, fill, shade]) => (shade
  ? `<clipPath id="${u}-${id}c"><path id="${u}-${id}" d="${d}"/></clipPath><use href="#${u}-${id}" fill="${fill}"/><g clip-path="url(#${u}-${id}c)" stroke="none">${shade}</g><use href="#${u}-${id}" fill="none"/>`
  : `<path id="${u}-${id}" d="${d}" fill="${fill}"/>`)).join('')}`;

const eye = (x, y, sx, sy, turn, iris, light) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${sx} ${sy})"><path d="M-11 3C-12-8-7-14 1-14C8-14 12-7 11 3C10 11 6 14 0 14C-6 14-10 11-11 3Z" fill="#fff" stroke-width="2.5"/><g stroke="none"><ellipse cx="1.5" cy="1" rx="8.5" ry="12" fill="${iris}"/><ellipse cx="1.5" cy="6" rx="6" ry="6" fill="${light}"/><ellipse cx="2" cy="-.5" rx="5" ry="8" fill="#0d1436"/><ellipse cx="-2.5" cy="-5.5" rx="3.8" ry="4.6" fill="#fff"/><circle cx="5.5" cy="6.5" r="2" fill="#fff"/></g><path d="M-13 1C-13-9-7-15.5 1-15.5C8-15.5 12-9 12.5-3" fill="none" stroke-width="4.5"/></g>`;

export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<g transform="translate(13 18) scale(.915)" fill="#131a3d" stroke="#131a3d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="arm" style="transform-origin:184px 166px">
${draw(u, ['ff', 'M180 158C190 148 202 138 214 134C220 150 208 172 184 178Z', '#2f62c4', '<path d="M182 172C198 168 210 154 214 134L222 150L190 182Z" fill="#24459a"/>'])}
</g>
<g data-part="tail" style="transform-origin:58px 150px">
${draw(u, ['fk', 'M48 142C46 132 36 126 21 126C24 109 40 99 54 107C61 94 78 88 95 95C89 110 74 120 67 142', '#4a9df0', '<path d="M20 128C34 116 46 118 54 107C64 112 80 106 98 94L70 150H44Z" fill="#2f6ad0"/>'])}
</g>
<g data-part="body" style="transform-origin:124px 220px">
${draw(u, ['b', 'M67 138C63 150 66 162 76 162C86 160 91 144 95 128C98 110 106 97 118 88C132 76 158 74 174 86C190 97 199 114 198 132C197 146 191 152 187 160C184 186 168 208 140 216C112 224 82 220 66 206C48 194 40 174 44 152C45 146 46 142 48 138', '#4a9df0',
    '<path d="M44 176C70 200 120 196 160 166L200 120V226H44Z" fill="#2f6ad0"/><path d="M204 126C198 142 190 148 184 150C174 160 164 162 152 160C144 180 124 194 100 199C84 202 66 202 52 192L60 226H204Z" fill="#f1faff"/><path d="M190 160C176 186 150 206 118 210C96 212 78 210 58 202V226H200V160Z" fill="#b4cdf0"/><path d="M104 122C107 110 114 101 124 94" stroke="#a9dcff" stroke-width="7" fill="none"/><ellipse cx="76" cy="178" rx="6" ry="4" fill="#2f6ad0"/><ellipse cx="92" cy="166" rx="4" ry="3" fill="#2f6ad0"/><ellipse cx="60" cy="166" rx="3.5" ry="4.5" fill="#2f6ad0"/><ellipse cx="106" cy="148" rx="4.5" ry="3.5" fill="#2f6ad0"/>'])}
<g data-part="head" style="transform-origin:140px 160px">
${draw(u, ['hn', 'M150 88C150 82 152 78 156 74L199 38L174 86C172 92 170 96 166 98', '#c6f5ff', '<path d="M199 38L160 88L168 100L190 80Z" fill="#6fc3f0"/><path d="M154 74C162 76 170 84 172 92M166 64C172 67 178 74 180 80M178 54C182 57 186 62 187 67" stroke="#fff" stroke-width="3" fill="none"/>'])}
<path d="M130 94C136 80 154 74 170 82C182 88 190 98 191 108C186 106 183 100 178 101C174 102 174 108 170 109C165 109 166 101 160 101C154 101 155 114 149 115C143 115 145 103 140 102C136 101 135 107 131 106C127 105 128 98 130 94Z" fill="#f4fdff"/><path d="M168 86C178 90 186 98 190 107C186 105 183 100 178 101C174 102 174 108 170 109C165 109 170 96 168 86Z" fill="#a9d8f5" stroke="none"/>
<ellipse cx="126" cy="151" rx="8" ry="5" fill="#ff8fb4" opacity=".75" stroke="none"/>
<path d="M155 146C164 152 178 151 188 143C187 156 181 162 172 161C163 160 157 155 155 146Z" fill="#8a2a55"/><path d="M163 157C167 152 176 151 181 154C178 160 168 162 163 157Z" fill="#ff7fa0" stroke="none"/><path d="M160 148.5L165 155L169 149.8Z" fill="#fff" stroke="none"/>
<g data-part="eyes" style="transform-origin:158px 128px">${eye(142, 131, 1.2, 1.15, 7, '#2456c8', '#6fe0ff')}${eye(181, 126, .88, 1.03, -8, '#2456c8', '#6fe0ff')}</g>
</g>
<g data-part="arm" style="transform-origin:136px 172px">
${draw(u, ['nf', 'M124 170C118 184 106 196 99 212C112 223 134 220 146 207C155 197 157 186 154 174', '#4a9df0', '<path d="M146 168C146 188 132 204 100 210L108 226H160V168Z" fill="#2f6ad0"/>'])}
</g>
</g>
</g>
</svg>`,
  evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<g fill="#131a3d" stroke="#131a3d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:120px 120px">
<path d="M150 20L154 9L158 20L154 31ZM214 104L217 96L220 104L217 112ZM226 146L230 135L234 146L230 157ZM196 34L198 28L200 34L198 40ZM36 160L38 154L40 160L38 166Z" fill="#dff8ff" stroke-width="2"/>
</g>
${draw(u, ['ic', 'M10 221L4 192L27 208L36 198L52 206L62 212L112 216L150 213L166 203L158 178L186 202L186 184L206 205L213 192L224 210L236 219C196 227 60 228 10 221Z', '#6bb6ea', '<path d="M4 192L27 208L34 226H12ZM36 198L52 206L60 226H40L30 208ZM158 178L186 202L190 226H172L166 203ZM186 184L206 205L212 226H198ZM213 192L224 210L230 224H216ZM62 212L112 216L98 224H70Z" fill="#b5e6fb"/><path d="M4 192L16 200L20 224H10ZM36 198L42 201L46 222L32 208ZM158 178L172 190L182 222L168 206ZM186 184L196 194L206 222Z" fill="#f2fdff"/>'])}
<g data-part="arm" style="transform-origin:143px 169px">
${draw(u, ['ff', 'M141.5 154.7C163.2 155 186.5 167.4 201.8 190.1C178.6 197.5 153.2 196.5 132.1 182.5Z', '#2f62c4', '<path d="M130.6 170.4C154.6 179 180.5 188 203.7 190.5L163.1 206.3L126.9 189.4Z" fill="#24459a"/>'])}
</g>
<g data-part="tail" style="transform-origin:26px 69px">
${draw(u, ['fk', 'M11.7 70.2C3.2 52.7-0.7 32.2 3.8 9.3C20.5 14.6 30.1 26.3 31.3 40.4C41.9 26.6 63.2 18.9 86.4 21.5C79.7 45.8 58.5 63.5 35.3 70.8', '#3f8fe8', '<path d="M3.8 9.3C10.9 28.5 20.7 44.3 24.6 64.8L31.3 40.4C44.3 44.9 63.3 38.7 86.4 21.5L49.4 79.5L11.3 72.1Z" fill="#2b5fc8"/><path d="M8.6 20.2C12 22.8 16 27.5 18.1 31.9M48.4 33.8C55 30.2 61.3 28.4 67.4 27.6" stroke="#9fd6ff" stroke-width="5" fill="none"/>'])}
</g>
<g data-part="body" style="transform-origin:75px 203px">
${draw(u, ['b', 'M36 67C33.1 82.2 35 92.5 41.5 99.7C49.9 107.3 60.9 101.5 71.2 89.6C88.9 69.4 117.1 66.9 136.2 80.5C153.4 93.8 163 115.4 160.4 138.6C158.4 154 153 166.8 145.1 177.1C131.1 198.1 107.4 208.3 80.7 203.2C50.2 197.2 25.2 173.6 15.1 144C6.6 116.6 7 89 12.4 66.4', '#3f8fe8',
    '<path d="M5.4 102.6C17 144.3 60.6 174.5 102.4 162.9L168.4 128.3L150.8 218.8L27 194.7L8.7 156.6Z" fill="#2b5fc8"/><path d="M163.1 145.1C151 156.6 140.4 160.4 124.8 159.4C111.2 178.5 89.6 188.1 66.7 183.6C42 178.8 22.1 159.2 8.9 125L8 191L150.8 218.8Z" fill="#f1faff"/><path d="M154.1 161.1C135.2 187.1 105.4 198.1 78.7 192.9C54 188.1 33.5 171.3 19.4 152.7L11.8 191.7L150.8 218.8Z" fill="#a9c4ec"/>'],
    ['tc', 'M4.4 102.4L31.6 99.7L40.5 115.3L10.1 129.2Z', '#8fbfe8', '<path d="M4.4 102.4L23.5 101.1L25.5 121.3L10.1 129.2Z" fill="#d3eefa"/>'], ['tb', 'M6.4 77.1L38.4 75.4L41.3 95.7L6.4 102.7Z', '#d3eefa', '<path d="M27.7 69.3L25.2 102.4L45.7 98.5L50.2 75.7Z" fill="#8fbfe8"/><path d="M0.2 98.6L44.9 92.4" stroke="#ffd23f" stroke-width="5"/>'])}
<g data-part="head" style="transform-origin:100px 145px">
<path d="M119.8 154.4C130.1 162.4 143.8 163.1 155.2 155.4" fill="none"/><path d="M132.6 159.9L135.7 169.4L142.1 161.7Z" fill="#fff" stroke-width="2"/>
${draw(u, ['cr', 'M67.4 98.8L40.3 75.7L78.3 83.1L64.4 42.9L96.5 70.9L105.1 27.1L123.6 74.1Z', '#9fdcf7', '<path d="M40.3 75.7L75 100.3L78.3 83.1ZM64.4 42.9L92 83.8L96.5 70.9ZM105.1 27.1L108 83L123.6 74.1Z" fill="#5aa5e0"/>'],
    ['he', 'M56.5 124.3L64.9 96.3L85.5 76.6L112.9 68.1L138.6 78.1L155.9 101.2L164.9 125.7L150.9 126.9L134.6 139.5L125.4 125.9L96.6 111.4L86.6 132.2L91.7 151.9L69.9 146.7Z', '#cbe9f8', '<path d="M56.5 124.3L85.7 106.3L112.9 68.1L85.5 76.6L64.9 96.3Z" fill="#fbffff"/><path d="M96.6 111.4L112.9 68.1L138.6 78.1L125.4 125.9Z" fill="#e6f8ff"/><path d="M138.6 78.1L170.2 118.8L150.9 126.9L134.6 139.5L125.4 125.9ZM56.5 124.3L81.6 127.3L86.6 132.2L91.7 151.9L69.8 147.7Z" fill="#8fbfe8"/>'])}
<g transform="rotate(-27 140.1 101.1)"><ellipse cx="140.1" cy="101.1" rx="11" ry="30" fill="#ffd23f" stroke-width="4"/><ellipse cx="144" cy="101.1" rx="7" ry="22" fill="#3f7fd0"/></g>
${draw(u, ['ln', 'M134.9 92.2L236.6 46.7L148.9 116.6C141 122 127.9 102.7 134.9 92.2Z', '#d6f7ff', '<path d="M236.6 46.7L136.5 109.3L146.7 123.1L161.5 113.1Z" fill="#6fc3f0"/><path d="M144.4 84.1C154.9 91.1 161.8 101.3 161.8 111.2M165 74.3C173.8 80 178.8 89.8 179.2 97.8M186.5 65.6C192.6 69.8 196.3 76.4 197 82.5M205.9 57.5C209.3 60.2 211.4 64.5 211.6 68.5" stroke="#fff" stroke-width="4" fill="none"/>'])}
<g data-part="eyes" style="transform-origin:124px 132px"><path d="M98.7 115.7L125.2 131.8C119 143.4 100.7 140.8 98.7 115.7Z" fill="#8ff0ff"/><ellipse cx="113.6" cy="130.5" rx="2.5" ry="5" stroke="none"/><path d="M95.6 111.2L128.4 130.4" stroke-width="6"/><path d="M160 130.6L137.8 138.2C139.6 149.4 152.5 148.9 160 130.6Z" fill="#8ff0ff"/><ellipse cx="148.5" cy="139.3" rx="2" ry="4.5" stroke="none"/><path d="M135.5 139.7L164.6 127.6" stroke-width="5.5"/><circle cx="106.4" cy="127.1" r="1.8" fill="#fff" stroke="none"/></g>
</g>
<g data-part="arm" style="transform-origin:66px 156px">
${draw(u, ['nf', 'M46.4 156C39.6 170.5 25.6 181.6 4.9 181.5C17 205.6 52.8 214.5 75.5 199.2C85 191.2 87.2 179.7 84.1 165.3', '#3f8fe8', '<path d="M4.9 181.5C27.9 189.9 59.9 188.2 80.3 164.5L92.2 174.8L67.2 211.4L2.5 198.8Z" fill="#2b5fc8"/><path d="M4.9 181.5C17 205.6 52.8 214.5 75.5 199.2" stroke="#9fdcf7" stroke-width="11" fill="none"/>'],
    ['sp', 'M42.1 137.4L13.1 113.9L57.6 118.6Z', '#9fdcf7', '<path d="M13.1 113.9L42.1 137.4L49.7 128.9Z" fill="#5aa5e0"/>'],
    ['p3', 'M37.3 162.1L36.7 185.7L53.4 181.1L65.1 197.2L86.5 183.5L89.8 166.4Z', '#6fa6dc', '<path d="M53.4 181.1L62.4 165L37.3 162.1L36.7 185.7Z" fill="#9cc9ec"/>'],
    ['p2', 'M36.1 148L34.5 171.5L54.4 165.4L67.9 182.9L92.1 169.8L95.6 151.7Z', '#8fbfe8', '<path d="M54.4 165.4L65.8 147.9L36.5 146.1L34.5 171.5Z" fill="#c6e4f6"/>'],
    ['p1', 'M32.3 147.3L45.1 122.1L72.1 115.5L93.1 129.5L97.2 154L72.7 168L58.5 149.4L37.9 159.3Z', '#d3eefa', '<path d="M32.3 147.3L45.1 122.1L72.1 115.5L58.5 149.4L37.9 159.3Z" fill="#fbffff"/><path d="M72.1 115.5L93.1 129.5L97.2 154L72.7 168Z" fill="#a9d2ee"/><path d="M93.1 129.5L98.1 154.2L72.7 168L79.8 146.7Z" fill="#7fb2e0"/><path d="M33.2 142.5L38.8 154.5L59.5 144.7L73.8 162.3L99.8 150.6" stroke="#ffd23f" stroke-width="5" fill="none"/>'])}
</g>
</g>
</g>
</svg>`,
};
