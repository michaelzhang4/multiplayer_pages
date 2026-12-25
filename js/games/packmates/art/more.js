// Two more signs in one colour, like those in things.js: 24 × 24, whatever colour the text around them has.
const sign = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${inner}</svg>`;
const stroke = (d, w = 2.8) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const MORE_SIGNS = {
  /** One for the other. */
  swap: sign(stroke('M4 8.2H18.5M14.2 3.6l4.6 4.6-4.6 4.6M20 16.2H5.5M9.800 11.600 5.200 16.200l4.600 4.600')),
  /** What the evening brings. */
  evening: sign(`<path d="M13.200 2.600A9.800 9.800 0 1 0 21.400 15.600 8.200 8.200 0 0 1 13.200 2.600z" fill="currentColor"/>${stroke('M18.600 3.600V8.800M16 6.200H21.200', 2.200)}`),
};

/** It lies where somebody rests. 48 × 30, in its own colours. */
export const PILLOW = '<svg viewBox="0 0 48 30" aria-hidden="true" focusable="false"><path d="M5.500 4C17 8 31 8 42.500 4c2.600-.900 4.300 1 3.500 3.400-2 6-2 10.200 0 16.200.800 2.400-.900 4.300-3.500 3.400C31 23.200 17 23.200 5.500 27 2.900 27.900 1.200 26 2 23.600c2-6 2-10.200 0-16.200C1.200 5 2.900 3.100 5.500 4z" fill="#e6ebff" stroke="#1b1636" stroke-width="2.600" stroke-linejoin="round"/><path d="M6 23.500c12-3.800 24-3.800 36 0" fill="none" stroke="#a9b8ee" stroke-width="2.600" stroke-linecap="round"/><path d="M19.500 11.200h9l-9 7.600h9" fill="none" stroke="#7d8fd6" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/></svg>';
