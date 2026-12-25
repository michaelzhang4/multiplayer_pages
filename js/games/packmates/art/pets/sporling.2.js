// Truffighter, the middle form of sporling
export default { name: "Truffighter", type: "Leaf", evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg"><defs>
<linearGradient id="${u}-bg" x1="0" y1="0.4" x2="1" y2="0.55"><stop offset=".15" stop-color="#1f7d5a"/><stop offset=".5" stop-color="#5fd86a"/><stop offset=".85" stop-color="#e4ff9a"/></linearGradient>
<linearGradient id="${u}-ir" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="#11684a"/><stop offset=".5" stop-color="#34b45c"/><stop offset=".9" stop-color="#d4ff7a"/></linearGradient>
<linearGradient id="${u}-ac" gradientUnits="userSpaceOnUse" x1="70" y1="220" x2="216" y2="60"><stop offset="0" stop-color="#4fc562" stop-opacity="0"/><stop offset=".35" stop-color="#4fc562"/><stop offset="1" stop-color="#a6f07a"/></linearGradient>
<radialGradient id="${u}-sp"><stop offset="0" stop-color="#f8ffc0"/><stop offset=".6" stop-color="#c8ff6a"/><stop offset="1" stop-color="#86d94a"/></radialGradient>
<radialGradient id="${u}-gl"><stop offset="0" stop-color="#d8ff8a" stop-opacity="0.7"/><stop offset="1" stop-color="#7dff5a" stop-opacity="0"/></radialGradient>
<g id="${u}-lf"><path d="M0 0q-11 .5-17-9q-6.5-10.5 0-21q12.5-2.5 19 8q7.5 12-2 22z" fill="#4fc562" stroke="#1d1830" stroke-width="4"/><path d="M0-2q-1-7.5-5-14q-4-6.5-10-11q10.5-2 16 7q6 9.5-1 18z" fill="#1f7d5a"/></g>
</defs>
<g transform="translate(6 11.5)scale(.95)" stroke-linecap="round" stroke-linejoin="round">
<g data-part="fx" style="transform-origin:120px 130px">
<path d="M60 216q19.5 7 40 10c14.5 2 25.5 3.5 40 2c13.5-1.5 24.5-3.5 37-10c13-6.5 22-14.5 31-26c9-11 14.5-21 19-34c5-14 5.5-25.5 7-40c1.5-15 1.5-27 0-42q-2-21.5-9-42q2.5 24-2 48c-2.5 13-6 23-11 35c-4.5 11-8.5 19-15 29c-6.5 10-12 17.5-20 26c-8.5 9-15.5 15.5-26 22c-10 6.5-18.5 10-30 14c-10 3.5-18.5 5.5-29 7q-16 2-32 1z" fill="url(#${u}-ac)"/>
<path d="M112 220q22 0 42-8c13.5-5.5 23.5-12 34-22c9.5-9.5 15.5-18 22-30c7-13 10-24 13-38q6.5-29.5 3-60q5 23.5 4 48c-.5 13-1 23.5-5 36c-4 12.5-8.5 22-16 33c-7.5 11-15 19.5-26 27c-10.5 7.5-20.5 11.5-33 14q-19 4-38 0z" fill="#e6ffa6"/>
</g>
<g data-part="body" style="transform-origin:110px 222px">
<g data-part="tail" style="transform-origin:94px 136px">
<clipPath id="${u}-t2c"><path id="${u}-t2" d="M96 134q-11.5-2.5-22 2q-10 4.5-16 14q-5.5 9-16 12q-10.5 3-20-2l9 9l-6 12q12.5 4.5 25-1q10.5-4.5 16-15q5-7.5 14-10q9.5-2.5 18 2z"/></clipPath><use href="#${u}-t2" fill="#1f7d5a"/><g clip-path="url(#${u}-t2c)"><path d="M20 176q17 9.5 34 0q11-6 16-18l30-6l0 32l-80 6z" fill="#17614a"/></g><use href="#${u}-t2" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-t1c"><path id="${u}-t1" d="M98 126q-7-15.5-24-18q-15-2-26 8q-9 6-20 5q-12-1-20-10l10 14l-11 13q10.5 6.5 23 6q12-.5 22-7q10-7.5 22-6q16.5 2 24 17z"/></clipPath><use href="#${u}-t1" fill="#4fc562"/><g clip-path="url(#${u}-t1c)"><path d="M4 132q12 3.5 24 2q11.5-1.5 22-7q10.5-8.5 24-7q18 2 26 18l0 14l-100-2z" fill="#1f7d5a"/></g><use href="#${u}-t1" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<g data-part="leg" style="transform-origin:116px 176px">
<clipPath id="${u}-l2c"><path id="${u}-l2" d="M112 166q11-7.5 24-5q10.5 2 18 10q8 2 12 9q9 14.5-4 26q6.5-3 13 0q7 3 9 10q1.5 5-1 10l-43 0q-6 0-8-6q-3-9.5 7-11q5.5-2.5 6-9q.5-4.5-3-8q-8.5 4-18 4q-11 0-20-6z"/></clipPath><use href="#${u}-l2" fill="#5a3346"/><g clip-path="url(#${u}-l2c)"><path d="M146 164q10.5 5 14 16q5.5 16-6 28q9.5-4 18 2q6.5 4.5 8 12l8-22l-18-40z" fill="#94603f"/><path d="M140 176q6.5-1 10 4q3.5 4.5 1 10" fill="none" stroke="#1d1830" stroke-width="3"/></g><use href="#${u}-l2" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<g data-part="arm" style="transform-origin:104px 136px">
<clipPath id="${u}-a2c"><path id="${u}-a2" d="M118 126q9 5.5 20 6q7 0 14-2q8-4 14-10q8-8 12-18l10 12q-2.5 13-12 22q-7.5 7.5-18 10q-9.5 4.5-20 4q-12-.5-22-8z"/></clipPath><use href="#${u}-a2" fill="#d6a698"/><g clip-path="url(#${u}-a2c)"><path d="M112 136q14 15 34 10q17-4 24-20l20-10l0 34l-78 2z" fill="#b98478"/></g><use href="#${u}-a2" fill="none" stroke="#1d1830" stroke-width="4"/>
</g>
<g data-part="leg" style="transform-origin:98px 176px">
<clipPath id="${u}-l1c"><path id="${u}-l1" d="M88 167q-9.5 11.5-22 19q-10.5 6-22 9q-8-3-16 1c-4 2-8.5 4.5-9 9c-.5 4.5 3.5 7.5 6 11q4 5.5 9 10l29 0q8.5 1.5 9-7c0-4-4.5-6-8-8q-5-3-11-4q12.5 2 25-1q11-2.5 20-9q8-2.5 14-8q5-4.5 8-11z"/></clipPath><use href="#${u}-l1" fill="#94603f"/><g clip-path="url(#${u}-l1c)"><path d="M124 176q-8.5 10-20 16q-12 6.5-26 7q-9 1-18 2q-6 .5-12 1q-.5 5.5 2 10q9 16 24 6l-2 14l58-2z" fill="#5a3346"/><path d="M86 168q-8 11.5-20 19q-13 8-28 10q11 2 22-1q9-2.5 16-8q9 .5 12-8q2.5-6.5-2-12z" fill="#cd9660"/><path d="M68 189q4 1 5 5q1 3-1 6" fill="none" stroke="#1d1830" stroke-width="3"/></g><use href="#${u}-l1" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<clipPath id="${u}-bc"><path id="${u}-b" d="M94 124q-6.5 8-8 18q-1.5 9 1 18q-1.5 6 0 12q1 4 3 8q5.5 7 14 7q9.5 0 15-8q7-8.5 9-19q2-10-1-20l-5-18z"/></clipPath><use href="#${u}-b" fill="#fdeacb"/><g clip-path="url(#${u}-bc)"><path d="M130 122q-2 16-12 28q-7.5 9-18 14l-12 4l0 22l46 0z" fill="#d6a698"/></g><use href="#${u}-b" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-blc"><path id="${u}-bl" d="M99 170q-4 8.5-3 18q1 10.5 8 18q10-4 14-14q5-11.5-1-23z"/></clipPath><use href="#${u}-bl" fill="url(#${u}-bg)"/><g clip-path="url(#${u}-blc)"><path d="M108 172q-1 8-2 16q-.5 5.5-1 11" fill="none" stroke="#1f7d5a" stroke-width="3"/></g><use href="#${u}-bl" fill="none" stroke="#1d1830" stroke-width="4"/>
<path d="M87 165q7 7 17 7q12 .5 20-9l2 7q-7 10.5-20 11q-11.5 .5-19-8z" fill="#1f7d5a" stroke="#1d1830" stroke-width="4"/>
<g data-part="arm" style="transform-origin:104px 136px">
<g transform="translate(184 110)rotate(22)">
<clipPath id="${u}-swc"><path id="${u}-sw" d="M-5 26l0-32l-2-6q-2-18-2-36q0-18 3-36q2.5-5 6-9q4-5 9-9q3 25 2 50q-1 20-4 40l-2 6l0 32z"/></clipPath><use href="#${u}-sw" fill="#94603f"/><g clip-path="url(#${u}-swc)"><path d="M0 30l0-36l-2-6q-2.5-20-2-40q1-26.5 7-52l21 0l-4 134z" fill="#cd9660"/><path d="M7-16q1.5-18 2-36q.5-20-1-40" fill="none" stroke="#f0ffb0" stroke-width="4"/></g><use href="#${u}-sw" fill="none" stroke="#1d1830" stroke-width="4"/>
<use href="#${u}-lf" transform="translate(-7 -60)scale(.72)"/><use href="#${u}-lf" transform="translate(-2 -10)rotate(-54)scale(.8)"/><use href="#${u}-lf" transform="translate(2 -10)scale(-1 1)rotate(-50)scale(.9)"/>
</g>
<clipPath id="${u}-h2c"><path id="${u}-h2" d="M179 104c.5-3 2-5.5 5-7c3-1.5 6-.5 9 1c3 2 4.5 4.5 5 8c.5 3.5-1 7-4 9c-3 2.5-7.5 2-11 0c-3.5-2.5-5-7-4-11z"/></clipPath><use href="#${u}-h2" fill="#d6a698"/><g clip-path="url(#${u}-h2c)"><path d="M190 99l-2 7" fill="none" stroke="#1d1830" stroke-width="2.5"/></g><use href="#${u}-h2" fill="none" stroke="#1d1830" stroke-width="4"/>
<clipPath id="${u}-a1c"><path id="${u}-a1" d="M90 142q10.5 5 22 6q11 1 22-2q10-.5 18-6q9.5-6.5 13-18l15 14q-8.5 9.5-20 16q-10.5 5.5-22 8q-12 7.5-26 6q-15-1.5-26-12z"/></clipPath><use href="#${u}-a1" fill="#fdeacb"/><g clip-path="url(#${u}-a1c)"><path d="M80 152q15.5 7 32 6q12.5-.5 24-6q12-1 22-8q9.5-7 14-18l18 16l-48 30l-62-6z" fill="#d6a698"/></g>
<path d="M96 144q8.5 3.5 18 4q10 .5 20-2q10-.5 18-6q10.5-7 14-19M178 136q-7.5 9.5-18 16q-10 6-22 8q-12 7.5-26 6q-14-1.5-24-12" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-h1c"><path id="${u}-h1" d="M165 122c.5-3.5 2-7 5-9c3-2 6.5-2.5 10-2c4 .5 7 2.5 9 6c2 3.5 1.5 7.5 0 11c-1.5 4-4 7-8 8c-4 1-8 .5-11-2c-4-3-5.5-7.5-5-12z"/></clipPath><use href="#${u}-h1" fill="#fdeacb"/><g clip-path="url(#${u}-h1c)"><path d="M160 130q7 1.5 14 0c6.5-1.5 9.5-12.5 16-10q18.5 6.5 4 20l-30 2z" fill="#d6a698"/><path d="M189 120l-8 2M187 128l-7 1" fill="none" stroke="#1d1830" stroke-width="2.5"/></g><use href="#${u}-h1" fill="none" stroke="#1d1830" stroke-width="4.5"/>
</g>
<clipPath id="${u}-scc"><path id="${u}-sc" d="M74 116q10 16 29 17q27.5 1.5 37-24q8 1 10 9q1.5 6.5-3 11q-8 20-29 25q-24 5.5-40-13q-9.5-3-10-13q-.5-7.5 6-12z"/></clipPath><use href="#${u}-sc" fill="#4fc562"/><g clip-path="url(#${u}-scc)"><path d="M66 132q17 18 42 16q33-3 44-34l0 50l-82 0z" fill="#1f7d5a"/><path d="M86 129q9.5 8.5 22 7q12.5-1 20-11" fill="none" stroke="#1d1830" stroke-width="3"/></g><use href="#${u}-sc" fill="none" stroke="#1d1830" stroke-width="4"/>
<g data-part="head" style="transform-origin:108px 128px">
<g transform="translate(108 95)rotate(-11)">
<clipPath id="${u}-fc"><path id="${u}-f" d="M-31-10c-3 7.5-2.5 15-1 23c1 6.5 2 12 6 17c4.5 6 10 9 17 11c6.5 1.5 12.5 1.5 19-1c6.5-2.5 11-7 15-13c4-6 5-12 6-19c1-8.5 2-16.5-2-24c-9.5-19.5-52-14-60 6z"/></clipPath><use href="#${u}-f" fill="#fdeacb"/><g clip-path="url(#${u}-fc)"><path d="M-40 2q20 5 40 2q21.5-3 40-14l0-20l-80 0z" fill="#d6a698"/><path d="M32-10q1.5 12.5-4 24q-3.5 7.5-10 13q-4 6-10 10q-7.5 4.5-16 5l52 2z" fill="#d6a698"/></g><use href="#${u}-f" fill="none" stroke="#1d1830" stroke-width="5"/>
<g data-part="eyes" style="transform-origin:0px 8px"><g transform="translate(1 13.5)rotate(4)scale(.86)translate(-128 -165)">
<clipPath id="${u}-nc"><path id="${u}-n" d="M97 159c.5-3.5 1.5-6.5 4-9c3-3 7-3.5 11-3c4.5 .5 8 1.5 11 5c3 3.5 3 7.5 3 12c0 5-1 10-5 13c-3.5 2.5-7 3-11 2c-4.5-1-7.5-4-10-8c-2.5-4-3.5-7.5-3-12z"/></clipPath><use href="#${u}-n" fill="#fff"/><g clip-path="url(#${u}-nc)"><ellipse cx="113" cy="164" rx="9.6" ry="13.4" fill="url(#${u}-ir)" stroke="#0f4a3c" stroke-width="2"/><ellipse cx="113" cy="164" rx="5.2" ry="8.4" fill="#12222e"/></g>
<circle cx="108" cy="157.5" r="4.2" fill="#fff"/><circle cx="118" cy="171" r="2.2" fill="#fff"/>
<clipPath id="${u}-rc"><path id="${u}-r" d="M136 160c.5-4 1-7.5 4-10c2.5-2.5 5.5-4 9-3c2.5 .5 4.5 2.5 6 5c2.5 3.5 2.5 7.5 2 12c-.5 4.5-1.5 8.5-5 11c-2.5 1.5-5 3-8 2c-3-1-4.5-4-6-7c-1.5-3.5-2.5-6.5-2-10z"/></clipPath><use href="#${u}-r" fill="#fff"/><g clip-path="url(#${u}-rc)"><ellipse cx="148" cy="163" rx="7.4" ry="12.6" fill="url(#${u}-ir)" stroke="#0f4a3c" stroke-width="2"/><ellipse cx="148" cy="163" rx="4" ry="8" fill="#12222e"/></g>
<circle cx="144.5" cy="156.5" r="3.5" fill="#fff"/><circle cx="152" cy="170" r="1.9" fill="#fff"/>
<path d="M90 155q11-12 23-10 13 5 18 19-8-9-19-13-11-1-22 4zM131 164q4-15 17-20 9-2 14 5-6 0-13 0-8 2-18 15z" fill="#1d1830"/>
</g></g>
<path d="M-6 28q10.5-5 22-2q.5 6-5 9q-3.5 2-7 1q-4 .5-7-2q-3-2.5-3-6z" fill="#6d1c3c" stroke="#1d1830" stroke-width="2.5"/><path d="M7 32l5-2-1 5z" fill="#fff"/><ellipse cx="-22" cy="25" rx="5" ry="3" fill="#ff9d8a"/>
<g transform="translate(0 -3)"><clipPath id="${u}-cc"><path id="${u}-c" d="M-65-2q9.5 0 17-6q8.5-6.5 10-17q1-14.5 13-22q13-8.5 27-2q13.5-5.5 26 2q10.5 6.5 13 19q2 9 10 13q8 4 16 1q-2 8.5-9 14q-14.5 11.5-30 1q-17.5 4.5-36 5q-16 .5-32-2q-7.5 1-15-1q-5.5-1.5-10-5z"/></clipPath><use href="#${u}-c" fill="#d83e50"/><g clip-path="url(#${u}-cc)">
<path d="M-70 0q28 2.5 56-2q15-2.5 30-7q12-.5 18-11q11-19-8-30l50 10l0 54l-146 0z" fill="#8b2152"/>
<path d="M-50-8q9.5-4 16-12q6-7 9-16q.5-30 15-12q5 6 0 12q2.5 14-8 24q-14.5 14-32 4z" fill="#ff8c7a"/>
<path d="M-72-5q17.5 6 36 7q16 1 32-2q20 1.5 40-3q19-4.5 36-14l0 33l-144 0z" fill="#fdeacb"/>
<g fill="url(#${u}-sp)" stroke="#8b2152" stroke-width="2.5"><ellipse cx="9" cy="-26" rx="12" ry="8.5" transform="rotate(8 9 -26)"/><ellipse cx="-29" cy="-14" rx="7" ry="5" transform="rotate(-30 -29 -14)"/><ellipse cx="42" cy="-14" rx="7" ry="5" transform="rotate(16 42 -14)"/></g></g><use href="#${u}-c" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M-44 4l2-5M-16 6l1-5M12 5v-6M38 1l-2-5" fill="none" stroke="#d6a698" stroke-width="2.5"/>
<g transform="translate(-5 -47)rotate(-13)scale(.92)">
<clipPath id="${u}-c2c"><path id="${u}-c2" d="M-30 5q8.5 2.5 14-5q3.5-5 2-11q2.5-5-1-9q-6-7-12 0q-2.5-9 5-15q10.5-8 19 2q10-3 17 5q6 7 3 16q-1 5.5 3 10q5.5 6 13 3q-6 8-16 11q-8.5 2.5-17 0q-9 3-18 0q-7-2-12-7z"/></clipPath><use href="#${u}-c2" fill="#d83e50"/><g clip-path="url(#${u}-c2c)">
<path d="M-36 4q15.5 33 38 4q8-10 3-22q3.5-7 1-14q-2-6.5-8-10l42 0l0 54l-76 0z" fill="#8b2152"/>
<path d="M-24-24q2-6.5 9-8q6.5-1 11 4q-6.5-2.5-9 4q-2 4.5 2 8z" fill="#ff8c7a"/>
<path d="M-38 2q17.5 10.5 38 10q22-.5 40-14l0 22l-78 0z" fill="#fdeacb"/>
<g fill="url(#${u}-sp)" stroke="#8b2152" stroke-width="2.5"><ellipse cx="1" cy="-13" rx="6" ry="5"/></g></g><use href="#${u}-c2" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M-15 10l1-4M5 12v-4" fill="none" stroke="#d6a698" stroke-width="2.5"/>
</g>
</g>
</g>
</g>
</g>
<g data-part="fx" style="transform-origin:120px 130px"><g fill="url(#${u}-gl)"><circle cx="196" cy="198" r="10"/><circle cx="158" cy="44" r="9"/><circle cx="34" cy="86" r="8"/><circle cx="222" cy="76" r="8"/></g><g fill="#c8ff6a"><circle cx="196" cy="198" r="3.5"/><circle cx="158" cy="44" r="3"/><circle cx="34" cy="86" r="2.5"/></g></g>
</g></svg>` };
