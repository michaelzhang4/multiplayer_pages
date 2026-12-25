// Magmalade (small, Fire)
export default { name: "Magmalade", type: "Fire", kind: "small", draw: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg"><defs>
<radialGradient id="${u}-lv" gradientUnits="userSpaceOnUse" cx="186" cy="172" r="172"><stop offset="0" stop-color="#ffc53a"/><stop offset=".28" stop-color="#ff9a30"/><stop offset=".56" stop-color="#ff6a2c"/><stop offset="1" stop-color="#d12c46"/></radialGradient>
<radialGradient id="${u}-co" gradientUnits="userSpaceOnUse" cx="172" cy="176" r="46"><stop offset="0" stop-color="#ffe98a"/><stop offset=".5" stop-color="#ffd84d" stop-opacity="0.9"/><stop offset="1" stop-color="#ffb038" stop-opacity="0"/></radialGradient>
</defs>
<g stroke-linecap="round" stroke-linejoin="round">
<g data-part="body" style="transform-origin:104px 224px">
<g data-part="tail" style="transform-origin:140px 58px">
<path d="M88 108Q74 94 52 90M104 86Q92 72 72 66M128 72Q120 60 106 52" fill="none" stroke="#3b0f2e" stroke-width="19"/><path d="M88 108Q74 94 52 90M104 86Q92 72 72 66M128 72Q120 60 106 52" fill="none" stroke="#ffa734" stroke-width="10"/>
<clipPath id="${u}-capc"><path id="${u}-cap" d="M24 95l-4-25l14-27l30-20l36-9l32 4l20 17l-5 19l-21 5l-24-3l-22 8l-20 14l-12 21l-14 7z"/></clipPath><use href="#${u}-cap" fill="#6e3e66"/><g clip-path="url(#${u}-capc)">
<path d="M12 102l22-18l24-23l34-16l30 1l36-9l0 29l-58 10l-56 42z" fill="#472549"/>
<path d="M27 70l13-22l28-19l38-9l-8 11l-36 14l-17 20l-6 15z" fill="#a8769a"/>
<path d="M26 111l17-23l13-18l22-14l24-8l24 3l28-7l0 22l-54 2l-48 48z" fill="#ff9a3c"/>
<path d="M109 14l-8 16l11 8l-6 12l6 1l7-14l-10-8l7-15z" fill="#ffa734" stroke="#3b0f2e" stroke-width="2.5"/>
</g><use href="#${u}-cap" fill="none" stroke="#3b0f2e" stroke-width="5"/>
</g>
<clipPath id="${u}-bc"><path id="${u}-b" d="M9 219c-2.6-6.4-4.6-12.3-3-19c1.7-7 5.8-12.3 12-16c6.2-3.7 13-5.2 20-3c6.3 2 9.8 6.8 14 12c3.6 4.5 2.3 13.1 8 14c3.8 .6 7-1.6 10-4c5.2-4.1 6.1-10.4 7-17c1.3-9.5-4.8-16.5-6-26c-1.7-12.9-2.9-23.4 0-36c3.3-14.3 9.2-25.1 19-36c10.8-12 22.4-19.6 38-24c15.2-4.4 28.8-4.5 44 0c14.3 4.2 24.8 11.2 35 22c10.2 10.8 14.7 22.2 20 36c4.8 12.5 8.7 22.6 9 36c.2 10.9 .4 20.5-5 30c-3.6 6.4-10.6 8.4-14 15c-2.5 5-.4 10.7-4 15c-2.5 3-5.1 6.1-9 6c-4.1-.1-6.7-3.6-9-7c-2.3-3.4-.2-8-3-11c-5-5.3-12.8 4.4-20 3c-7.9-1.5-10.9-11.9-19-12c-5.4-.1-10.8 .7-14 5c-2.6 3.5-.3 7.9-2 12q-2.4 5.8-7 10q-15.9 2.7-32 2c-8.7-.4-15.7-.4-24-3c-4.5-1.4-7.3-5.1-12-5c-4.8 .1-7.4 4.4-12 6c-7.5 2.7-14 3.1-22 3q-8.1-.1-16-2q-1.7-2.9-3-6z"/></clipPath><use href="#${u}-b" fill="url(#${u}-lv)"/><g clip-path="url(#${u}-bc)">
<path d="M214 60q9.4 27.3 12 56c1.4 15.8 4.2 28.7 0 44c-3 10.9-5.2 20.9-14 28c-5.5 4.5-11.2 6-18 8c-7.7 2.3-14.2 4.7-22 3c-7.4-1.6-10.4-10.3-18-11q-6.3-.6-12 2l-16 14q-8.2 12.9-10 28c-5.8 47.9 95.9 29.6 134 0c48.8-38.1 60.6-159.3 0-172q-18-3.8-36 0z" fill="#d93345" opacity="0.75"/>
<path d="M0 212q15 1.4 30 1c9.4-.2 16.6-1.9 26-2c12.3-.1 21.8 2 34 3q25 2.1 50 4q1.2 9 0 18c-6.4 50-131.5 49.7-140 0q-2.1-12 0-24z" fill="#d93345"/>
<path d="M60 120l32-12l8-16l22-2l8-14l26 0l12-20l-78-6l-34 40z" fill="#ffa734"/><path d="M70 112l18-14l8-14l18-4l10-12l22-2l4-16l-60 4z" fill="#ffd84d"/>
<circle cx="172" cy="176" r="46" fill="url(#${u}-co)"/>
<g stroke="#ffd84d" stroke-width="13"><use href="#${u}-p1"/><use href="#${u}-p2"/></g>
<path d="M246 134l-22 5l-14 18l8 19l28 6z" fill="none" stroke="#ffd84d" stroke-width="13"/><path d="M246 134l-22 5l-14 18l8 19l28 6z" fill="#6e3e66" stroke="#3b0f2e" stroke-width="4"/><path d="M240 140l-14 4l-10 12l20-6z" fill="#a8769a"/>
</g><use href="#${u}-b" fill="none" stroke="#3b0f2e" stroke-width="5"/>
<clipPath id="${u}-p1c"><path id="${u}-p1" d="M63 121l11-17l18-5l10 13l-10 17l-14 9l-13 1z"/></clipPath><use href="#${u}-p1" fill="#6e3e66"/><g clip-path="url(#${u}-p1c)"><path d="M69 122l9-15l12-2l-4 10l-11 12z" fill="#a8769a"/></g><use href="#${u}-p1" fill="none" stroke="#3b0f2e" stroke-width="4"/><clipPath id="${u}-p2c"><path id="${u}-p2" d="M64 149l20-1l19-11l15 15l-5 23l-16 14l-19 6l-11-18z"/></clipPath><use href="#${u}-p2" fill="#6e3e66"/><g clip-path="url(#${u}-p2c)"><path d="M69 153l18 0l15-10l6 8l-16 12l-17 5z" fill="#a8769a"/></g><use href="#${u}-p2" fill="none" stroke="#3b0f2e" stroke-width="4"/>
<circle cx="172" cy="177" r="20.5" fill="#ffd84d" stroke="#ff7a2c" stroke-width="3"/><path d="M155 180a17 17 0 0 1 28-15 20 20 0 0 0-22 27 17 17 0 0 1-6-12z" fill="#fff6bc"/><circle cx="181" cy="184" r="4" fill="#fff6bc"/>
<path d="M136 160a4.5 4.5 0 1 0 .1 0zM126 180a3 3 0 1 0 .1 0zM200 148a3 3 0 1 0 .1 0z" fill="#ffd84d"/>
<g data-part="eyes" style="transform-origin:164px 118px">
<ellipse cx="138" cy="119" rx="17" ry="18" fill="#fff6bc" stroke="#3b0f2e" stroke-width="4"/><ellipse cx="143" cy="123" rx="9.5" ry="11.5" fill="#d42f5e"/><ellipse cx="143" cy="123" rx="6" ry="8.5" fill="#3b0f2e"/><circle cx="139.5" cy="118.5" r="3.6" fill="#fff"/>
<ellipse cx="196" cy="114" rx="14" ry="17" fill="#fff6bc" stroke="#3b0f2e" stroke-width="4"/><ellipse cx="201" cy="118" rx="8" ry="11" fill="#d42f5e"/><ellipse cx="201" cy="118" rx="5" ry="8" fill="#3b0f2e"/><circle cx="197.5" cy="113.5" r="3.2" fill="#fff"/>
</g>
<path d="M111 107l11-19l30 3l11 18l-15 4l-26 5z" fill="#6e3e66" stroke="#3b0f2e" stroke-width="4"/><path d="M116 106l8-14l25 3l6 8l-25 2z" fill="#a8769a"/>
<path d="M176 102l16-19l21 10l3 17l-16 0l-19 5z" fill="#6e3e66" stroke="#3b0f2e" stroke-width="4"/><path d="M181 102l13-14l15 7l-15 5z" fill="#a8769a"/>
<path d="M157 140q17.5 7.4 32-5q.1 5.8-4 10c-3.4 3.5-8.1 4.3-13 4q-9.8-.6-15-9z" fill="#fff6bc" stroke="#3b0f2e" stroke-width="4"/>
<circle cx="31" cy="207" r="8.5" fill="#ffd84d" stroke="#ff7a2c" stroke-width="2.5"/><circle cx="28.5" cy="205" r="3" fill="#fff6bc"/>
<path d="M4 193l10-17l22-4l16 14l-12 8l-18 2l-12 7z" fill="#6e3e66" stroke="#3b0f2e" stroke-width="4"/><path d="M9 190l8-10l17-3l-8 9z" fill="#a8769a"/>
</g>
<g data-part="fx" style="transform-origin:176px 44px"><path d="M170 42l8-6l6 8l-8 6z" fill="#6e3e66" stroke="#3b0f2e" stroke-width="3"/><path d="M192 58l6-3l3 6l-6 4z" fill="#6e3e66" stroke="#3b0f2e" stroke-width="3"/></g>
</g></svg>` };
