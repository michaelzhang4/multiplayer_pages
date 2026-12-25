// Phone keyboards cover the lower half of the page without telling its layout. While one is open, #app is exactly the
// part that can still be seen, so a game only has to follow the size of its root. See ARCHITECTURE.md, "Lifecycle".
const KEYBOARD_PX = 120; // whatever covers less than this is a toolbar

/** What is typed inside `node` stays there: the games listen for keys on the document. */
export function keepKeys(node) {
  const down = new Set();
  node.addEventListener('keydown', (e) => { e.stopPropagation(); down.add(e.code); });
  node.addEventListener('keypress', (e) => e.stopPropagation());
  node.addEventListener('keyup', (e) => { if (down.delete(e.code)) e.stopPropagation(); }); // a key that went down in the game has to come up there
}

export function followKeyboard() {
  const seen = window.visualViewport, page = document.documentElement;
  if (!seen) return;
  const fit = () => {
    const height = seen.height * seen.scale; // zooming in shows less of the page too, but covers nothing
    const open = page.clientHeight - height > KEYBOARD_PX;
    const pushed = seen.scale === 1 && seen.offsetTop >= 1; // iOS 26 can leave the page a little too high after the keyboard has gone
    page.toggleAttribute('data-keyboard', open);
    if (!open && !pushed) { page.style.removeProperty('--seen'); page.style.removeProperty('--seen-top'); return; }
    if (scrollY) scrollTo(0, 0); // iPhones scroll the page to the field; everything fits now
    page.style.setProperty('--seen', `${Math.round(height)}px`);
    page.style.setProperty('--seen-top', `${Math.round(seen.offsetTop)}px`);
  };
  seen.addEventListener('resize', fit);
  seen.addEventListener('scroll', fit);
  fit();
}
