// Sporling → Shroomurai → Mushogun
export default { name: 'Mushogun', final: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg"><defs>
<linearGradient id="${u}-bg" x1="0" y1="0.4" x2="1" y2="0.55"><stop offset=".25" stop-color="#1f7d5a"/><stop offset=".5" stop-color="#5fd86a"/><stop offset=".75" stop-color="#e4ff9a"/></linearGradient>
<radialGradient id="${u}-sp"><stop offset="0" stop-color="#f8ffc0"/><stop offset=".6" stop-color="#c8ff6a"/><stop offset="1" stop-color="#86d94a"/></radialGradient>
<radialGradient id="${u}-gl"><stop offset="0" stop-color="#d8ff8a" stop-opacity="0.7"/><stop offset="1" stop-color="#7dff5a" stop-opacity="0"/></radialGradient>
<g id="${u}-k"><clipPath id="${u}-kbc"><path id="${u}-kb" d="M-11-30l3-36l-7-6l9-4l2-22l-7-6l9-4l2-14l-5-6l6-2l4-16q9.3 24.2 12 50q3.6 33.3-4 66z"/></clipPath><use href="#${u}-kb" fill="url(#${u}-bg)"/><g clip-path="url(#${u}-kbc)"><path d="M2-30Q7-86 5-126" fill="none" stroke="#1f7d5a" stroke-width="3"/></g><use href="#${u}-kb" fill="none" stroke="#1d1830" stroke-width="4"/></g>
<g id="${u}-p"><clipPath id="${u}-ppc"><path id="${u}-pp" d="M-29 0q-.2-13.9 11-22q8.1-5.9 18-5q9.9-.9 18 5q11.2 8.1 11 22q-12.8 10-29 10q-16.2 0-29-10z"/></clipPath><use href="#${u}-pp" fill="#d83e50"/><g clip-path="url(#${u}-ppc)"><path d="M6-30l34 0l0 42l-36 0q10-8.7 10-22q0-11.6-8-20z" fill="#8b2152"/><path d="M-20-8q.8-6.7 6-11q5.2-4.4 12-4q-5.3 3.3-8 9q-2.2 4.8-2 10z" fill="#ff8c7a"/><path d="M-34-5q15.5 10 34 10q18.5 0 34-10l0 19l-68 0z" fill="#fdeacb"/></g><use href="#${u}-pp" fill="none" stroke="#1d1830" stroke-width="4"/></g>
</defs>
<g stroke-linecap="round" stroke-linejoin="round">
<g data-part="body" style="transform-origin:118px 222px">
<g data-part="wing" style="transform-origin:78px 150px"><use href="#${u}-k" transform="translate(67 150) rotate(-37) scale(.72)"/><use href="#${u}-k" transform="translate(70 150) rotate(-16)"/></g>
<g data-part="wing-far" style="transform-origin:160px 150px"><use href="#${u}-k" transform="translate(173 150) scale(-1 1) rotate(-37) scale(.72)"/><use href="#${u}-k" transform="translate(170 150) scale(-1 1) rotate(-16)"/></g>
<g data-part="tail" style="transform-origin:84px 126px">
<clipPath id="${u}-tc"><path id="${u}-t" d="M150 120q-39.1-19.7-80-4q-20.7 8-36 24q-4.7 8.7-14 12q-8.5 3-17 0q8.2 6.2 11 16q1.7 5.9 1 12q-2 11.9-11 20q7 1.8 14 0q4.8-1.2 9-4q6.5 9.7 1 20q9.9 1.8 18-4q5.4-3.9 8-10q32.9 4.1 66 4q31.1-.1 62-4q16 .1 30 8q-6-6.9-6-16q0-9.1 6-16q-11.4-3.7-20-12q-15.3-14.7-16-36z"/></clipPath><use href="#${u}-t" fill="#4fc562"/><g clip-path="url(#${u}-tc)"><path d="M0 176q16.3 3.5 30-6q9.8-6.8 14-18q7.9-1.4 16-2q10-.7 20 0l140 0l0 70l-220 0z" fill="#1f7d5a"/><path d="M58 152Q50 180 28 196" fill="none" stroke="#1d1830" stroke-width="3"/></g><use href="#${u}-t" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<g data-part="leg" style="transform-origin:150px 186px">
<clipPath id="${u}-l2c"><path id="${u}-l2" d="M128 176l40-2q15.7 9.7 18 28l-6 8q10.9-7.9 20 2q3.9 4.2 4 10l-62 0l0-18z"/></clipPath><use href="#${u}-l2" fill="#5a3346"/><g clip-path="url(#${u}-l2c)"><path d="M160 170l16 6l10 28l-16 2z" fill="#94603f"/></g><use href="#${u}-l2" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<g data-part="leg" style="transform-origin:84px 186px">
<clipPath id="${u}-l1c"><path id="${u}-l1" d="M110 176l-40-2q-15.7 9.7-18 28l6 8q-10.9-7.9-20 2q-3.9 4.2-4 10l62 0l0-18z"/></clipPath><use href="#${u}-l1" fill="#94603f"/><g clip-path="url(#${u}-l1c)"><path d="M110 176q-12.8-1.1-22 8q-10.1 10-8 24l-46 8l0 10l66 0z" fill="#5a3346"/></g><use href="#${u}-l1" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<clipPath id="${u}-bc"><path id="${u}-b" d="M76 122q-6 13.4-6 28q0 19.4 10 36l78 0q10-16.6 10-36q0-14.6-6-28z"/></clipPath><use href="#${u}-b" fill="#94603f"/><g clip-path="url(#${u}-bc)"><path d="M166 118l-38 6l-8 68l50 0z" fill="#5a3346"/><path d="M70 152q50 14 98-2" fill="none" stroke="#1d1830" stroke-width="3"/></g><use href="#${u}-b" fill="none" stroke="#1d1830" stroke-width="5"/>
<use href="#${u}-p" transform="translate(66 202) scale(0.84)"/><use href="#${u}-p" transform="translate(172 202) scale(0.84)"/><use href="#${u}-p" transform="translate(77 188) scale(0.84)"/><use href="#${u}-p" transform="translate(161 188) scale(0.84)"/>
<path d="M74 162q19.7 14.1 44 14q25.7-.1 46-16l2 11q-20.5 18.3-48 18q-24.8-.3-44-16z" fill="#4fc562" stroke="#1d1830" stroke-width="4"/>
<use href="#${u}-p" transform="translate(47 164)"/><use href="#${u}-p" transform="translate(48 148)"/><use href="#${u}-p" transform="translate(52 132)"/><use href="#${u}-p" transform="translate(192 164)"/><use href="#${u}-p" transform="translate(191 148)"/><use href="#${u}-p" transform="translate(187 132)"/>
<g data-part="head" style="transform-origin:118px 116px">
<path d="M70 80l-2 34l26 8q10.9 10.4 26 10q15.6-.4 26-12l24-8l-4-32z" fill="#22143c"/>
<g data-part="eyes" style="transform-origin:124px 104px">
<circle cx="106" cy="104" r="18" fill="url(#${u}-gl)"/><circle cx="142" cy="102" r="16" fill="url(#${u}-gl)"/><path d="M90 97q18 0 30 13-18 5-30-13zM130 110q7-13 24-15-4 16-24 15z" fill="#c8ff6a"/><path d="M102 101q5 5 4 9-6-4-4-9zM143 100q4 4 0 9-4-5 0-9z" fill="#fff"/>
</g>
<clipPath id="${u}-scc"><path id="${u}-sc" d="M70 108q18.6 22.7 48 22q30.6-.8 48-26l10 13l-8 17q-19.7 23-50 22q-27.8-.9-46-22l-8-14z"/></clipPath><use href="#${u}-sc" fill="#4fc562"/><g clip-path="url(#${u}-scc)"><path d="M60 124q24.5 22.8 58 22q36.1-.8 60-28l0 48l-118 0z" fill="#1f7d5a"/></g><use href="#${u}-sc" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-c3c"><path id="${u}-c3" d="M48 64q7.6 9.9 20 8q17.2-2.6 18-20q15.6-9.8 34-10q17-.2 32 8q2.5 15.5 18 18q14.3 2.3 22-10q2.5 9.4-2 18c-3.1 5.9-8.2 8.8-14 12c-4.7 2.6-8.8 6.1-14 5q-7-1.5-10-8l-6 11q-13.9 2.7-28 3c-10.8 .2-19.4 0-30-2c-9.6-1.8-18.3-1.9-26-8q-12.2-9.6-14-25z"/></clipPath><use href="#${u}-c3" fill="#d83e50"/><g clip-path="url(#${u}-c3c)">
<path d="M38 72q20.5 6.5 42 8q21.1 1.5 42-2q27.4 10.8 54-2q15.9-7.6 26-22l0 56l-164 0z" fill="#8b2152"/>
<path d="M56 78q7.4-.6 14-4q12.8-6.6 18-20q10.1-18.1 16 0q2.2 6.7-4 10q-4.8 11.2-16 16q-14.5 6.2-28-2z" fill="#ff8c7a"/>
<path d="M36 76q21 9.5 44 12q22.2 2.4 44-2q26.6 6.1 52-4q15.7-6.3 28-18l0 46l-168 0z" fill="#fdeacb"/>
<g fill="url(#${u}-sp)" stroke="#8b2152" stroke-width="2.500"><ellipse cx="116" cy="73" rx="12" ry="7.5"/><ellipse cx="158" cy="71" rx="9" ry="6" transform="rotate(12 158 71)"/><ellipse cx="74" cy="77" rx="7" ry="4.5" transform="rotate(-18 74 77)"/></g>
</g><use href="#${u}-c3" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M70 90l2-5M94 95l1-5M122 97v-5M176 85l-2-5" fill="none" stroke="#d6a698" stroke-width="2.5"/>
<clipPath id="${u}-c2c"><path id="${u}-c2" d="M68 38q6.4 10.1 18 7q12.2-3.3 12-16q10-6.8 22-7q11.9-.2 22 6q1.2 13 14 15q12.9 2.1 18-10q2.7 9.2-3 17c-3.6 4.9-9.3 5.7-15 8c-12.2 4.8-22.9 5-36 5c-13.1 0-25.1 2.2-36-5q-11.2-7.4-16-20z"/></clipPath><use href="#${u}-c2" fill="#d83e50"/><g clip-path="url(#${u}-c2c)">
<path d="M58 48q16.8 3.8 34 4q14.1 .2 28-2q18 5.5 36 0q16.5-5.1 28-18l0 42l-126 0z" fill="#8b2152"/>
<path d="M74 51q6.4-1.6 12-5q8.4-5 14-13q8.1-14.7 13 0q2.8 8.4-6 9q-4.9 7.1-13 10q-10.2 3.6-20-1z" fill="#ff8c7a"/>
<path d="M58 49q16 8.3 34 10q15.2 1.4 30-2q19.4 3 38-3q14.3-4.6 26-14l0 40l-128 0z" fill="#fdeacb"/>
<g fill="url(#${u}-sp)" stroke="#8b2152" stroke-width="2.500"><ellipse cx="124" cy="45" rx="10" ry="6"/><ellipse cx="152" cy="46" rx="6" ry="4.5" transform="rotate(14 152 46)"/></g>
</g><use href="#${u}-c2" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M92 62l1-5M120 63v-5M148 60l-1-5" fill="none" stroke="#d6a698" stroke-width="2.5"/>
<clipPath id="${u}-c1c"><path id="${u}-c1" d="M86 33q13.9 10.2 14-7q0-5.6-5-8q-7.4 2.4-13-3q1.5-6 7-9q7.8-4.2 15 1q8.7-2.4 16 3q5.6 4.2 7 11q3.8 6.6 11 9q7.7 2.6 15-1q-2.2 5.9-7 10c-7.2 6.2-16.5 3.8-26 4c-8 .2-14.7 1-22-2q-6.8-2.8-12-8z"/></clipPath><use href="#${u}-c1" fill="#d83e50"/><g clip-path="url(#${u}-c1c)">
<path d="M84 30q21.2 53.7 44 6q5.4-11.3-1-22l33 6l0 30l-76 0z" fill="#8b2152"/>
<path d="M82 29q16.8 9.2 36 9q20.5-.2 38-11l0 23l-74 0z" fill="#fdeacb"/>
<path d="M88 13q4.1-5.6 11-6q7.2-.4 12 5q-6.1-6.1-11 1q-1.9 2.8-1 6z" fill="#ff8c7a"/>
<g fill="url(#${u}-sp)" stroke="#8b2152" stroke-width="2.500"><ellipse cx="113" cy="23" rx="5.5" ry="4.5"/></g>
</g><use href="#${u}-c1" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<g data-part="arm" style="transform-origin:118px 146px">
<clipPath id="${u}-gc"><path id="${u}-g" d="M106 166l0 16l-7 5l8 4l0 15l-6 5l8 3l11 11q8.8-9.1 13-21q6.7-19 0-38z"/></clipPath><use href="#${u}-g" fill="url(#${u}-bg)"/><g clip-path="url(#${u}-gc)"><path d="M119 168V210" fill="none" stroke="#1f7d5a" stroke-width="3"/></g><use href="#${u}-g" fill="none" stroke="#1d1830" stroke-width="4"/>
<path d="M96 169q1.7-8.1 9-12q7.3-3.9 15-1q7.2-2.6 14 1q7.3 3.9 9 12q-10.7 5.9-23 6q-12.8 .1-24-6z" fill="#d83e50" stroke="#1d1830" stroke-width="4"/>
<path d="M112 136h15v22h-15z" fill="#cd9660" stroke="#1d1830" stroke-width="4"/>
<clipPath id="${u}-a1c"><path id="${u}-a1" d="M56 170q12.4-4.5 24-11q11-6.2 21-14q7.2-4.9 16-5q6.9 0 13 3q5.1 1.6 5 7q-.1 6-6 7q-6.2 2.8-13 3q-4.6 .1-9-1q-5 7.9-11 15q-7.3 8.7-16 16q-11 10.8-22 0q-9.3-9.2-2-20z"/></clipPath><use href="#${u}-a1" fill="#fdeacb"/><g clip-path="url(#${u}-a1c)"><path d="M46 140l32 10l19 32l-13 24l-38 0z" fill="#5a3346"/><path d="M88 180q3.9-14 16-22q12.8-8.5 28-6l2 18l-42 20z" fill="#d6a698"/><path d="M81 150l15 26" fill="none" stroke="#4fc562" stroke-width="5"/></g><use href="#${u}-a1" fill="none" stroke="#1d1830" stroke-width="4"/>
<clipPath id="${u}-a2c"><path id="${u}-a2" d="M182 168q-12.6-7.6-24-17q-10.1-8.4-19-18q-7-5.6-16-6q-7.4-.4-14 3q-6 .9-6 7q0 6.1 6 7q6.3 2.3 13 3q5 .5 10 0q6 9.5 12 19q7 11 14 22q11 10.8 22 0q9.3-9.2 2-20z"/></clipPath><use href="#${u}-a2" fill="#fdeacb"/><g clip-path="url(#${u}-a2c)"><path d="M192 130l-32 11l-19 31l9 32l44 0z" fill="#94603f"/><path d="M150 176q.8-20.4-16-32q-12.7-8.8-28-6l-2 14l38 28z" fill="#d6a698"/><path d="M186 170q-11.4-3.2-22 2q-9.4 4.6-14 14l0 18l44 0z" fill="#5a3346"/><path d="M159 141l-17 28" fill="none" stroke="#4fc562" stroke-width="5"/></g><use href="#${u}-a2" fill="none" stroke="#1d1830" stroke-width="4"/>
<path d="M108 135.500l9 1M131 152.500l-8 .5" fill="none" stroke="#1d1830" stroke-width="2.5"/>
</g>
<g data-part="fx" style="transform-origin:120px 110px">
<g fill="url(#${u}-gl)"><circle cx="16" cy="42" r="9"/><circle cx="224" cy="40" r="9"/><circle cx="62" cy="16" r="7"/><circle cx="180" cy="14" r="7"/><circle cx="226" cy="192" r="8"/><circle cx="10" cy="118" r="7"/></g><g fill="#c8ff6a"><circle cx="16" cy="42" r="3"/><circle cx="224" cy="40" r="3"/><circle cx="62" cy="16" r="2.200"/><circle cx="180" cy="14" r="2.200"/><circle cx="226" cy="192" r="2.500"/><circle cx="10" cy="118" r="2.200"/></g>
</g>
</g>
</g></svg>` };
