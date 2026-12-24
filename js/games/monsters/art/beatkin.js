// Beatkin → Bassquatch

/**
 * Draws shapes that belong together: first all of them with a thick line, which leaves the outer contour, then each one with a thin inner line.
 * A shape is [id, path, fill, shading clipped inside it]. An open path leaves the joint without a line.
 */
const draw = (u, ...shapes) => `<g stroke-width="7">${shapes.map(([id]) => `<use href="#${u}-${id}"/>`).join('')}</g>${shapes.map(([id, d, fill, shade]) => (shade
  ? `<clipPath id="${u}-${id}c"><path id="${u}-${id}" d="${d}"/></clipPath><use href="#${u}-${id}" fill="${fill}"/><g clip-path="url(#${u}-${id}c)" stroke="none">${shade}</g><use href="#${u}-${id}" fill="none"/>`
  : `<path id="${u}-${id}" d="${d}" fill="${fill}"/>`)).join('')}`;

const eye = (x, y, sx, sy, turn, iris, light) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${sx} ${sy})"><path d="M-11 3C-12-8-7-14 1-14C8-14 12-7 11 3C10 11 6 14 0 14C-6 14-10 11-11 3Z" fill="#fff" stroke-width="2.5"/><g stroke="none"><ellipse cx="1.5" cy="1" rx="8.5" ry="12" fill="${iris}"/><ellipse cx="1.5" cy="6" rx="6" ry="6" fill="${light}"/><ellipse cx="2" cy="-.5" rx="5" ry="8" fill="#1c1a33"/><ellipse cx="-2.5" cy="-5.5" rx="3.8" ry="4.6" fill="#fff"/><circle cx="5.5" cy="6.5" r="2" fill="#fff"/></g><path d="M-13 1C-13-9-7-15.5 1-15.5C8-15.5 12-9 12.5-3" fill="none" stroke-width="4.5"/></g>`;

export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="${u}-eq" gradientUnits="userSpaceOnUse" x1="0" y1="200" x2="0" y2="166"><stop offset=".3" stop-color="#f4ff8a"/><stop offset=".6" stop-color="#ffd23f"/><stop offset=".85" stop-color="#ff8a3d"/></linearGradient></defs>
<g transform="translate(5 12) scale(.945)" fill="#1b2433" stroke="#1b2433" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:92px 118px"><path d="M58 88C49 102 47 118 51 132M43 80C31 99 28 122 34 142" fill="none" stroke="#ffd23f" stroke-width="5.5"/></g>
<g data-part="arm" style="transform-origin:188px 154px">
${draw(u, ['fh', 'M203 126L203 108C203 101 213 101 213 108L213 118C222 116 229 122 227 131C225 141 213 146 204 140Z', '#e8b98a'], ['fa', 'M182 142C192 142 199 137 202 132L216 140C214 156 204 166 190 168', '#3f8f5f'])}
</g>
<g data-part="leg" style="transform-origin:158px 212px">
${draw(u, ['f2', 'M144 204C144 216 150 223 160 223C174 223 188 214 198 204C208 196 216 186 213 177C210 168 199 168 191 174C182 182 170 190 158 192Z', '#e8b98a', '<path d="M142 212C170 214 196 200 214 180V226H142Z" fill="#c08a78"/>'])}
<path d="M195 173C201 177 205 182 207 187M187 179C192 184 196 189 198 195" fill="none" stroke-width="2.5"/>
</g>
${draw(u, ['f1', 'M80 194C72 204 70 216 76 222C90 226 116 226 128 222C136 216 132 204 120 202L112 192Z', '#ffdfae', '<path d="M70 216C90 216 112 212 134 214V228H70Z" fill="#dba07e"/>'])}
<path d="M117 210C118 214 118 219 117 223M107 210C108 214 108 219 107 224" fill="none" stroke-width="2.5"/>
<g data-part="body" style="transform-origin:124px 210px">
${draw(u, ['b', 'M96 92C104 80 116 74 126 74C120 62 114 54 106 48C120 46 132 50 139 60C142 50 150 42 162 40C156 50 154 62 156 75C174 82 184 96 186 112L199 116L188 127C190 142 193 152 196 162L209 170L195 176C194 186 188 194 180 200L172 212L162 203L150 214L140 205L127 215L118 205L104 212L98 202L82 206L82 195C71 188 66 176 70 160L55 158L71 146C74 130 78 114 86 104Z', '#8fce4e',
    '<path d="M164 60C176 110 182 146 154 176C126 200 92 194 62 176V218H212V60Z" fill="#3f8f5f"/><path d="M80 170C78 154 82 134 90 120M118 50C126 52 132 58 136 66" stroke="#d3f28a" stroke-width="6" fill="none"/>'])}
