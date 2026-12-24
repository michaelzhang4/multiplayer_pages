// Kilnling → Furnox

/**
 * Draws shapes that belong together: first all of them with a thick line, which leaves the outer contour, then each one with a thin inner line.
 * A shape is [id, path, fill, shading clipped inside it]. An open path leaves the joint without a line.
 */
const draw = (u, ...shapes) => `<g stroke-width="7">${shapes.map(([id]) => `<use href="#${u}-${id}"/>`).join('')}</g>${shapes.map(([id, d, fill, shade]) => (shade
  ? `<clipPath id="${u}-${id}c"><path id="${u}-${id}" d="${d}"/></clipPath><use href="#${u}-${id}" fill="${fill}"/><g clip-path="url(#${u}-${id}c)" stroke="none">${shade}</g><use href="#${u}-${id}" fill="none"/>`
  : `<path id="${u}-${id}" d="${d}" fill="${fill}"/>`)).join('')}`;

const eye = (x, y, sx, sy, turn, iris, light) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${sx} ${sy})"><path d="M-11 3C-12-8-7-14 1-14C8-14 12-7 11 3C10 11 6 14 0 14C-6 14-10 11-11 3Z" fill="#fff" stroke-width="2.5"/><g stroke="none"><ellipse cx="1.5" cy="1" rx="8.5" ry="12" fill="${iris}"/><ellipse cx="1.5" cy="6" rx="6" ry="6" fill="${light}"/><ellipse cx="2" cy="-.5" rx="5" ry="8" fill="#2a1428"/><ellipse cx="-2.5" cy="-5.5" rx="3.8" ry="4.6" fill="#fff"/><circle cx="5.5" cy="6.5" r="2" fill="#fff"/></g><path d="M-13 1C-13-9-7-15.5 1-15.5C8-15.5 12-9 12.5-3" fill="none" stroke-width="4.5"/></g>`;

export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="${u}-fire" cx=".5" cy=".95" r=".95"><stop offset="0" stop-color="#fff3a0"/><stop offset=".35" stop-color="#ffb52e"/><stop offset=".7" stop-color="#ff5b3d"/><stop offset="1" stop-color="#8f1f3a"/></radialGradient>
<radialGradient id="${u}-glow"><stop offset="0" stop-color="#ffc04a" stop-opacity=".9"/><stop offset="1" stop-color="#ff7a3d" stop-opacity="0"/></radialGradient>
</defs>
<g transform="translate(9 11.5) scale(.95)" fill="#2a1428" stroke="#2a1428" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:120px 60px" stroke="none">
<path d="M112 62C105 56 108 48 104 45C96 46 90 38 96 33C95 25 106 22 110 29C118 27 121 35 116 40C120 46 124 52 122 60Z" fill="#d9d2ef"/><path d="M112 62C114 54 114 48 110 42C116 42 116 34 112 29C119 28 121 35 116 40C120 46 124 52 122 60Z" fill="#a79fca"/>
<path d="M166 58C162 54 164 48 160 45C154 44 155 36 160 36C162 31 170 32 170 37C175 39 173 45 169 46C173 50 174 54 172 58Z" fill="#b9b1d8"/>
</g>
<g data-part="leg" style="transform-origin:154px 186px">
${draw(u, ['ff', 'M146 178C160 168 182 168 191 180C196 189 191 198 186 206L168 200C171 195 169 191 163 191C156 193 150 196 142 196', '#a14a44'],
    ['ffh', 'M166 196C162 202 160 207 161 211C167 216 178 218 186 216C190 212 191 207 189 202C182 202 173 200 166 196Z', '#433b5a'])}
</g>
${draw(u, ['fh', 'M92 192C89 202 90 208 92 214L114 214C114 206 116 200 118 192', '#a14a44'], ['fhh', 'M91 207C88 211 87 215 87 219C95 221 108 221 117 219C117 215 116 210 114 207C107 210 98 210 91 207Z', '#433b5a'])}
<g data-part="tail" style="transform-origin:52px 160px">
${draw(u, ['t', 'M62 150C50 154 45 146 47 134C48 129 46 125 43 124L39 127C33 143 36 170 60 168', '#cf6d42'],
    ['t1', 'M43 127C27 121 19 103 27 84C43 92 52 110 43 127Z', '#45bd72', '<path d="M27 84C31 98 36 112 41 130L56 120L48 84Z" fill="#23876a"/>'],
    ['t2', 'M42 128C41 112 52 102 70 100C71 116 59 128 42 128Z', '#45bd72', '<path d="M44 130C52 116 60 109 72 100V130Z" fill="#23876a"/>'])}
