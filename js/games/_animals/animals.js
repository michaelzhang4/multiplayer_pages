// FINISHED: all 24 halves are drawn. Both games use this file as it is.
//
// Animals cut in two: every head fits every tail. An animal is drawn in a box of 520 × 300. The head lies left of x = 260, the tail
// right of it, and both meet at x = 260 between y = 120 (back) and y = 225 (belly). Feet stand on y = 268.
// Runs in Node too. No ids inside, so the same animal can be on the page many times.

const INK = '#12151d';
export const HEADS = ['hedgehog', 'vulture', 'rooster', 'owl', 'possum', 'cat', 'shark', 'tortoise', 'wolf', 'woodpecker', 'oyster', 'sloth'];
export const TAILS = ['hen', 'porcupine', 'monkey', 'elephant', 'lion', 'skunk', 'pangolin', 'crocodile', 'gecko', 'scorpion', 'lyrebird', 'beaver'];
export const isHead = (id) => HEADS.includes(id);
export const isTail = (id) => TAILS.includes(id);

// A drawing is a list of parts, from back to front. A part is a pair: what is drawn in ink and colour, and the line that the border in a
// player's colour follows. The border sticks out 8 beyond the ink.
const shape = (d, fill, rim = d) => [`<path d="${d}" fill="${fill}"/>`, `<path d="${rim}"/>`];
const ball = (x, y, r, fill) => [`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`, `<circle cx="${x}" cy="${y}" r="${r}"/>`];
const oval = (x, y, rx, ry, fill) => [`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`, `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`];
/** A line of ink, w wide. */
const stick = (d, w) => [`<path d="${d}" fill="none" stroke-width="${w}"/>`, `<path d="${d}" stroke-width="${w + 16}"/>`];
/** A line of colour, w wide, with ink around it. */
const rope = (d, w, fill, ink = 6) => { const [under, rim] = stick(d, w + ink * 2); return [under + bare(d, w, fill)[0], rim]; };
const leg = (x, w, fill) => shape(`M${x} 206V268H${x + w}V206`, fill);
const claw = (x) => rope(`M${x} 226V266M${x} 266H${x - 28}M${x} 266H${x + 24}`, 7, '#ffb02e', 4.5);
/** One shell of the oyster. The two meet in a line that runs to the middle and needs no border. */
const shell = (d, fill) => shape(`${d}H276`, fill, d);
// What lies inside the others has no border of its own.
const inside = (d, fill, w = 6) => [`<path d="${d}" fill="${fill}"${w === 6 ? '' : ` stroke-width="${w}"`}/>`, ''];
const patch = (d, fill) => [`<path d="${d}" fill="${fill}" stroke="none"/>`, ''];
const bare = (d, w, fill) => [`<path d="${d}" fill="none" stroke="${fill}" stroke-width="${w}"/>`, ''];
const mark = (d, w = 4) => [`<path d="${d}" fill="none" stroke-width="${w}"/>`, ''];
const spot = (x, y, r, fill) => [`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="none"/>`, ''];
const eye = (x, y, r = 8) => { const g = +(r * .35).toFixed(2); return [spot(x, y, r, INK)[0] + spot(+(x - g).toFixed(2), +(y - g).toFixed(2), g, '#fff')[0], '']; };

