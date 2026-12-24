// Phone keyboards cover the lower half of the page without telling its layout. While one is open, #app is exactly the
// part that can still be seen, so a game only has to follow the size of its root. See ARCHITECTURE.md, "Lifecycle".
const KEYBOARD_PX = 120; // whatever covers less than this is a toolbar

export function followKeyboard() {
  const seen = window.visualViewport, page = document.documentElement;
  if (!seen) return;
  const fit = () => {
    const height = seen.height * seen.scale; // zooming in shows less of the page too, but covers nothing
    const open = page.clientHeight - height > KEYBOARD_PX;
    page.toggleAttribute('data-keyboard', open);
    if (!open) { page.style.removeProperty('--seen'); page.style.removeProperty('--seen-top'); return; }
    if (scrollY) scrollTo(0, 0); // iPhones scroll the page to the field; everything fits now
    page.style.setProperty('--seen', `${Math.round(height)}px`);
    page.style.setProperty('--seen-top', `${Math.round(seen.offsetTop)}px`);
  };
  seen.addEventListener('resize', fit);
  seen.addEventListener('scroll', fit);
  fit();
}
