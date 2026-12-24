// Cinderpaw → Moltursa
export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="${u}-em" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe066"/><stop offset=".5" stop-color="#ff8a2e"/><stop offset="1" stop-color="#e2482f"/></linearGradient>
<linearGradient id="${u}-pw" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd84d"/><stop offset=".6" stop-color="#ff8a2e"/><stop offset="1" stop-color="#e2482f"/></linearGradient>
<linearGradient id="${u}-ir" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="#b3321e"/><stop offset=".5" stop-color="#ff8a1f"/><stop offset=".9" stop-color="#ffe05a"/></linearGradient>
<radialGradient id="${u}-gl"><stop offset="0" stop-color="#ff9a3a" stop-opacity=".6"/><stop offset="1" stop-color="#ff6a2a" stop-opacity="0"/></radialGradient>
</defs>
<g transform="translate(5 10.6) scale(.952)" stroke-linecap="round" stroke-linejoin="round">
<g data-part="tail" style="transform-origin:58px 206px">
<clipPath id="${u}-tc"><path id="${u}-t" d="M70 220q-38-2-41-44 8 12 15 12-6-20 9-34-2 18 11 26c4 7.7 11.1 11.4 12 20 .8 7.7-2.6 13.8-6 20z"/></clipPath>
<use href="#${u}-t" fill="#704b68"/>
<g clip-path="url(#${u}-tc)"><path d="M29 200l6 5 6-9 7 7 5-14 13 3 0-40-37 0z" fill="url(#${u}-em)"/></g>
<use href="#${u}-t" fill="none" stroke="#1d1830" stroke-width="5"/>
</g>
<g data-part="body" style="transform-origin:108px 222px">
<g stroke="#1d1830" stroke-width="5"><use href="#${u}-l"/><use href="#${u}-f"/></g>
<path d="M146 212c.4-3 1.8-5 4-7 3.9-3.6 8.7-3.2 14-3 5.4 .2 9.8 .7 14 4 2.9 2.3 5.8 4.3 6 8 .2 3.3-1.9 5.5-4 8-7.1 8.5-23.1 8.7-30 0-2.5-3.1-4.6-6.1-4-10z" fill="#452a52" stroke="#1d1830" stroke-width="5"/>
<path d="M170 204l-3 6 6 2-3 6 6 2 7-6z" fill="#b5473a"/>
<clipPath id="${u}-bc"><path id="${u}-b" d="M94 140q-18 6-34 16 5 7 3 11c-2.1 5.2-4.3 10.5-5 17-1.1 9.7-1.1 17.7 4 26 8.6 13.8 25.9 10.8 42 13 15.4 2.1 28.5 6.8 42-1 7.2-4.2 11.3-9 16-16 4-6.1 6.6-10.9 8-18 1.6-8 1.6-14.3-1-22-3-8.8-7.9-14.1-15-20-17.2-14.3-38.6-10.1-60-6z"/></clipPath>
<use href="#${u}-b" fill="#704b68"/>
<g clip-path="url(#${u}-bc)">
<path d="M82 142l86 0 2 54-20 28-24 0c4.9-11.4 9.7-22.7 4-34-4.3-8.5-11.7-11.4-20-16-4.9-2.7-9.2-3-14-6-5.1-3.2-9.3-5.6-12-11-2.5-5-2.3-10-2-15z" fill="#452a52"/>
<path d="M62 162c2.1-4.3 5.4-9.1 10-8 5.8 1.4 1.6 10.7-1 16-1.7 3.5-3.1 7.5-7 8-5.9 .8-4.6-10.6-2-16z" fill="#a57585"/></g>
<use href="#${u}-b" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-fc"><path id="${u}-f" d="M110 150c-5.9 8.5-1.2 17.6-1 28 .1 6.7 2.6 11.5 1 18-1.2 4.8-5.8 7-6 12-.1 3.9 .4 7.1 3 10 2.4 2.7 5.5 2.9 9 4 9.2 2.9 16.7 2.3 26 0 4.2-1 8.1-.8 11-4 2.6-2.9 3.3-6.2 3-10-.4-4.8-5.3-6.5-7-11-2.5-6.6-1.3-12-1-19 .4-10.5 9.7-18.6 5-28-7-14.3-34-13.1-43 0z"/></clipPath>
<use href="#${u}-f" fill="#704b68"/>
<g clip-path="url(#${u}-fc)">
<path d="M108 150l45 0 4 74-23 0c3.4-7.4 6.7-14.9 6-24-.5-7-1.6-12.5-6-18-6.4-8.1-20.9-1.1-26-10-4.1-7.1-2-14.5 0-22z" fill="#452a52"/>
<path d="M96 212l12-7 7 7 9-9 8 8 9-8 6 7 11-6 0 20-58 0z" fill="url(#${u}-pw)"/></g>
<use href="#${u}-f" fill="none" stroke="#1d1830" stroke-width="3.5"/>
<path d="M121 221v-7M137 221v-7" stroke="#1d1830" stroke-width="2.500"/>
<clipPath id="${u}-lc"><path id="${u}-l" d="M53 204c-1.2-6.6-1.6-11.9 1-18 2.6-6 6.3-9.7 12-13 5.3-3.1 9.9-4.3 16-4 6.3 .3 11.2 1.9 16 6 4.5 3.9 7.1 8.1 8 14 .6 4-2.8 7.3-1 11 1.7 3.6 6.6 2.8 9 6 1.9 2.5 3.3 4.9 3 8-.4 3.7-3.3 5.5-6 8-11 10.4-26.5 4.5-41 0-4.6-1.4-8.6-1.6-12-5-3.6-3.6-4.1-7.9-5-13z"/></clipPath>
<use href="#${u}-l" fill="#704b68"/>
<g clip-path="url(#${u}-lc)">
<path d="M97 168c6-2.9 10.4 5.2 15 10 8.8 9.1 12.6 19.4 12 32-.2 5.3-1.6 9.6-3 14l-65 0-4-12c11.2 3 22.4 5.9 34 1 6.3-2.7 12.1-4.8 15-11 2.2-4.7 1.3-8.8 1-14-.4-7.6-11.9-16.7-5-20z" fill="#452a52"/>
<path d="M56 196c-2.9-3.4-.2-8.1 2-12 2.4-4.1 5.8-5.9 10-8 3.5-1.7 6.3-4.1 10-3 5.8 1.7-7.8 6.6-12 11-4 4.2-6.2 16.4-10 12z" fill="#a57585"/>
<path d="M50 193l16 1 7-8 9 7 15-5-11 11-5 0-3 10-7-9-21 3z" fill="url(#${u}-em)" stroke="#33193c" stroke-width="2.5"/>
<path d="M90 224l-4-7 8 1 1-9 8 2 1-9 14 0 0 22z" fill="url(#${u}-pw)"/></g>
<use href="#${u}-l" fill="none" stroke="#1d1830" stroke-width="3.5"/>
<path d="M102 221l-2-6" stroke="#1d1830" stroke-width="2.500"/>
<g data-part="head" style="transform-origin:122px 152px">
<g transform="rotate(-6 122 120)">
<clipPath id="${u}-e1c"><path id="${u}-e1" d="M80 104c-6.6-1.9-10.3-6.3-14-12-3.3-5.2-6-9.9-5-16 1-5.8 4-10 9-13 5.4-3.2 11-2.8 17-1 5.6 1.7 9.1 4.7 13 9 4.2 4.7 7.8 8.7 8 15 .4 12.3-16.2 21.4-28 18z"/></clipPath>
<use href="#${u}-e1" fill="#704b68"/>
<g clip-path="url(#${u}-e1c)"><path d="M75 86c1-4.1 3-7.7 7-9 4-1.3 7.6 .6 11 3 4.7 3.3 8.5 8.4 7 14-1.7 6.4-9.6 9.9-16 8-6.5-1.9-10.5-9.4-9-16z" fill="#452a52"/><path d="M60 81l6-4 5 7 8-10 9 5 9-11 9 4-6-12-40 0z" fill="url(#${u}-em)"/></g>
<use href="#${u}-e1" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-e2c"><path id="${u}-e2" d="M146 86c-1.2-5.1-.4-9.4 2-14 2.5-4.9 5.7-8.5 11-10 5.4-1.6 10.5-.4 15 3 4.4 3.3 6 7.6 7 13 1.4 7.5 .7 15-5 20-9 7.9-27.3-.3-30-12z"/></clipPath>
<use href="#${u}-e2" fill="#704b68"/>
<g clip-path="url(#${u}-e2c)"><path d="M154 88c-.5-4.1 1.4-7.9 5-10 3.2-1.8 6.8-1.8 10 0 4.7 2.6 6.7 9.3 4 14-3.6 6.2-18.2 3.1-19-4z" fill="#452a52"/><path d="M146 77l6-4 6 6 8-8 7 6 9-4-2-13-34 0z" fill="url(#${u}-em)"/></g>
<use href="#${u}-e2" fill="none" stroke="#1d1830" stroke-width="5"/>
<g data-part="fx" style="transform-origin:122px 74px">
<circle cx="74" cy="58" r="22" fill="url(#${u}-gl)"/><circle cx="164" cy="56" r="22" fill="url(#${u}-gl)"/>
<g fill="#ff8a2e"><path d="M62 70q-4-12 7-28 1 8 6 11 3-5 2-9 11 10 9 21-11-1-24 5z"/><path d="M154 66q-5-12 7-27 1 9 6 12 3-5 2-9 11 11 8 25-12-7-23-1z"/></g>
<g fill="#ffe16b"><path d="M66 68q-2-8 4-15 3 6 7 3 6 6 5 9-8-1-16 3z"/><path d="M157 64q-2-8 5-14 2 6 6 4 7 6 6 11-9-5-17-1z"/></g>
</g>
<clipPath id="${u}-hc"><path id="${u}-h" d="M98 83c2.9-1.3 5.4-2.1 8-3q0-8 6-15 2 9 8 13 2-10 12-17-2 11 6 18c4.5 .5 9.1 1 14 3 5.7 2.3 9.6 4.6 14 9 5.2 5.2 8.1 10 10 17 1.3 5-1 9.2 1 14 2.1 5.1 6.1 8 10 11q-9 5-14 9c-.3 3.5-.7 6.9-3 10-3.4 4.5-8.6 4.3-14 6-5.8 1.8-10 2.6-16 3-8.9 .5-15.2-1.3-24-3-6-1.2-11-2.6-16-4q-6 7-17 9 2-10-2-15-7 5-18 1 8-7 6-13-7-2-15-11 14-5 17-13c4.3-5.5 3.5-11.7 8-17 5.3-6.4 11.4-8.6 19-12z"/></clipPath>
<use href="#${u}-h" fill="#704b68"/>
<g clip-path="url(#${u}-hc)">
<path d="M187 96c-4.8 3.9-9.7 7.8-13 14-5.2 9.8 3.6 20.4-2 30-5.1 8.7-12.4 12.8-22 16-14.2 4.7-25.8-1.4-40-6-10.1-3.3-16.2-8.1-26-12-10.9-4.3-20.4-7.2-30-10l8 36 125 0z" fill="#452a52"/>
<path d="M82 102c-1.1-5.7 5.3-8.6 10-12 5.7-4.1 18-13 18-6 0 5.2-5.8 6.9-10 10-5.9 4.3-16.6 15.2-18 8z" fill="#a57585"/>
<path d="M126 142c-.3-5.6 2.1-9.9 6-14 4.4-4.7 9.6-6.3 16-7 6-.6 10.9-.3 16 3 4.7 3 7.9 6.6 9 12 1.2 6.1-1 11.2-5 16-4.2 5.1-9.4 7.2-16 8-7.2 .9-13.6-.2-19-5-4.1-3.6-6.7-7.5-7-13z" fill="#d5977f"/>
<path d="M128 140c-.6-4.9 2.6-8.4 6-12 4-4.2 8.3-6.2 14-7 6-.9 11.1-.4 16 3 4.4 3.1 8.2 6.7 8 12-.2 5-3.9 8-8 11-4.9 3.6-9.9 3.8-16 4-5.2 .2-9.7 1-14-2-3.3-2.3-5.5-5-6-9z" fill="#f8d7ab"/></g>
<use href="#${u}-h" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M144 123c1.1-3.8 6-3.7 10-4 4.2-.3 9.7-1 11 3 1 3-.8 5.8-3 8-2.2 2.2-4.8 3-8 3-3.2 0-6-.6-8-3-1.7-2.1-2.8-4.4-2-7z" fill="#1d1830"/>
<path d="M147 123c-.4-2.3 3.7-2.1 6-2 1.5 0 3.2-.3 4 1 1.1 1.9-2.8 2.9-5 3-2 .1-4.6 0-5-2z" fill="#9a86a4"/>
<path d="M131 141c3.7 2 7.3 3.9 12 4 4.2 .1 7.6-1.5 11-3 2.5 1.3 5 2.6 8 2 3.3-.7 5.2-3.3 7-6 .8 4.2 1.6 8.4-1 12-2.6 3.7-6.6 4.3-11 5-5.2 .9-9.3 .2-14-2-5.7-2.6-8.8-7.3-12-12z" fill="#5c1430" stroke="#1d1830" stroke-width="2.500"/>
<path d="M142 152c.2-3.5 4.5-4.5 8-5 4.4-.6 12.9 .9 11 5-1.3 2.9-4.9 2.7-8 3-4.2 .4-11.3 1.2-11-3z" fill="#ff6a5e"/>
<path d="M136.5 143.5l3.5 7.5 4-6z" fill="#fff"/>
<path d="M116 80l4 8-4 5 10 14-3-13 5-5-3-9z" fill="url(#${u}-em)" stroke="#33193c" stroke-width="2.5"/>
<g data-part="eyes" style="transform-origin:136px 112px">
<clipPath id="${u}-n"><path d="M106 113c0-4.5-.8-8.4 2-12 2.5-3.3 5.9-5 10-5 4.6-.1 8.1 2.3 11 6 3 3.9 3.3 8.1 3 13-.3 4.7-.5 8.9-4 12-3.1 2.8-6.8 3.6-11 3-3.8-.5-6.7-2-9-5-2.7-3.6-2-7.5-2-12z"/></clipPath>
<g clip-path="url(#${u}-n)"><path d="M106 113c0-4.5-.8-8.4 2-12 2.5-3.3 5.9-5 10-5 4.6-.1 8.1 2.3 11 6 3 3.9 3.3 8.1 3 13-.3 4.7-.5 8.9-4 12-3.1 2.8-6.8 3.6-11 3-3.8-.5-6.7-2-9-5-2.7-3.6-2-7.5-2-12z" fill="#fffaf0"/><ellipse cx="120.5" cy="114" rx="9.8" ry="13.5" fill="url(#${u}-ir)" stroke="#6b1a1e" stroke-width="2"/><ellipse cx="120.5" cy="114" rx="5.2" ry="8.5" fill="#2a1026"/></g>
<circle cx="116" cy="107" r="4.2" fill="#fff"/><circle cx="125" cy="122" r="2.2" fill="#fff"/>
<path d="M102 110q6-14 17-16 13 4 16 19-6-9-16-12-10 1-17 9z" fill="#1d1830"/>
<clipPath id="${u}-r"><path d="M153 109c.2-4.2-.3-8.3 3-11 2.4-1.9 5-2.6 8-2 3.3 .7 5.3 3 7 6 2 3.6 1.6 7 1 11-.6 3.9-.8 7.6-4 10-2.2 1.6-4.4 2.5-7 2-2.8-.5-4.4-2.6-6-5-2.3-3.4-2.2-6.9-2-11z"/></clipPath>
<g clip-path="url(#${u}-r)"><path d="M153 109c.2-4.2-.3-8.3 3-11 2.4-1.9 5-2.6 8-2 3.3 .7 5.3 3 7 6 2 3.6 1.6 7 1 11-.6 3.9-.8 7.6-4 10-2.2 1.6-4.4 2.5-7 2-2.8-.5-4.4-2.6-6-5-2.3-3.4-2.2-6.9-2-11z" fill="#fffaf0"/><ellipse cx="164" cy="111" rx="7.6" ry="12.5" fill="url(#${u}-ir)" stroke="#6b1a1e" stroke-width="2"/><ellipse cx="164" cy="111" rx="4.2" ry="8" fill="#2a1026"/></g>
<circle cx="160.5" cy="104" r="3.5" fill="#fff"/><circle cx="167.5" cy="118" r="1.8" fill="#fff"/>
<path d="M150 107q4-12 14-14 10 4 11 16-5-8-12-10-7 0-13 8z" fill="#1d1830"/>
</g>
</g>
</g>
<g data-part="arm" style="transform-origin:160px 182px">
<g fill="#ffeab0" stroke="#1d1830" stroke-width="3"><path d="M190 133q0-8 6-12 6 6 6 13z"/><path d="M210 142q4-7 11-7-1 8-6 14z"/></g>
<clipPath id="${u}-ac"><path id="${u}-a" d="M157 172c2.6 2.5 5.2 5.1 9 5 3.3-.1 5.6-1.8 8-4 2.8-2.6 4.9-5.2 5-9 .1-3.6-3.5-5.4-4-9-.5-3.3-1.1-6.4 1-9 1.8-2.2 4.2-3.2 7-3 2.5 .1 4.2 1.6 6 3-2.1-3.2-4.2-6.3-3-10 1.1-3.2 3.7-5.2 7-6 3.3-.8 6.4-.3 9 2 2.6 2.3 2.8 5.7 3 9 2.6-1.5 5.1-3 8-2 2.7 .9 4 3.3 5 6 1.3 3.5-.1 6.4-1 10-.9 3.9-2.3 6.4-4 10-2.3 5-3.9 8.5-7 13-3.7 5.4-7.1 8.7-12 13-6 5.3-10.5 9.2-18 12-5.6 2.1-10.8 2.6-16 3z"/></clipPath>
<use href="#${u}-a" fill="#452a52"/>
<g clip-path="url(#${u}-ac)">
<path d="M162 180c3.3-.5 6.7-1.1 10-3 11.8-6.9-4.7-25.1 2-37 6-10.6 14.1-22.5 26-20 9 1.9 15.4 9 17 18 .9 5.2 2.9 12.1-2 14-2.1 .8-3.8-.5-6 0-7.2 1.7-4.5 12.1-9 18-4.8 6.3-8.4 11.8-16 14-7.9 2.3-15-.9-22-4z" fill="#704b68"/></g>
<path d="M163 176c3.9-.2 7.7-.3 11-3 2.9-2.4 4.9-5.2 5-9 .1-3.6-3.5-5.4-4-9-.5-3.3-1.1-6.4 1-9 1.8-2.2 4.2-3.2 7-3 2.5 .1 4.2 1.6 6 3-2.1-3.2-4.2-6.3-3-10 1.1-3.2 3.7-5.2 7-6 3.3-.8 6.4-.3 9 2 2.6 2.3 2.8 5.7 3 9 2.6-1.5 5.1-3 8-2 2.7 .9 4 3.3 5 6 1.3 3.5-.1 6.4-1 10-.9 3.9-2.3 6.4-4 10-2.3 5-3.9 8.5-7 13-3.7 5.4-7.1 8.7-12 13-6 5.3-10.5 9.1-18 12-4.6 1.8-8.8 2.4-13 3" fill="none" stroke="#1d1830" stroke-width="5"/>
<g fill="url(#${u}-pw)" stroke="#33193c" stroke-width="2"><path d="M186 163c-.5-3.5 .5-6.5 3-9 2.2-2.2 4.8-2.9 8-3 3.5-.1 6.5 .5 9 3 2.2 2.2 3.7 4.9 3 8-.7 3.1-3 5.1-6 6-2.5 .7-4.4-1.4-7-1-2.4 .4-3.6 3.5-6 3-2.9-.6-3.6-4-4-7z"/><ellipse cx="182" cy="150" rx="3.600" ry="4.300"/><ellipse cx="196" cy="139.500" rx="4.200" ry="5"/><ellipse cx="210.500" cy="147" rx="3.600" ry="4.600"/></g>
</g>
</g>
</g>
</svg>`,
  evolved: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="${u}-em" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe066"/><stop offset=".5" stop-color="#ff8a2e"/><stop offset="1" stop-color="#e2482f"/></linearGradient>
<linearGradient id="${u}-pw" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd84d"/><stop offset=".6" stop-color="#ff8a2e"/><stop offset="1" stop-color="#e2482f"/></linearGradient>
<radialGradient id="${u}-mg" gradientUnits="userSpaceOnUse" cx="152" cy="174" r="48"><stop offset="0" stop-color="#fff0a0"/><stop offset=".35" stop-color="#ffc23f"/><stop offset=".7" stop-color="#ff7a2c"/><stop offset="1" stop-color="#d63a2f"/></radialGradient>
<radialGradient id="${u}-gl"><stop offset="0" stop-color="#ff9a3a" stop-opacity=".6"/><stop offset="1" stop-color="#ff6a2a" stop-opacity="0"/></radialGradient>
</defs>
<g stroke-linecap="round" stroke-linejoin="round">
<g data-part="body" style="transform-origin:120px 222px">
<g data-part="fx" style="transform-origin:145px 60px">
<circle cx="98" cy="40" r="36" fill="url(#${u}-gl)"/><circle cx="200" cy="40" r="36" fill="url(#${u}-gl)"/>
<g fill="#ff7a2c"><path d="M84 62q-8-22 6-38 0 12 5 14-1-20 13-33-4 17 2 25 4-4 5-10 9 20-3 42z"/><path d="M188 60q-10-20 2-34 0 10 5 12-2-20 11-34-2 16 3 24 4-4 4-10 11 20-1 42z"/></g>
<g fill="#ffd84d"><path d="M90 62q-6-14 2-22 2 6 6 8 0-12 7-20 0 12 5 18 4 4-2 16z"/><path d="M192 60q-4-12 2-18 1 6 4 6-1-12 7-22 0 12 5 18 4 6-2 16z"/></g>
<g fill="#ff9a35"><path d="M88 18q-3-8 3-15 3 7 1 14z"/><path d="M117 14q-3-6 1-11 5 6 3 11z"/><path d="M184 20q-4-8 2-15 4 8 2 15z"/><path d="M218 14q-3-6 2-12 4 7 2 12z"/></g>
</g>
<clipPath id="${u}-flc"><path id="${u}-fl" d="M142 176l8 28-10 7 1 11 59 0 8-8-10-10 2-34z"/></clipPath>
<use href="#${u}-fl" fill="#452a52"/>
<g clip-path="url(#${u}-flc)"><path d="M136 224l4-12 10 4 8-8 10 7 10-8 10 7 20-8 0 20-72 0z" fill="#b5473a"/></g>
<use href="#${u}-fl" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M164 221v-7M184 221v-7" stroke="#1d1830" stroke-width="3"/>
<g fill="url(#${u}-em)" stroke="#1d1830" stroke-width="4"><path d="M222 180q17 10 12 35-8-13-24-21z"/><path d="M208 184q16 12 9 36-9-15-21-26z"/><path d="M196 180q10 14 3 35-7-14-15-27z"/></g>
<g data-part="arm" style="transform-origin:200px 110px">
<clipPath id="${u}-fac"><path id="${u}-fa" d="M186 100l18-9q10 1.8 18 8l13 21q-2.4 7.6-7 14l10 11-6 13 6 16q-.5 9.1-5 17-8.4 6.5-19 7-9.1-.5-17-5-6.9-6.1-9-15 1.6-9.5 6-18l-5-14-5-18z"/></clipPath>
<use href="#${u}-fa" fill="#452a52"/>
<g clip-path="url(#${u}-fac)">
<path d="M184 192l8-14 10 7 8-11 9 9 9-12 11 5 0 24-53 0z" fill="url(#${u}-pw)"/>
<path d="M184 140l16 5 8-7 24-4-6 8-14 4-9 9-9-6-10 1z" fill="url(#${u}-em)"/><use href="#${u}-fa" fill="none" stroke="#ff8a4a" stroke-width="5" transform="translate(-2.5 1)"/></g>
<use href="#${u}-fa" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M207.5 196.8c-.7-2.1-1.5-4.2-1.5-6.7 0-2.3 .5-4.2 1-6.1-1.2 1.8-2.5 3.5-3 5.9-.6 2.6 0 5 .5 7.3z M223.5 195.8c-.6-1.8-1.2-3.6-1.5-5.8-.4-2.6-.2-4.8 0-7-.9 2.2-1.8 4.3-2 7-.2 2.3 .2 4.2 .5 6.2z" fill="#1d1830"/>
</g>
<clipPath id="${u}-v2c"><path id="${u}-v2" d="M172 98l15-37 13 3q7.3 .6 13-4l11 44z"/></clipPath>
<use href="#${u}-v2" fill="#452a52"/>
<g clip-path="url(#${u}-v2c)"><path d="M186 56l28 0-1 10c-2.3-.6-4.7-1.2-7 0-4.3 2.2 1.2 8.7-1 13-1.3 2.6-2.1 6.3-5 6-2.7-.3-3.1-3.5-4-6-1.2-3.5 2.3-7.1 0-10-1.9-2.5-5-2.7-8-3z" fill="url(#${u}-em)"/></g>
<use href="#${u}-v2" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-bc"><path id="${u}-b" d="M104 84l-26-6q-9.4 10.2-22 16 5.4 16.6 4 34l-6 18 6 12 2 38 28 14q34.9-5.2 70-2 11-12.6 26-20l7-28 15-28q-.4-12.4 4-24l-12-20q-12.6-3.6-24-10z"/></clipPath>
<use href="#${u}-b" fill="#704b68"/>
<g clip-path="url(#${u}-bc)">
<path d="M50 126l165-36 0 125-165 0 16-55 6-20z" fill="#452a52"/>
<path d="M100 140l106-10-6 85-100 0z" fill="url(#${u}-mg)"/>
<g fill="#452a52" stroke="#1d1830" stroke-width="3"><path d="M40 120l110 32q-.4 8.4-4 16-8.4 4.8-18 6-44.4 6.8-88-4z"/><path d="M160 152l52-20-6 22q-7.3 10.3-18 17-11.2 1.2-22-2-5.3-3.1-9-8z"/><path d="M120 183q9-4.4 19-5 5.1 4.7 8 11-1 13.2-7 25l-34 0z" fill="#704b68"/><path d="M162 179q12.1-1.9 24 1 6.2 5 10 12l-20 22-24 0 4-22z" fill="#704b68"/></g>
<path d="M50 120l34 10-12 12-4 18-18 0z" fill="#704b68"/><use href="#${u}-b" fill="none" stroke="#ff8a4a" stroke-width="5" transform="translate(-2.5 0)"/></g>
<use href="#${u}-b" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-v1c"><path id="${u}-v1" d="M58 104l26-42 14 3q7.8 .8 14-4l20 43z"/></clipPath>
<use href="#${u}-v1" fill="#704b68"/>
<g clip-path="url(#${u}-v1c)"><path d="M102 58l14 0 16 46-28 0z" fill="#452a52"/><path d="M80 56l34 0-1 12c-1.7 0-3.3 .1-5 1-4.9 2.7 2.2 9.9 0 15-1 2.5-1.3 6-4 6-2.7 0-3-3.5-4-6-1.6-4.1 3.3-9.1 0-12-1.5-1.3-3.1-2.4-5-2-3.3 .7 1.4 6.6-1 9-1.2 1.2-2.4 2.2-4 2-2.5-.3-2.2-3.6-3-6-.8-2.5-.9-4.7-1-7z" fill="url(#${u}-em)"/></g>
<use href="#${u}-v1" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-nlc"><path id="${u}-nl" d="M66 154l-18 16q.4 10.5-4 20l6 13-11 8 0 11 73 0 11-7-5-9-12-4 5-14 15-12-8-26z"/></clipPath>
<use href="#${u}-nl" fill="#704b68"/>
<g clip-path="url(#${u}-nlc)">
<path d="M90 150l40-4-4 78-86 0 4-12 40-6 14-20 2-20z" fill="#452a52"/>
<path d="M50 186q-1.1-7.1 3-13 4.9-9.5 15-13l-6 12q-3.9 6.5-5 14z" fill="#a57585"/>
<path d="M38 190l22-2 7-7 9 8 18-7-11 13-8 0-3 11-7-10-27 4z" fill="url(#${u}-em)" stroke="#33193c" stroke-width="2.5"/>
<path d="M34 226l4-13 12 4 8-9 10 8 10-9 10 8 10-10 10 7 8-9 10 5 0 18z" fill="url(#${u}-pw)"/></g>
<path d="M58 160l-10 10q.4 10.5-4 20l6 13-11 8 0 11 73 0 11-7-5-9-12-4 5-14 15-12-6-20" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M66 221v-7M90 221v-7" stroke="#1d1830" stroke-width="3"/>
<g data-part="arm" style="transform-origin:84px 112px">
<g fill="url(#${u}-em)" stroke="#1d1830" stroke-width="4"><path d="M9 50q-8-28 17-46-6 20-1 34z"/><path d="M20 40q2-28 30-37-12 17-10 33z"/><path d="M36 37q8-23 36-27-16 14-18 30z"/><path d="M52 44q12-16 32-12-14 10-20 26z"/></g>
<clipPath id="${u}-nac"><path id="${u}-na" d="M94 138l-28-4q-12.2-2-24-6l-30 6q-3.1-9.8-3-20l8-16-13-12q2.9-7.6 8-14l-6-21q1.8-8.3 8-14 9.2-5.9 20-7 10.6 .1 20 5 7.9 5.7 11 15 .1 8.8-5 16l-8 10 6 18 16-12q11.6-1.5 22 4 8.9 10.6 12 24 1 10.2-2 20z"/></clipPath>
<use href="#${u}-na" fill="#704b68"/>
<g clip-path="url(#${u}-nac)">
<path d="M70 30l-24 26q-5.4 11.4-6 24 .4 16.4 12 28 17.4 11.6 38 8l22-10 0 34-106 0 8-16 26-6-10-22-2-20 12-36z" fill="#452a52"/>
<path d="M22 106l12-4q7.2 4.8 12 12l-12-1z" fill="#a57585"/>
<path d="M4 64l10-7 8 9 10-12 10 11 10-11 14 4 0-30-62 0z" fill="url(#${u}-em)"/>
<path d="M5 92l14-3 8 7 10-10 20 2-17 6-10 11-9-8-16 2z" fill="url(#${u}-em)" stroke="#33193c" stroke-width="2.5"/>
<use href="#${u}-na" fill="none" stroke="#ff8a4a" stroke-width="5" transform="translate(-2 -2.5)"/></g>
<use href="#${u}-na" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M23.5 40.3c1 3 2.1 6.1 2.5 9.8 .3 2.9 .2 5.4 0 7.9 .9-2.5 1.8-5 2-8.1 .3-3.8-.6-7-1.5-10.2z M39.5 38.1c.7 3.1 1.5 6.1 1.5 9.8 0 3-.5 5.6-1 8.1 1.2-2.4 2.5-4.8 3-7.9 .7-3.7 .1-7-.5-10.2z" fill="#1d1830"/>
</g>
<g data-part="head" style="transform-origin:140px 110px">
<g transform="translate(10 0) scale(.92)">
<clipPath id="${u}-e1c"><path id="${u}-e1" d="M110 78c-5-1.6-7.8-5.2-10-10-2.2-4.7-3.2-9.3-1-14 2.2-4.5 6-7.4 11-8 5.3-.6 9.1 2.4 13 6 4.2 4 7.6 8.2 7 14-.9 8.6-11.8 14.6-20 12z"/></clipPath>
<use href="#${u}-e1" fill="#704b68"/>
<g clip-path="url(#${u}-e1c)"><path d="M110 70c-2.7-2.6-4.1-6.8-2-10 1.7-2.6 4.9-3.4 8-3 5 .6 9.8 6.3 8 11-1.9 4.9-10.2 5.6-14 2z" fill="#452a52"/><path d="M94 60l9-5 5 6 6-9 8 4 8-12-36-4z" fill="url(#${u}-em)"/></g>
<use href="#${u}-e1" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-e2c"><path id="${u}-e2" d="M166 60c-2-4.8-2.8-9.6 0-14 2.7-4.2 7-6 12-6 5.5-.1 9.6 2.7 13 7 4.8 6.1 6.2 15.2 1 21-6.7 7.5-22 1.3-26-8z"/></clipPath>
<use href="#${u}-e2" fill="#704b68"/>
<g clip-path="url(#${u}-e2c)"><path d="M162 54l9-6 6 7 7-8 12 6 0-17-34 0z" fill="url(#${u}-em)"/></g>
<use href="#${u}-e2" fill="none" stroke="#1d1830" stroke-width="5"/>
<clipPath id="${u}-hc"><path id="${u}-h" d="M102 90q2.8-11.9 12-20 5.4-5.7 12-10-.1-8.3-5-15 9.6 2.4 16 10 5.7-9.9 3-21 10.3 6.9 13 19 8.8-4.6 12-14 3.7 8.2 2 17 8.2 1.4 16 4 8.4 4.3 14 12 1.9 8.9 1 18 4.4 9.2 12 16-5.8 2.2-12 3l8 19-14-2-8 24-54-4q-5.9 6.1-9 14-5.5-6.7-8-15-8.2 2-15 7 .3-8.9 4-17-8.2-.6-16 2 2.3-9.3 8-17-7.5-4.1-16-5z"/></clipPath>
<use href="#${u}-h" fill="#704b68"/>
<g clip-path="url(#${u}-hc)">
<path d="M212 60l-28 24-54 0 2 34q-11.6 0-20 8-15.2-14.2-36-14l4 58 132 0z" fill="#452a52"/>
<path d="M106 90q2.6-10.9 12-17l14-7-12 14q-7.2 6.4-8 16z" fill="#a57585"/></g>
<use href="#${u}-h" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M138 116l2 26q11 6.9 16 19 15.1-3.1 30 1 5.9-10.7 17-16-.2-16.6 6-32z" fill="#f8d7ab" stroke="#1d1830" stroke-width="5"/>
<path d="M147 124l7-12 12-4 13-3 13 2 10 6-4 19q-4.1 9.6-13 15-11.5 3.7-23 0-7.3-3.7-11-11z" fill="#4a0f2c" stroke="#1d1830" stroke-width="3"/>
<path d="M157 145c0-4.6 0-9.1 3-13 3.1-3.9 7.1-5.6 12-6 5-.4 9.4 .5 13 4 3.8 3.8 3.9 8.9 4 14q-15 5-32 1z" fill="url(#${u}-em)"/>
<path d="M140 122q-.6-8.2 2-16 3.7-9.6 13-14 7.5-4.1 16-5l18-1q7.8 1.9 13 8 7.2 9.3 6 21l-16-8q-6.1-3.6-13-2-7.8-.8-14 4-6.5 1.3-12 5z" fill="#f8d7ab" stroke="#1d1830" stroke-width="4"/>
<g fill="#fff6dc" stroke="#1d1830" stroke-width="2"><path d="M152 114l11-4-2 20z"/><path d="M190 107l11 4-7 16z"/><path d="M156 144l2-14q8.1 7.2 9 18z"/><path d="M182 148l10-17q3.1 3.4 3 8z"/></g>
<path d="M173 88q10.3-4.7 21-1 2.7 4.5 0 9-3 6.5-10 5-5.7 .7-9-4z" fill="#1d1830"/><path d="M177 90c-.6-2.6 4.4-1.9 7-1.5 1.6 .2 3.2 .1 4 1.5 1.2 2.1-3.6 2.7-6 2.5-2.1-.1-4.6-.5-5-2.5z" fill="#9a86a4"/>
<path d="M150 106c2.4-1.6 4.7-3.2 7.7-4.7 3-1.5 5.6-2.4 8.3-3.3-3.2-.5-6.5-.9-9.7 .7-3.2 1.6-4.7 4.5-6.3 7.3z M150 112c2.8-1.1 5.6-2.1 8.7-3.7 2.8-1.4 5-2.9 7.3-4.3-2.9 .1-5.7 .3-8.7 1.7-3.2 1.5-5.3 3.9-7.3 6.3z" fill="#d5977f"/>
<path d="M146 54l7 10-5 6 16 17-6-14 7-6-6-12z" fill="url(#${u}-em)" stroke="#33193c" stroke-width="2.5"/>
<g data-part="eyes" style="transform-origin:160px 86px">
<path d="M132 80l29 12-11 7q-7.5 .1-13-5z" fill="#ffe066" stroke="#1d1830" stroke-width="2"/><path d="M145 85l11 5-4 7-7-1z" fill="#ff7a1f"/><ellipse cx="150.500" cy="91.500" rx="2.200" ry="3.600" fill="#2a1026"/>
<path d="M173 84l23-13-1 9q-3.1 5.2-9 6z" fill="#ffe066" stroke="#1d1830" stroke-width="2"/><path d="M180 80l8-5 1 9-7 1z" fill="#ff7a1f"/><ellipse cx="185" cy="80.500" rx="1.800" ry="3.200" fill="#2a1026"/>
</g>
<path d="M126 73l8-2q17 4.4 31 15l-1 8-34-13z" fill="#704b68" stroke="#1d1830" stroke-width="3"/><path d="M170 81l20-15q4.5-.9 9 0l-2 7-25 15z" fill="#704b68" stroke="#1d1830" stroke-width="3"/></g>
</g>
</g>
</g>
</svg>`,
};