// The body runs on for 16 beyond the middle, where the other half covers it or the edge cuts it off.
const HEAD_ART = {
  hedgehog: [
    leg(196, 26, '#e9b98a'),
    shape('M276 120H252L243 93L228 113L214 78L200 106L174 80L172 112L142 98L150 130L124 134L148 160L140 226L260 225H276', '#7a4a2c'),
    shape('M168 134C134 136 100 160 62 188C54 196 62 210 78 208C112 222 150 228 196 226C216 200 204 146 168 134Z', '#f6d3a6'),
    ball(62, 194, 9, INK), eye(126, 172), mark('M90 208C102 212 114 208 122 202'),
  ],
  vulture: [
    claw(196),
    shape('M276 120H260C244 120 240 104 232 86C220 54 200 34 176 40C150 46 136 72 136 100C126 130 124 162 136 188C150 214 178 228 206 227L260 225H276', '#5f4fa3'),
    shape('M150 84C134 88 124 88 114 90C100 78 76 80 64 96C52 114 56 140 74 148C92 154 110 150 118 136C128 132 138 132 150 132Z', '#f5a493'),
    shape('M70 100C44 102 24 122 26 154C27 167 38 170 43 159C48 146 60 144 76 148C86 134 84 112 70 100Z', '#ffb02e'),
    shape('M160 52C144 44 130 54 132 68C118 74 116 90 126 98C114 106 116 122 128 126C124 140 136 150 150 144C160 152 176 144 176 130C188 122 190 98 178 84C178 68 172 56 160 52Z', '#f7ecd4'),
    eye(98, 118), mark('M84 106C94 100 108 102 116 108', 5), mark('M186 146C204 174 224 180 248 172', 5),
  ],
  rooster: [
    claw(196),
    shape('M116 58C100 30 124 22 132 40C132 12 160 12 158 38C176 20 192 40 172 64Z', '#c4213b'),
    shape('M276 120H260C222 120 204 108 194 80C184 52 160 44 138 50C108 60 104 90 114 110C124 132 118 142 120 160C124 206 160 228 204 228L260 225H276', '#fff3dc'),
    shape('M110 74L70 90L112 102Z', '#ffb02e'), shape('M108 104C96 116 100 134 112 134C124 132 124 116 118 106Z', '#c4213b'),
    eye(138, 82), mark('M168 164C184 190 214 196 240 184', 5),
  ],
  owl: [
    claw(178),
    shape('M276 120H260C250 120 242 116 236 108C242 88 240 72 234 58L246 20C222 42 192 54 160 54C128 54 96 42 72 20L84 60C72 82 74 108 86 126C84 160 96 196 128 216C144 225 160 227 176 227L260 225H276', '#a8693b'),
    spot(134, 98, 37, '#f6ddb0'), spot(134, 98, 25, '#ffd23f'), eye(134, 98, 14),
    inside('M86 136C84 164 96 196 128 216C136 221 144 224 152 226C170 210 174 184 160 162C146 140 110 132 86 136Z', '#f6ddb0'),
    shape('M96 86C74 92 60 110 66 130C82 130 98 120 104 106Z', '#ffb02e'),
    mark('M110 166L122 176L134 166M120 194L132 204L144 194', 5),
    inside('M198 136C186 176 206 208 250 206C240 196 238 188 238 180C226 176 222 168 222 158C210 156 202 148 198 136Z', '#7f4b28'),
  ],
  possum: [
    leg(192, 28, '#f4b3b8'),
    shape('M276 120H260C244 120 232 114 222 108L214 88L202 98L194 74L170 80L150 190C152 206 160 220 172 226L260 225H276', '#aaa3bb'),
    shape('M108 128L146 144V174L116 172C110 158 110 142 108 128Z', '#8e2340'),
    shape('M66 120L77 144L90 124M96 128L107 152L120 134M84 176L94 153L108 174', '#fff'),
    shape('M162 78C146 56 156 30 184 30C212 30 220 62 202 84Z', '#4a4458'), spot(184, 58, 13, '#ff9db0'),
    shape('M190 100C186 78 166 64 142 66C110 70 76 82 48 94C36 100 38 116 50 118C84 120 120 128 144 146C138 164 114 168 90 170C74 172 74 192 90 194C122 200 152 198 170 180C186 160 194 130 190 100Z', '#fbf7f2'),
    ball(46, 104, 9, '#ff9db0'), eye(134, 98),
  ],
  cat: [
    leg(194, 28, '#d8701f'),
    shape('M276 120H260C232 121 206 116 184 104L128 140C130 176 148 212 176 226L260 225H276', '#f08a32'),
    patch('M203 122L213 154L224 123ZM231 123L241 164L251 123Z', '#b8541a'),
    shape('M190 226C146 228 100 214 84 194C76 180 86 164 102 170C110 174 116 184 128 190C142 196 156 194 164 188', '#f08a32'),
    rope('M70 114L30 102M68 126L26 128M72 136L34 152', 4, '#fff', 4),
    shape('M88 74L86 26L122 50C134 47 146 47 158 52L192 30L188 84C198 116 174 146 138 148C102 150 72 134 74 106C75 92 80 82 88 74Z', '#f08a32'),
    patch('M118 55L125 67L131 52ZM134 51L141 75L148 51ZM151 52L156 67L163 55Z', '#b8541a'),
    shape('M74 106C60 112 60 132 74 138C90 144 110 140 114 126C112 110 90 102 74 106Z', '#fff0d8'),
    eye(126, 94), mark('M110 86C118 80 134 80 142 86', 5),
    inside('M57 105H79L70 116Z', '#ff8fa0', 5), mark('M70 118C72 128 82 130 92 124'),
  ],
  shark: [
    shape('M168 208C168 234 158 254 134 268H196C212 254 222 234 226 208Z', '#3a6db3'),
    shape('M276 120H260C252 120 246 119 240 117C232 92 230 66 240 36C212 44 192 70 184 100C150 86 112 86 76 100C54 108 36 118 26 132C24 144 32 150 44 151L68 154L84 190C120 214 170 226 210 227L260 225H276', '#4b86d1'),
    inside('M276 190H260C214 192 170 186 140 172L84 190C120 214 170 226 210 227L260 225H276', '#eef4fb'),
    inside('M68 154C94 154 122 160 140 172C124 186 104 192 84 190Z', '#8e2340'),
    inside('M76 154L84 168L94 156L102 171L112 160L119 174L128 166', '#fff', 4),
    eye(110, 124), mark('M94 112C102 106 116 106 126 112', 5), mark('M178 140C172 150 172 162 178 172M198 140C192 150 192 164 198 175', 5),
  ],
  tortoise: [
    leg(188, 38, '#a9c46c'),
    shape('M176 206C140 214 116 190 112 158C108 140 90 146 74 140C48 130 50 92 80 86C114 80 138 100 142 132C146 160 160 172 180 170Z', '#b9d17c'),
    shape('M276 120H260C214 104 170 130 160 196L260 206H276', '#5f7f38', 'M276 120H260C214 104 170 130 160 196'),
    mark('M276 164H260C230 158 200 160 172 158M214 122C206 146 206 176 210 200', 5),
    shape('M276 206H260L160 196C156 214 164 226 182 226L260 225H276', '#ecdba6', 'M160 196C156 214 164 226 182 226L260 225H276'),
    eye(82, 110, 7), mark('M72 102C80 98 90 98 96 104M66 128C76 132 86 130 92 126'),
  ],
  wolf: [
    leg(180, 32, '#6d7690'),
    shape('M276 120H260C224 122 204 114 194 98L190 42L160 74L130 44L126 88C108 98 86 104 62 108C48 112 50 132 64 136C86 144 108 148 124 148C128 180 142 212 172 226L260 225H276', '#8c95ad'),
    inside('M124 148C150 146 168 132 172 116C190 150 190 190 172 226C146 212 128 180 124 148Z', '#e8ebf4'),
    oval(62, 114, 11, 9, INK),
    eye(134, 104), mark('M72 134C90 134 102 130 112 122'),
  ],
  woodpecker: [
    claw(196),
    shape('M126 58C140 34 176 18 228 18C214 28 212 34 220 42C208 44 206 52 210 60C196 60 186 72 178 82Z', '#d8263c'),
    shape('M276 120H260C226 120 206 106 192 80C180 56 150 46 130 58C112 70 112 92 126 104C138 118 130 134 126 154C122 200 160 228 204 228L260 225H276', '#3656a3'),
    inside('M118 88C140 86 158 94 158 118C158 142 172 160 164 190C160 202 150 208 143 204C131 192 124 175 126 154C130 134 138 118 126 104C121 99 118 94 118 88Z', '#f8f4ea'),
    shape('M118 66L22 84L120 98C126 88 126 76 118 66Z', '#ffc65c'),
    spot(147, 74, 14, '#f8f4ea'), eye(144, 75, 7), mark('M176 160C190 188 216 196 242 184', 5),
  ],
  oyster: [
    shell('M276 225H260C242 225 238 234 230 246C220 260 210 268 190 268H112C70 262 40 232 26 196C36 204 46 206 56 200C66 208 78 208 88 200C98 208 110 208 120 200C130 206 142 206 150 198C160 204 172 202 180 194C190 198 202 194 210 186L236 172', '#8f7fb0'),
    mark('M66 228C76 236 88 236 98 228C108 236 120 236 130 228C140 234 152 234 160 226C170 232 182 230 190 222', 5),
    shape('M238 172C214 156 186 150 160 152C144 142 124 148 120 160C110 168 108 182 116 192C126 206 142 206 150 198C160 204 172 202 180 194C190 198 202 194 210 186Z', '#ff9fb6'),
    ball(96, 176, 23, '#fffaf0'), patch('M112 164C118 178 108 194 90 195C76 195 78 190 88 188C102 185 110 177 112 164Z', '#d9c8f0'),
    shell('M276 120H260C246 120 238 114 232 104C234 92 228 84 218 80C216 66 206 58 194 58C186 44 172 38 158 42C146 34 134 34 124 38C80 44 42 74 28 112C38 120 50 120 58 112C66 122 78 124 88 116C96 128 108 130 118 122C126 134 138 136 148 128C156 140 168 142 178 134C184 146 196 150 206 144L236 172', '#a898cc'),
    eye(88, 86), mark('M76 72C84 66 96 66 104 72', 5),
    mark('M124 92C132 104 144 106 154 98C162 110 174 112 184 104C190 116 202 120 212 114M150 64C156 76 168 80 178 72C184 84 196 90 206 84', 5),
  ],
  sloth: [
    leg(196, 34, '#8a7254'),
    shape('M276 120H260C244 120 234 108 218 108L150 150C144 182 154 218 182 227L260 225H276', '#a58c66'),
    rope('M88 154C66 138 42 146 32 168M92 164C72 156 54 166 50 186M100 172C86 170 74 182 74 200', 9, '#f6ead0', 4),
    shape('M214 172C186 186 140 186 104 178C86 174 80 160 86 148C92 138 106 138 118 144C136 152 156 150 176 142', '#a58c66'),
    ball(170, 104, 52, '#a58c66'),
    inside('M168 66C140 62 120 82 120 106C120 130 142 148 168 146C192 144 208 128 206 104C204 82 190 68 168 66Z', '#f0dcb4'),
    inside('M146 88C162 80 190 88 208 110C192 116 162 112 148 104C140 100 140 92 146 88Z', '#7a5538'),
    eye(158, 96), ball(122, 106, 8, INK), mark('M130 124C142 134 160 134 172 126'),
  ],
};
const TAIL_ART = {
  hen: [
    claw(312),
    shape('M350 150C336 110 342 64 362 38C384 40 392 62 390 84L380 160Z', '#a5382a'),
    shape('M366 154C364 110 382 68 412 48C430 58 430 82 420 100L388 168Z', '#a5382a'),
    shape('M376 164C384 124 412 96 446 90C458 104 448 124 436 136L394 184Z', '#a5382a'),
    shape('M244 120H260C296 120 322 132 352 126C376 122 402 140 402 170C402 204 362 228 312 228C292 228 276 225 260 225H244', '#d2562f'),
    inside('M270 160C290 136 338 136 380 158C372 170 360 176 348 174C342 188 328 192 316 186C306 198 290 196 280 188C272 180 268 170 270 160Z', '#eb8a52'),
    oval(426, 246, 18, 22, '#fff3dc'),
  ],
  porcupine: [
    leg(292, 30, '#75698c'),
    shape('M277 127L282 82L298 29L303 84L299 129', '#f6ead0'), inside('M286 69L298 29L302 71Z', '#57506e'),
    shape('M302 122L319 75L350 21L339 82L322 130', '#f6ead0'), inside('M327 62L350 21L342 68Z', '#57506e'),
    shape('M325 126L355 82L400 34L372 94L343 138', '#f6ead0'), inside('M366 71L400 34L379 80Z', '#57506e'),
    shape('M345 138L385 102L441 66L399 118L359 154', '#f6ead0'), inside('M398 93L441 66L409 105Z', '#57506e'),
    shape('M357 154L406 129L470 107L415 147L367 174', '#f6ead0'), inside('M421 124L470 107L428 138Z', '#57506e'),
    shape('M364 173L415 162L481 157L420 182L368 195', '#f6ead0'), inside('M431 161L481 157L435 177Z', '#57506e'),
    shape('M352 188L400 192L462 208L398 213L350 208', '#f6ead0'), inside('M417 196L462 208L415 212Z', '#57506e'),
    shape('M244 120H260C306 108 354 122 370 158C382 192 350 226 304 227L260 225H244', '#57506e'),
    mark('M284 150L300 140M314 158L332 150M288 186L306 178M322 192L340 186', 6),
  ],
  monkey: [
    leg(290, 28, '#b5652f'),
    shape('M274 268C270 252 282 244 296 246H322V268Z', '#f2c08d'),
    rope('M340 160C386 196 442 194 436 146C432 112 398 104 398 70C398 42 424 26 448 34C470 42 470 70 450 76', 14, '#b5652f'),
    shape('M244 120H260C304 112 350 122 364 160C370 196 340 227 300 227L260 225H244', '#b5652f'),
    inside('M334 206C316 196 308 178 320 170C328 166 334 172 336 178C340 172 348 168 354 174C362 184 350 200 334 206Z', '#ff9db0', 5),
    shape('M424 88C450 96 480 84 492 54C500 58 504 66 500 76C490 106 452 120 422 104C418 98 418 92 424 88Z', '#ffd23f'),
  ],
  elephant: [
    leg(318, 64, '#7f93c4'),
    rope('M432 122C466 136 484 164 484 196', 8, '#a3b6e2', 5),
    shape('M476 192C490 188 500 198 496 212C494 224 486 232 478 238C470 226 466 202 476 192Z', '#5b6b94'),
    shape('M244 120H260C282 118 296 94 330 88C346 85 360 86 376 90C424 98 448 136 448 190V268H374V236C356 230 320 228 260 225H244', '#a3b6e2'),
    inside('M378 268C378 254 396 254 396 268ZM400 268C400 252 420 252 420 268Z', '#f6ead0', 4),
    mark('M384 224C402 232 424 232 440 224M372 126C396 128 414 140 422 160', 5),
  ],
  lion: [
    rope('M352 154C404 186 456 166 438 124C430 106 410 106 408 88', 12, '#f3b13f'),
    shape('M400 98C382 76 390 40 422 26C444 16 470 14 494 22C482 28 476 34 476 42C484 46 494 48 502 46C496 60 486 66 474 66C476 74 480 80 488 84C464 106 424 116 400 98Z', '#8a431d'),
    mark('M408 82C408 60 424 46 448 42', 5),
    shape('M244 120H260C300 112 348 116 366 150C380 178 374 206 364 230L354 268H290C286 254 296 246 312 244C314 236 310 230 304 226L260 225H244', '#f3b13f'),
    mark('M314 176C326 160 348 164 356 186M306 268V256M322 268V256', 5),
  ],
  skunk: [
    leg(290, 30, '#443f64'),
    shape('M346 206C362 226 396 232 414 220C434 228 462 218 468 200C486 194 498 172 492 154C506 138 506 112 492 98C496 78 482 56 464 50C456 30 430 18 410 24C386 12 356 24 338 54C362 46 388 54 392 78C396 104 370 122 350 150Z', '#57527e'),
    inside('M362 188C404 206 440 196 454 160C466 126 456 78 426 54C410 42 392 36 372 40C400 48 416 70 412 96C408 122 384 140 362 160Z', '#f8f4ea'),
    shape('M244 120H260C302 112 350 126 362 162C370 196 340 227 300 227L260 225H244', '#57527e'),
    inside('M244 120H260C302 112 350 126 362 162C338 142 300 142 244 144', '#f8f4ea'),
  ],
  pangolin: [
    leg(286, 36, '#e2b27c'),
    shape('M244 120H260C326 108 368 136 388 172C406 206 446 210 500 184C486 238 424 258 366 238C336 228 300 226 260 225H244', '#c98f4e'),
    ...[[264, 132], [296, 136], [330, 154], [264, 166], [300, 170], [336, 188], [372, 200], [408, 206], [268, 198], [306, 202]].map(([x, y]) => inside(`M${x} ${y}C${x} ${y + 26} ${x + 34} ${y + 26} ${x + 34} ${y}`, '#e3b06c', 4)),
  ],
  crocodile: [
    leg(286, 38, '#3b8a4b'),
    shape('M244 120H260L274 96L292 120L310 98L326 124L346 104L360 132L382 118L392 146L414 138L422 164L446 160L450 184L504 208C452 232 380 234 330 228L260 225H244', '#4da35c'),
    inside('M244 196H260C330 198 420 202 504 208C452 232 380 234 330 228L260 225H244', '#cfe6a4'),
  ],
  gecko: [
    leg(284, 30, '#ffd23f'),
    rope('M334 184C384 246 478 222 474 160C470 112 410 112 408 152C408 178 440 180 442 158', 28, '#ffd23f'),
    shape('M244 120H260C312 114 356 142 360 182C360 214 320 228 260 225H244', '#ffd23f'),
    bare('M334 184C346 199 362 210 378 215', 28, '#ffd23f'),
    spot(292, 148, 10, '#7a4fd0'), spot(326, 166, 11, '#7a4fd0'), spot(290, 190, 8, '#7a4fd0'), spot(420, 210, 9, '#7a4fd0'), spot(466, 178, 8, '#7a4fd0'), spot(440, 126, 7, '#7a4fd0'),
  ],
  scorpion: [
    stick('M290 222L282 268M322 222L330 268M350 210L372 262', 12),
    shape('M244 120H260C306 112 350 132 362 166C366 204 330 228 260 225H244', '#8f2f63'),
    ball(384, 176, 30, '#a83a74'), ball(424, 152, 28, '#a83a74'), ball(446, 114, 26, '#a83a74'), ball(440, 74, 23, '#a83a74'), ball(410, 48, 20, '#a83a74'),
    shape('M400 34C376 28 356 46 350 76C366 62 384 64 398 66Z', '#ffc65c'),
    mark('M290 122C298 152 298 190 290 222M326 132C334 158 334 190 326 216', 5),
  ],
  lyrebird: [
    claw(306),
    ...['M347 154Q348 114 364 82', 'M349 155Q364 114 388 76', 'M351 156Q378 114 411 76', 'M353 157Q392 122 428 88', 'M355 158Q404 130 442 104'].map((d) => rope(d, 5, '#f8f4ea', 4)),
    rope('M342 162C346 136 314 112 328 88C342 66 386 78 390 52C392 28 360 18 350 38', 14, '#f08a32'),
    rope('M352 168C378 150 426 158 446 124C460 98 442 78 460 66C478 56 496 74 486 90', 14, '#f08a32'),
    shape('M244 120H260C300 114 344 124 358 152C366 190 336 227 300 227L260 225H244', '#2f8f8a'),
    mark('M276 160C292 186 320 192 344 178', 5),
  ],
  beaver: [
    leg(294, 24, '#6b3a22'),
    shape('M262 268C262 256 274 248 288 250H324V268Z', '#e08a3c'),
    mark('M276 266L284 253M292 266L298 253'),
    shape('M362 196C384 158 434 124 474 130C512 138 516 182 488 204C454 230 396 238 366 214Z', '#5f5470'),
    mark('M442 133L506 165M411 147L499 192M387 165L477 211M368 186L444 225M378 221L418 143M405 228L455 130M436 226L483 133M472 214L503 153'),
    shape('M244 120H260C312 104 370 122 382 168C390 206 350 228 308 228L260 225H244', '#8a4b2d'),
    mark('M290 196C292 168 330 158 350 182', 5),
  ],
};