</g>
<g data-part="body" style="transform-origin:100px 206px">
${draw(u, ['b', 'M54 144C58 124 80 112 104 116C124 118 142 122 153 134C167 149 170 168 162 186C155 201 138 208 112 209C86 210 62 208 51 195C42 184 46 160 54 144Z', '#dd7f48',
      '<path d="M44 186C70 200 110 202 132 194C124 176 116 160 104 146L112 110H172V212H40Z" fill="#aa4e42"/>'],
    ['hl', 'M52 164C42 178 40 194 47 209C58 213 70 213 80 209C81 201 90 194 93 184C94 178 92 172 88 168', '#dd7f48', '<path d="M66 178C76 190 66 200 68 216H100V166Z" fill="#aa4e42"/><path d="M50 172C44 182 43 192 46 202" stroke="#f3aa6c" stroke-width="5" fill="none"/>'],
    ['hh', 'M45 206C41 211 40 217 40 222C52 225 72 225 84 222C85 216 84 211 81 206C71 210 56 210 45 206Z', '#6f678b', '<path d="M60 200C66 210 64 220 62 228H92V200Z" fill="#433b5a"/>'],
    ['fl', 'M124 182C117 192 117 202 120 210C130 213 142 213 151 210C151 200 160 190 165 174', '#dd7f48', '<path d="M112 160V184C128 187 134 200 134 216H170V160Z" fill="#aa4e42"/>'],
    ['flh', 'M118 207C114 212 113 218 113 222C125 225 143 225 155 222C156 216 155 211 152 207C142 210 129 210 118 207Z', '#6f678b', '<path d="M133 200C138 210 136 220 134 228H160V200Z" fill="#433b5a"/>'])}
<path d="M50 152C54 126 80 114 104 116C118 117 132 119 144 126V144H100C97 138 90 137 85 137C76 135 72 142 72 151C72 163 62 163 61 153C60 147 54 146 50 152Z" fill="#45bd72"/>
<path d="M62 134C68 126 78 122 88 122" fill="none" stroke="#c9f7c4" stroke-width="5"/>
<ellipse cx="96" cy="178" rx="40" ry="34" fill="url(#${u}-glow)" stroke="none"/>
${draw(u, ['sf', 'M68 190V169C68 151 79 143 95 143C112 143 122 151 123 167V190L127 192C129 196 128 199 126 199H64C62 199 61 195 63 192Z', '#6f678b', '<path d="M102 140C112 148 117 156 117 169V188H60V204H132V140Z" fill="#433b5a"/>'])}
<path d="M75 188V170C75 157 83 150 95 150C107 150 115 157 115 170V188Z" fill="url(#${u}-fire)"/>
<path d="M80 188C76 178 84 172 84 164C89 168 90 174 90 177C94 170 97 164 95 157C104 164 105 172 104 178C107 176 108 172 108 169C113 176 112 184 109 188Z" fill="#ffe36b" stroke="none"/>
<path d="M85 153V188M95 151V188M105 153V188" fill="none" stroke-width="3.5"/>
<g data-part="head" style="transform-origin:140px 146px"><g transform="rotate(-5 150 130)">
${draw(u, ['fe', 'M184 98C189 85 201 79 214 81C214 96 203 107 188 108', '#a14a44'],
    ['fc', 'M160 82C162 76 162 72 160 67L180 62C180 68 182 74 186 80', '#a14a44'], ['fcr', 'M157 68C156 62 158 60 161 59L179 56C182 55 184 57 184 61C184 64 183 65 180 65L161 69C158 70 157 70 157 68Z', '#a14a44', '<path d="M150 50H190V59L156 65Z" fill="#ff7a3d"/>'],
    ['nc', 'M116 90C117 82 115 78 111 71L132 65C133 72 135 76 139 82', '#dd7f48', '<path d="M124 60L132 90H150V60Z" fill="#aa4e42"/>'], ['ncr', 'M108 72C106 67 107 64 110 63L131 57C134 56 136 58 137 62C138 66 136 67 133 68L112 74C110 75 109 75 108 72Z', '#f0a266', '<path d="M100 54H140V60L106 70Z" fill="#ff7a3d"/>'],
    ['ne', 'M114 101C102 90 86 88 70 98C78 114 96 122 114 118', '#dd7f48', '<path d="M110 111C100 102 88 99 77 101C86 111 98 116 110 111Z" fill="#aa4e42"/>'],
    ['h', 'M105 112C101 90 118 74 146 73C170 72 190 84 193 106C194 113 197 117 200 123C207 139 198 155 174 158C150 161 128 154 117 143C108 134 106 124 105 112Z', '#dd7f48',
      '<path d="M104 130C116 148 140 153 152 153L206 130V162H104Z" fill="#aa4e42"/><path d="M147 164C136 142 142 118 174 118C190 118 199 122 206 128V164Z" fill="#fad9a8"/><path d="M140 143C158 155 186 154 206 132V162H146Z" fill="#dfa67f"/><ellipse cx="121" cy="134" rx="8" ry="5" fill="#f0603f" opacity=".6"/>'])}

