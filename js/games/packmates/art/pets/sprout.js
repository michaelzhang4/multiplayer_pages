// The sprout that stands up where a Sporling fell: small, new, and at once on its feet. It looks to the right.
export default {
  base: (u) => `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="${u}-ir" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="#11684a"/><stop offset=".5" stop-color="#34b45c"/><stop offset=".9" stop-color="#d4ff7a"/></linearGradient>
<clipPath id="${u}-bc"><path id="${u}-b" d="M74 150C64 172 62 196 78 210C96 224 146 224 164 210C180 196 178 172 168 150Z"/></clipPath>
<clipPath id="${u}-cc"><path id="${u}-c" d="M46 146C44 100 78 74 122 74C166 74 200 100 198 146C198 160 182 164 168 160C140 152 104 152 76 160C62 164 46 160 46 146Z"/></clipPath>
<clipPath id="${u}-l1c"><path id="${u}-l1" d="M124 62C112 34 88 22 60 26C64 52 90 68 124 62Z"/></clipPath>
<clipPath id="${u}-l2c"><path id="${u}-l2" d="M124 62C126 36 146 16 178 14C180 42 158 64 124 62Z"/></clipPath>
<clipPath id="${u}-e1c"><path d="M98 184C96 172 100 164 110 163C120 163 125 171 125 182C125 193 120 200 112 200C104 200 99 194 98 184Z"/></clipPath>
<clipPath id="${u}-e2c"><path d="M141 182C141 171 145 163 153 163C161 163 165 171 164 182C163 193 158 200 151 199C144 199 141 192 141 182Z"/></clipPath>
</defs>
<g data-part="body" stroke-linecap="round" stroke-linejoin="round" style="transform-origin:120px 224px">
<path d="M84 204C70 208 64 216 68 222C74 228 98 228 106 224C110 218 106 208 100 204Z" fill="#f3d9b4" stroke="#1d1830" stroke-width="5"/>
<path d="M136 206C130 212 130 220 136 224C146 228 172 228 178 222C180 214 170 206 158 204Z" fill="#fdeacb" stroke="#1d1830" stroke-width="5"/>
<use href="#${u}-b" fill="#fdeacb"/>
<g clip-path="url(#${u}-bc)"><path d="M60 148H182V162C150 156 100 156 60 168Z" fill="#d6a698"/><path d="M60 160C66 196 86 214 132 222H60Z" fill="#e6c3a6"/></g>
<use href="#${u}-b" fill="none" stroke="#1d1830" stroke-width="5"/>
<path d="M70 176C58 178 52 188 56 194C62 200 74 196 80 188Z" fill="#fdeacb" stroke="#1d1830" stroke-width="5"/>
<path d="M172 176C184 172 194 164 196 170C200 180 188 194 172 194Z" fill="#fdeacb" stroke="#1d1830" stroke-width="5"/>
<g data-part="head" style="transform-origin:122px 160px">
<path d="M122 82C120 74 121 68 124 60" fill="none" stroke="#1d1830" stroke-width="12"/><path d="M122 82C120 74 121 68 124 60" fill="none" stroke="#4fc562" stroke-width="5"/>
<use href="#${u}-l1" fill="#4fc562"/><g clip-path="url(#${u}-l1c)"><path d="M60 26C84 34 106 46 124 62C90 70 60 56 60 26Z" fill="#1f7d5a"/></g><use href="#${u}-l1" fill="none" stroke="#1d1830" stroke-width="5"/>
<use href="#${u}-l2" fill="#7edb6b"/><g clip-path="url(#${u}-l2c)"><path d="M178 14C160 30 142 44 124 62C158 66 184 44 178 14Z" fill="#4fc562"/></g><use href="#${u}-l2" fill="none" stroke="#1d1830" stroke-width="5"/>
<use href="#${u}-c" fill="#d83e50"/>
<g clip-path="url(#${u}-cc)"><path d="M40 128C52 146 92 144 122 142C156 140 186 134 204 108V172H40Z" fill="#8b2152"/><path d="M70 108C80 92 98 84 116 83C100 92 86 102 82 116C78 122 66 118 70 108Z" fill="#ff8a86"/></g>
<g fill="#fff1d6" stroke="none"><ellipse cx="104" cy="122" rx="11" ry="9"/><ellipse cx="148" cy="100" rx="13" ry="10.500"/><ellipse cx="178" cy="130" rx="8" ry="8"/><ellipse cx="66" cy="138" rx="6" ry="5"/></g>
<use href="#${u}-c" fill="none" stroke="#1d1830" stroke-width="5"/>
<g data-part="eyes" style="transform-origin:131px 182px">
<g clip-path="url(#${u}-e1c)"><path d="M90 158H130V204H90Z" fill="#fff"/><ellipse cx="114" cy="184" rx="9.500" ry="13.500" fill="url(#${u}-ir)" stroke="#0f4a3c" stroke-width="2"/><ellipse cx="114" cy="184" rx="5" ry="8.500" fill="#12222e"/></g>
<g clip-path="url(#${u}-e2c)"><path d="M136 158H170V204H136Z" fill="#fff"/><ellipse cx="154" cy="183" rx="8" ry="13" fill="url(#${u}-ir)" stroke="#0f4a3c" stroke-width="2"/><ellipse cx="154" cy="183" rx="4.200" ry="8" fill="#12222e"/></g>
<g fill="#fff"><circle cx="109.500" cy="177" r="4.200"/><circle cx="118" cy="191" r="2.200"/><circle cx="150.500" cy="176.500" r="3.600"/><circle cx="157.500" cy="190" r="1.900"/></g>
<path d="M93 173C98 163 108 159 119 163C122 164 125 168 126 172C115 167 104 167 93 173Z" fill="#1d1830"/><path d="M140 172C142 165 148 160 155 161C161 162 166 166 167 172C158 167 149 167 140 172Z" fill="#1d1830"/>
</g>
<path d="M126 203C131 207 138 207 143 202" fill="none" stroke="#1d1830" stroke-width="4"/>
<g fill="#ff9d8a"><ellipse cx="93" cy="200" rx="7" ry="4.200"/><ellipse cx="168" cy="198" rx="5.500" ry="3.800"/></g>
</g>
</g>
</svg>`,
};