const head = (id) => HEAD_ART[isHead(id) ? id : HEADS[0]];
const tail = (id) => TAIL_ART[isTail(id) ? id : TAILS[0]];
const join = (parts, i) => parts.map((part) => part[i]).join('');

/** The drawing of one half without an <svg> around it. Something that is not in the list gives the first of the list. */
export const headArt = (id) => join(head(id), 0);
export const tailArt = (id) => join(tail(id), 0);

const ROUND = 'stroke-linejoin="round" stroke-linecap="round"';
const colour = (seat) => (seat === 0 || seat === 1 ? `var(--p${seat})` : '#f5f0e6');
const inked = (parts) => `<g stroke="${INK}" stroke-width="6" ${ROUND}>${join(parts, 0)}</g>`;
const border = (parts, seat) => `<g fill="none" stroke="${colour(seat)}" stroke-width="22" ${ROUND}>${join(parts, 1)}</g>`;
// An inner <svg> cuts off what crosses the middle, without needing an id. The style keeps a page's own rules for svg from changing it.
const cut = (from, to, art) => `<svg x="${from}" y="0" width="${to - from}" height="300" viewBox="${from} 0 ${to - from} 300" style="width:${to - from}px;height:300px;overflow:hidden">${art}</svg>`;

/**
 * A whole animal, or one half of it when the other id is null.
 * owners: [seat of the head, seat of the tail] draws a border in each player's colour; an entry that is not 0 or 1 gives a pale border.
 * flip: looks to the right. The two halves are <g data-half="head"> and <g data-half="tail">, so a game can move them.
 */
