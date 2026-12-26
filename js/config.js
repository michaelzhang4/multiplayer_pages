// The one place for the product's name and the player colours.
export const APP_NAME = 'Tandem';

/**
 * Raise this by one whenever two versions of the site could no longer play together: a changed message, a changed rule,
 * a changed state. Browsers keep files from GitHub Pages for about ten minutes, so after a deploy one player can still
 * have the old version. Both pages compare this number when they meet and ask for a refresh if it differs.
 */
export const PROTOCOL = 17;

/** Player colours. All are readable on the dark surfaces and distinct from each other. */
export const PALETTE = [
  { id: 'coral', name: 'Coral', hex: '#ff7a66' },
  { id: 'teal', name: 'Teal', hex: '#41cdbb' },
  { id: 'sky', name: 'Sky', hex: '#6db3ff' },
  { id: 'lime', name: 'Lime', hex: '#b4d95a' },
  { id: 'rose', name: 'Rose', hex: '#ff8fc0' },
  { id: 'lilac', name: 'Lilac', hex: '#b9a2ff' },
  { id: 'gold', name: 'Gold', hex: '#f0c04a' },
  { id: 'bone', name: 'Bone', hex: '#e6dcc8' },
];
