// Inline SVG used on the board and in the HUD. Trusted static markup; colours come from CSS (currentColor).
const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;

export const MINE_SVG = svg('<path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>'
  + '<circle cx="12" cy="12" r="6.7" fill="currentColor"/><circle cx="9.6" cy="9.5" r="1.8" fill="#fff" opacity=".9"/>');

export const GHOST_SVG = svg('<path d="M12 2.4c-4.5 0-7.6 3.3-7.6 7.9v10.1c0 .9 1 1.3 1.6.8l1.9-1.6 2.2 1.8c.4.3.8.3 1.2 0l.7-.6.7.6c.4.3.8.3 1.2 0l2.2-1.8 1.9 1.6c.6.5 1.6.1 1.6-.8V10.3c0-4.6-3.1-7.9-7.6-7.9z" fill="currentColor"/>'
  + '<circle cx="9.2" cy="10.4" r="1.6" fill="#12151d"/><circle cx="14.8" cy="10.4" r="1.6" fill="#12151d"/>');

export const HEART_SVG = svg('<path d="M12 20.6S3.8 15.7 3.8 9.5A4.7 4.7 0 0 1 12 6.7a4.7 4.7 0 0 1 8.2 2.8C20.2 15.7 12 20.6 12 20.6z" fill="currentColor"/>');

export const TAP_SVG = svg('<circle cx="12" cy="12" r="3.6" fill="currentColor"/><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/>');

export const CLOCK_SVG = svg('<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.4V12l3.200 2" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>');

export const CROSS_SVG = svg('<path d="M4 4l16 16M20 4 4 20" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>');