<path d="M105 104C109 82 126 71 146 71C172 70 190 82 194 102C191 107 185 105 183 98C181 92 176 92 175 98C174 109 165 109 164 98C163 92 157 92 156 98C155 114 144 114 143 100C142 93 136 93 134 97C131 105 124 104 123 98C119 94 114 108 105 104Z" fill="#45bd72"/>
<path d="M118 90C124 82 132 79 142 78M151 77H154" fill="none" stroke="#c9f7c4" stroke-width="5"/>
<ellipse cx="163" cy="127" rx="3" ry="4" stroke="none"/><ellipse cx="187" cy="126" rx="2.5" ry="4" stroke="none"/>
<path d="M155 138C166 145 181 145 193 136C192 149 183 154 174 153C164 153 157 148 155 138Z" fill="#7a1f3c"/><path d="M165 150C168 144 180 143 184 149C180 152 170 153 165 150Z" fill="#ff7d6b" stroke="none"/><path d="M181 142L188 139.5L186 146Z" fill="#fff" stroke="none"/>
<g data-part="eyes" style="transform-origin:154px 112px">
${eye(130, 116, .95, .97, 7, '#1f8f6b', '#6fe39a')}${eye(177, 110, .72, .9, -5, '#1f8f6b', '#6fe39a')}
</g>
</g></g>
</g>
</g>
</svg>`,
  evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<radialGradient id="${u}-fire" cx=".5" cy=".95" r=".95"><stop offset="0" stop-color="#fff3a0"/><stop offset=".35" stop-color="#ffb52e"/><stop offset=".7" stop-color="#ff5b3d"/><stop offset="1" stop-color="#8f1f3a"/></radialGradient>
</defs>
<g transform="translate(2.5 5) scale(.975)" fill="#2a1428" stroke="#2a1428" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:90px 12px" stroke="none">
<path d="M98 9C90 0 74 2 72 10C64 3 50 6 50 17C40 12 24 18 26 29C30 39 46 37 52 30C59 37 73 34 75 25C84 26 96 20 98 9Z" fill="#d9d2ef"/><path d="M26 28C36 31 42 27 49 27C56 28 62 25 69 21C78 21 90 15 98 9C94 20 84 26 75 25C73 34 59 37 52 30C46 37 30 39 26 28Z" fill="#a79fca"/>
<path d="M218 9C208 0 194 3 192 10C184 4 170 7 170 16C161 12 151 17 153 26C158 34 169 32 173 26C181 32 192 29 194 21C203 21 214 16 218 9Z" fill="#b9b1d8"/>
<path d="M60 47L64 42L67 47L63 52ZM128 26L131 21L134 26L131 31ZM182 40L184 36L187 40L184 44Z" fill="#ffb52e"/>
</g>
<g data-part="tail" style="transform-origin:28px 132px">
${draw(u, ['t', 'M36 122C20 122 14 108 20 94L12 92C2 114 12 136 30 138', '#a14a44'],
    ['t1', 'M16 96C1 86 1 62 12 44C22 56 28 78 20 96Z', '#45bd72', '<path d="M12 44C12 66 14 82 19 100H40V44Z" fill="#23876a"/><path d="M2 44H30V64L22 57L17 68L10 59L2 69Z" fill="#ff7a3d"/><path d="M2 44H30V54L18 52L12 60L2 56Z" fill="#ffd95a"/>'],
    ['t2', 'M17 96C20 76 34 66 54 65C48 84 36 97 17 96Z', '#45bd72', '<path d="M18 98C30 88 40 80 54 65V100Z" fill="#23876a"/><path d="M60 60V90L45 87L47 78L36 77L41 68L33 60Z" fill="#ff7a3d"/><path d="M60 60V80L49 75L50 68L42 60Z" fill="#ffd95a"/>'])}
</g>
<g data-part="leg" style="transform-origin:196px 160px">
${draw(u, ['ff', 'M176 158C198 152 222 158 228 175C231 186 224 195 218 204L193 198C198 191 196 186 190 186C182 188 174 190 168 186', '#a14a44', '<path d="M170 178C190 170 206 178 214 208H232V144Z" fill="#73303d"/>'],
    ['ffh', 'M192 191C185 199 180 207 180 214C190 220 210 223 223 219C227 213 228 205 224 197C212 199 202 197 192 191Z', '#5c5478', '<path d="M206 190C208 204 204 212 200 224H232V188Z" fill="#3a3350"/>'])}
</g>

<g data-part="body" style="transform-origin:110px 206px">
${draw(u, ['b', 'M20 152C16 126 28 106 52 96C66 90 72 70 88 56C104 42 130 40 150 54C190 70 214 112 208 150C204 180 184 198 156 198C126 202 104 190 88 178C62 174 24 184 20 152Z', '#dd7f48', '<path d="M14 160C40 170 62 150 58 100L150 54L210 110V200H20Z" fill="#aa4e42"/><path d="M27 130C30 116 38 107 50 102" fill="none" stroke="#f3aa6c" stroke-width="5"/>'],
    ['hl', 'M24 136C10 156 16 176 28 188C30 196 28 204 24 212L56 212C54 202 60 192 68 178C75 166 70 150 60 142', '#dd7f48', '<path d="M44 140C60 158 56 174 46 188C41 196 42 204 42 216H80V140Z" fill="#aa4e42"/>'],
    ['hh', 'M23 202C16 209 14 215 14 220C28 224 46 224 60 220C60 214 58 208 54 202C45 206 33 206 23 202Z', '#6f678b', '<path d="M38 198C42 208 40 218 38 226H66V198Z" fill="#433b5a"/>'],
    ['d', 'M132 192V152C132 128 146 114 164 114C184 114 198 128 198 150V188L202 192C204 198 202 202 199 202H128C126 202 126 196 128 194Z', '#6f678b', '<path d="M130 110H204V156C180 162 150 158 130 144Z" fill="#433b5a"/><path d="M186 120C194 134 193 150 193 160V193H120V210H210V110Z" fill="#433b5a"/>'],
    ['fl', 'M66 96C52 116 54 142 70 158C80 167 86 174 87 184C87 192 85 198 83 204L126 204C122 194 122 186 126 176C134 162 144 146 142 124C140 108 134 96 124 86', '#dd7f48', '<path d="M58 138C84 160 116 146 122 96L160 80V210H107C111 192 105 180 98 168C84 164 70 160 58 138Z" fill="#aa4e42"/><path d="M142 122C145 146 134 164 127 176C123 186 123 194 127 204" fill="none" stroke="#ff9a4d" stroke-width="8"/>'],
    ['flh', 'M82 196C74 205 71 215 71 222C90 227 118 227 137 222C137 214 133 204 127 196C113 203 96 203 82 196Z', '#6f678b', '<path d="M104 196C111 208 108 218 106 228H142V194Z" fill="#433b5a"/>'])}
<path d="M105 226C106 219 105 213 103 210" fill="none"/>
<path d="M141 192V154C141 134 151 122 165 122C181 122 190 134 190 152V192Z" fill="url(#${u}-fire)"/>
<path d="M146 192C142 180 152 172 150 158C158 164 160 172 160 180C164 170 168 162 165 150C176 160 178 172 176 182C180 178 182 172 181 166C188 176 188 184 184 192Z" fill="#ffe36b" stroke="none"/>
<path d="M153 124V192M167 120V192M181 124V192M141 160H190" fill="none" stroke-width="4.5"/>
<path d="M52 96C66 90 72 70 88 56C104 42 130 40 150 54L140 90C134 100 130 118 124 120C118 116 120 104 112 104C104 104 104 128 97 136C90 128 92 108 84 108C76 108 78 122 72 126C64 122 68 106 60 104C56 102 54 100 52 96Z" fill="#45bd72"/>
<path d="M64 98C74 90 78 76 88 66" fill="none" stroke="#c9f7c4" stroke-width="5"/>
<path d="M59 144L72 149L80 145L90 153L108 146L96 157L94 166L104 172L118 168L106 177L107 190L99 177L87 170L87 158L79 151L70 155ZM19 158L30 160L36 154L48 158L58 152L51 163L54 176L45 164L37 160L31 166Z" fill="#ffb52e" stroke="#7a2036" stroke-width="2.5"/>
<g data-part="head" style="transform-origin:150px 90px">
${draw(u, ['fc', 'M166 46C190 52 206 42 206 20L225 20C230 50 212 70 188 66', '#433b5a'], ['fcr', 'M200 20C199 11 201 8 204 8L227 8C231 8 232 12 232 20C232 25 230 26 227 26H205C201 26 200 25 200 20Z', '#5c5478', '<path d="M198 6H234V14C222 18 212 13 198 16Z" fill="#ff7a3d"/>'],
    ['nc', 'M144 42C122 52 102 42 102 20L80 22C78 60 104 82 134 78', '#6f678b', '<path d="M80 40C90 66 110 72 144 66V90H80Z" fill="#433b5a"/><path d="M84 28C86 42 92 52 100 58" stroke="#a9a2c6" stroke-width="5" fill="none"/>'],
    ['ncr', 'M73 22C72 12 74 9 78 9L104 7C108 7 110 10 110 18C110 24 109 26 105 26L80 28C75 28 73 27 73 22Z', '#8a82a8', '<path d="M71 6H111V15C98 19 86 13 71 18Z" fill="#ff7a3d"/><path d="M71 6H111V10C98 13 86 9 71 13Z" fill="#ffd95a"/>'],
    ['ne', 'M130 82C114 76 98 82 84 98C98 109 120 111 133 102', '#dd7f48', '<path d="M126 94C114 87 102 91 93 98C104 105 118 104 126 94Z" fill="#aa4e42"/>'],
    ['j', 'M142 108C148 130 168 147 192 150C208 151 224 147 229 135L226 118L160 106Z', '#aa4e42', '<path d="M140 114C152 134 170 146 192 149C208 151 222 146 229 136" fill="none" stroke="#ff9a4d" stroke-width="8"/>'],
    ['h', 'M126 74L129 58C136 44 152 37 171 37C190 37 203 46 208 60L213 77C218 84 228 88 234 96C240 106 239 119 231 126C224 131 212 129 200 128C186 128 174 130 162 134C148 126 136 112 130 100C124 90 124 82 126 74Z', '#dd7f48', `<path d="M122 94C144 108 164 118 184 118C200 118 226 118 240 106V136H130Z" fill="#aa4e42"/><path d="M190 134C182 120 184 104 196 97C206 90 222 89 236 92L240 134Z" fill="#fad9a8"/><path d="M184 118C202 124 224 122 240 108V136H188Z" fill="#dfa67f"/>`])}
<path d="M196 107C196 96 206 90 218 90C230 90 238 97 238 105C236 113 230 111 226 110C220 109 216 112 211 115C204 117 196 114 196 107Z" fill="#57506b"/>
<path d="M200 107C200 99 210 96 215 102C214 109 206 113 200 107Z" fill="#ff8a3d"/><path d="M226 101C228 96 234 98 235 104C232 107 227 106 226 101Z" fill="#ff8a3d"/>
<path d="M126 72L129 58C136 44 152 37 171 37C190 37 202 46 206 60C207 68 200 74 196 67C193 61 188 63 187 69C187 83 185 94 181 101C176 94 175 81 173 73C171 67 166 67 164 72C162 79 158 81 156 74C153 67 148 68 146 74C144 82 139 82 138 76C136 72 131 76 126 72Z" fill="#45bd72"/>
<path d="M138 56C146 48 156 45 166 45" fill="none" stroke="#c9f7c4" stroke-width="5"/>
<g data-part="eyes" style="transform-origin:170px 86px"><path d="M143 82L174 95C172 103 162 105 154 101C147 97 142 91 143 82Z" fill="#ffd23f"/><ellipse cx="161" cy="95" rx="2.5" ry="4.5" stroke="none"/><path d="M140 79L177 95" stroke-width="6"/><path d="M190 91L205 78C207 87 205 93 200 95C195 96 191 95 190 91Z" fill="#ffd23f"/><ellipse cx="199" cy="88" rx="2" ry="4" stroke="none"/><path d="M188 93L207 75" stroke-width="5.5"/><circle cx="153" cy="92" r="2" fill="#fff" stroke="none"/></g>
</g>
</g>
</g>
</svg>`,
};