<path d="M112 199V184M122 199V175M132 199V181M142 199V168M152 199V178M162 199V187" fill="none" stroke="url(#${u}-eq)" stroke-width="7" stroke-linecap="butt" stroke-dasharray="5 2.5"/>
<g data-part="head" style="transform-origin:138px 150px">
<path d="M112 114C108 98 128 90 143 99C157 89 178 93 181 110C185 132 168 149 148 150C126 150 114 132 112 114Z" fill="#ffdfae"/><path d="M116 130C126 146 164 148 180 122C180 138 166 148 148 148.5C132 148 120 140 116 130Z" fill="#eeb48c" stroke="none"/>
<path d="M94 106C88 72 116 58 144 60C172 62 192 78 192 104" fill="none" stroke-width="15"/><path d="M94 106C88 72 116 58 144 60C172 62 192 78 192 104" fill="none" stroke="#6552bd" stroke-width="9"/><path d="M104 76C112 68 124 64 136 63" fill="none" stroke="#a594f2" stroke-width="3.5"/>
<ellipse cx="193" cy="112" rx="8" ry="19" fill="#43358c" stroke-width="4.5"/>
<ellipse cx="94" cy="116" rx="19" ry="24" fill="#6552bd" stroke-width="5"/><path d="M80 104C82 97 88 94 93 94" fill="none" stroke="#a594f2" stroke-width="4"/><ellipse cx="91" cy="117" rx="12" ry="16" fill="#2b2260"/><ellipse cx="91" cy="117" rx="7.5" ry="11" fill="#ffd23f"/><ellipse cx="91" cy="117" rx="3" ry="5" stroke="none"/>
<path d="M146 121C150 118 158 118 161 121C160 126 156 128 153 128C150 128 147 126 146 121Z"/>
<path d="M134 131C146 138 162 137 172 128C172 141 164 147 153 147C142 147 136 141 134 131Z" fill="#8a2a55"/><path d="M144 144C147 139 158 138 162 142C159 147 149 148 144 144Z" fill="#ff7f8f" stroke="none"/><path d="M139 134L144 141L149 136Z" fill="#fff" stroke="none"/>
<g data-part="eyes" style="transform-origin:148px 114px">${eye(130, 114, 1.12, 1.08, 6, '#e0762c', '#ffd23f')}<path d="M160 113C164 104 173 103 178 110" fill="none" stroke-width="4.5"/></g>
</g>
<g data-part="arm" style="transform-origin:84px 162px">
${draw(u, ['nh', 'M66 146C62 134 68 124 77 124C88 124 94 134 88 144L78 154Z', '#ffdfae'], ['na', 'M92 172C80 178 60 174 54 160L44 154L54 148C56 142 62 138 68 138L84 148C82 152 86 154 92 154', '#8fce4e', '<path d="M42 157C58 165 76 170 94 172V180H42Z" fill="#3f8f5f"/>'])}
<path d="M74 125C74 130 74 133 75 136M82 127C82 131 81 134 80 137" fill="none" stroke-width="2.5"/>
</g>
</g>
</g>
</svg>`,
  evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="${u}-eq" gradientUnits="userSpaceOnUse" x1="0" y1="112" x2="0" y2="54"><stop offset=".25" stop-color="#f4ff8a"/><stop offset=".55" stop-color="#ffd23f"/><stop offset=".8" stop-color="#ff7a3d"/></linearGradient>
<radialGradient id="${u}-beat"><stop offset=".6" stop-color="#ffe14a" stop-opacity=".75"/><stop offset="1" stop-color="#ffe14a" stop-opacity="0"/></radialGradient>
<g id="${u}-sp"><circle r="33" fill="#6552bd"/><circle r="25" fill="#231a52"/><circle r="18" fill="none" stroke="#ffd23f" stroke-width="4"/><circle r="9" fill="#fff0a0"/><path d="M-27-10A29 29 0 0 1-8-28" fill="none" stroke="#a594f2" stroke-width="4"/></g></defs>
<g fill="#1b2433" stroke="#1b2433" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:150px 70px"><path d="M206 38C213 46 217 56 217 66M217 24C227 35 232 49 232 64M28 158C20 170 19 186 24 200M12 150C2 168 2 192 9 210" fill="none" stroke="#ffd23f" stroke-width="6"/></g>
<g data-part="arm" style="transform-origin:204px 104px">
${draw(u, ['fg', 'M196 190C187 197 186 213 195 221C206 226 222 226 232 219C239 209 237 196 229 188Z', '#e8b98a', '<path d="M214 184C217 200 213 214 206 228H238V184Z" fill="#c08a78"/>'], ['fa', 'M184 78C208 74 226 90 230 110L238 122L230 126C233 142 233 158 230 172L237 190L224 184L217 200L210 186L200 196L201 180L193 178L203 164C206 150 202 140 188 128', '#3f8f5f', '<path d="M208 74C220 110 218 150 206 200H240V74Z" fill="#2a6b58"/><path d="M226 98C231 122 232 148 228 172" stroke="#c8e85a" stroke-width="6" fill="none"/>'])}
<path d="M205 208V221M215 209V222M225 207V220" fill="none" stroke-width="2.5"/>
</g>
${draw(u, ['f2', 'M146 205C141 212 141 220 147 223C162 226 180 226 190 222C196 214 192 206 182 204Z', '#e8b98a', '<path d="M142 216H196V227H142Z" fill="#c08a78"/><path d="M178 209V225M168 209V226" stroke="#1b2433" stroke-width="2.5"/>'], ['l2', 'M140 178L143 210L153 204L161 213L169 204L179 211L183 200L184 178Z', '#3f8f5f'])}
${draw(u, ['f1', 'M64 204C56 210 56 220 62 223C80 227 114 227 126 223C132 214 126 206 114 203Z', '#ffdfae', '<path d="M56 217C82 216 110 214 132 216V227H56Z" fill="#dba07e"/>'], ['l1', 'M74 168C64 182 58 194 55 208L69 203L78 215L88 205L99 215L107 205L119 209L126 178Z', '#8fce4e', '<path d="M94 170C104 190 98 204 94 218H130V170Z" fill="#3f8f5f"/>'])}
<path d="M116 211V223M105 211V224" fill="none" stroke-width="2.5"/>
<g data-part="body" style="transform-origin:124px 212px">
${draw(u, ['b', 'M56 112C50 84 66 62 92 56C112 40 152 36 180 50C208 58 222 82 215 106L225 120L207 122C203 142 196 156 187 168L193 186L179 181L172 197L158 185L146 201L132 187L117 202L103 187L88 198L84 180C70 166 60 148 58 132L44 130L56 116Z', '#8fce4e',
    '<path d="M168 40C214 84 204 148 164 168C132 184 88 178 60 156V204H226V40Z" fill="#3f8f5f"/><path d="M212 80C214 104 204 142 185 170" stroke="#c8e85a" stroke-width="7" fill="none"/>'])}
<g clip-path="url(#${u}-bc)" stroke="none"><circle cx="120" cy="156" r="46" fill="url(#${u}-beat)"/></g><use href="#${u}-sp" transform="translate(178 148) scale(.56 .8)"/><use href="#${u}-sp" transform="translate(120 156)"/>
<g data-part="head" style="transform-origin:156px 110px"><g transform="translate(16 10) scale(.91)">
${draw(u, ['tu', 'M134 34C126 20 112 10 96 8C108 16 112 26 114 40ZM150 32C152 16 164 4 182 2C174 12 172 24 172 38Z', '#8fce4e', '<path d="M134 34C126 20 112 10 96 8L120 40ZM172 38C172 24 174 12 182 2L160 40Z" fill="#3f8f5f"/>'],
    ['h', 'M108 84C104 56 124 37 154 36C184 35 204 56 202 84C204 98 200 110 192 119L198 134L183 128L176 146L164 132L152 148L143 131L128 138L127 120C115 111 110 98 108 84Z', '#8fce4e', '<path d="M180 34C196 72 192 104 164 122C146 132 128 128 112 112V148H206V34Z" fill="#3f8f5f"/>'])}
<path d="M122 82C132 70 148 71 156 78C166 69 185 68 195 78C200 94 198 112 188 121C176 130 150 131 136 123C125 114 119 96 122 82Z" fill="#ffdfae"/><path d="M196 88C198 104 190 116 170 120C152 123 138 118 126 106C130 118 136 124 146 127C166 131 184 128 192 116C197 108 198 98 196 88Z" fill="#dba07e" stroke="none"/>
<path d="M134 103C150 110 178 109 194 99C195 116 184 126 166 126C148 126 136 118 134 103Z" fill="#8a2a55"/><path d="M148 122C154 114 176 113 183 120C176 125 158 127 148 122Z" fill="#ff7f8f" stroke="none"/>
<path d="M139 105L145 117L152 108ZM177 107L183 116L189 102ZM150 124L154 113L161 126ZM170 126L175 113L181 123Z" fill="#fff" stroke-width="2.5"/>
<path d="M152 94C157 90 170 90 174 93C173 100 168 103 163 103C158 103 153 100 152 94Z"/>
<path d="M112 72L118 87L127 77L135 88L146 77L156 89L165 76L175 86L185 74L195 83L201 71C196 54 114 54 112 72" fill="#8fce4e" stroke="none"/><path d="M182 52C190 62 188 70 185 74L195 83L201 71C200 60 192 54 182 52Z" fill="#3f8f5f" stroke="none"/><path d="M112 72L118 87L127 77L135 88L146 77L156 89L165 76L175 86L185 74L195 83L201 71" fill="none"/>
<g data-part="eyes" style="transform-origin:160px 86px"><path d="M124 80L152 92C146 104 129 100 124 80Z" fill="#ffd23f"/><ellipse cx="142" cy="93" rx="2.5" ry="5" stroke="none"/><path d="M119 77L155 92" stroke-width="6"/><path d="M197 77L172 91C176 102 191 98 197 77Z" fill="#ffd23f"/><ellipse cx="183" cy="91" rx="2.5" ry="5" stroke="none"/><path d="M169 93L200 75" stroke-width="6"/></g>
<path d="M111 86C102 44 126 24 154 24C184 24 206 44 203 80" fill="none" stroke-width="18"/><path d="M111 86C102 44 126 24 154 24C184 24 206 44 203 80" fill="none" stroke="#6552bd" stroke-width="11"/><path d="M115 50C120 38 132 30 146 28" fill="none" stroke="#a594f2" stroke-width="4"/>
<ellipse cx="205" cy="86" rx="9" ry="22" fill="#43358c" stroke-width="5"/>
<ellipse cx="109" cy="90" rx="21" ry="27" fill="#6552bd" stroke-width="5.5"/><path d="M94 78C96 69 102 65 108 65" fill="none" stroke="#a594f2" stroke-width="4"/><ellipse cx="106" cy="91" rx="13.5" ry="19" fill="#231a52"/><ellipse cx="106" cy="91" rx="8.5" ry="13" fill="#ffd23f"/><ellipse cx="106" cy="91" rx="3" ry="6" stroke="none"/>
</g></g>
<g data-part="arm" style="transform-origin:74px 92px">
${draw(u, ['ng', 'M12 46C4 38 3 22 8 14C12 9 18 9 21 13C24 7 31 7 34 12C38 8 45 9 47 15C54 18 57 28 54 38C53 42 50 46 46 48Z', '#ffdfae', '<path d="M42 6C46 20 42 36 34 52H58V6Z" fill="#dba07e"/>'], ['na', 'M94 62C80 56 64 62 56 78C51 70 52 60 56 49L46 53L40 42L31 52L20 42L15 53L6 48C2 72 2 92 7 108L3 126L16 118L21 142L33 125L44 152L54 128L68 148L74 126C86 124 94 116 98 106', '#8fce4e', '<path d="M42 40C42 70 44 92 62 100C76 105 88 100 98 92V154H3V108C28 118 42 96 34 40Z" fill="#3f8f5f"/>'])}
<path d="M21 13C22 17 22 21 21 25M34 12C35 16 35 20 34 24M47 15C47 18 47 21 46 24M54 30C44 24 30 25 20 30C16 36 22 41 29 39L42 37" fill="none" stroke-width="2.5"/>
<path d="M62 74C68 67 77 65 86 68M10 62C9 70 9 76 10 82" fill="none" stroke="#d3f28a" stroke-width="5"/><path d="M68 100L72 108L78 102M52 112L56 119L61 113" fill="none" stroke="#2a6b58"/><path d="M12 106V80M21 110V64M30 110V73M39 107V86" fill="none" stroke="url(#${u}-eq)" stroke-width="7" stroke-linecap="butt" stroke-dasharray="6 3"/>
</g>
</g>
</g>
</svg>`,
};