export function animalSVG(headId, tailId, options) {
  const { owners = null, flip = false, cls = '' } = options ?? {};
  // Where two edges only touch, the page shines through as a thin line. So the tail goes on for 16 under the head, and the head's border
  // ends 2 before its ink, or a trace of the border's colour would stay there.
  const whole = headId !== null && tailId !== null;
  const halves = [
    tailId === null ? '' : `<g data-half="tail">${cut(whole ? 244 : 260, 520, (owners ? border(tail(tailId), owners[1]) : '') + inked(tail(tailId)))}</g>`,
    headId === null ? '' : `<g data-half="head">${owners ? cut(0, whole ? 258 : 260, border(head(headId), owners[0])) : ''}${cut(0, 260, inked(head(headId)))}</g>`,
  ].join('');
  return `<svg class="animal${typeof cls === 'string' && /^[\w -]+$/.test(cls) ? ` ${cls}` : ''}" viewBox="0 0 520 300" aria-hidden="true">${flip ? `<g transform="matrix(-1 0 0 1 520 0)">${halves}</g>` : halves}</svg>`;
}

/** The chick that a hen sends ahead. */
export const CHICK_SVG = `<svg class="animal" viewBox="0 0 120 120" aria-hidden="true"><g stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M50 98V112M70 98V112" fill="none"/><circle cx="60" cy="62" r="38" fill="#ffd95e"/><path d="M24 58L8 66L25 74Z" fill="#ff9f3e"/><path d="M62 66C74 82 92 76 94 60" fill="none"/><circle cx="44" cy="52" r="5" fill="${INK}" stroke="none"/></g></svg>`;
