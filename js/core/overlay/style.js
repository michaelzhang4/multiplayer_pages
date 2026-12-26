// The overlay ships its own styles, so a game only needs createOverlay(). Buttons use the shared classes.
const CSS = `
.mpo-layer { position: absolute; inset: 0; z-index: 40; overflow: hidden; contain: layout paint style; pointer-events: none;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.mpo-layer[data-hot] { pointer-events: auto; touch-action: none; }
.mpo-stage { position: absolute; left: 0; top: 0; pointer-events: none; }
.mpo-stage .mpo-ink { position: absolute; left: 0; top: 0; width: 100%; height: 100%; max-width: none; overflow: visible; }
.mpo-ink path { stroke: rgb(12 14 20 / .82); stroke-width: 2.6px; stroke-linejoin: round; paint-order: stroke; }
.mpo-ink path.mpo-fade { opacity: 0; transition: opacity .7s ease-in; }
.mpo-ink path.mpo-gone { opacity: 0; transition: opacity .13s linear; }
.mpo-0 { --c: var(--mpo-c0); --c-ink: var(--mpo-i0); }
.mpo-1 { --c: var(--mpo-c1); --c-ink: var(--mpo-i1); }
.mpo-2 { --c: var(--mpo-c2); --c-ink: var(--mpo-i2); }
.mpo-3 { --c: var(--mpo-c3); --c-ink: var(--mpo-i3); }
.mpo-ink path { fill: var(--c); }

.mpo-cursor { position: absolute; left: 0; top: 0; width: 0; height: 0; opacity: 0; visibility: hidden;
  transition: opacity .25s linear, visibility 0s .25s; }
.mpo-cursor[data-on] { opacity: 1; visibility: visible; transition: opacity .12s linear; will-change: transform; }
/* Always two classes on our artwork, so a game's blanket "svg { display: block; width: 100% }" does not win. */
.mpo-cursor .mpo-a { position: absolute; display: none; overflow: visible; filter: drop-shadow(0 1px 2px rgb(0 0 0 / .45)); }
.mpo-cursor[data-kind="arrow"] .mpo-a-arrow, .mpo-cursor[data-kind="pen"] .mpo-a-pen, .mpo-cursor[data-kind="ghost"] .mpo-a-ghost { display: block; }
.mpo-cursor .mpo-a-arrow { left: -3px; top: -2px; width: 24px; height: 24px; }
.mpo-cursor .mpo-a-pen { left: -2px; top: -26px; width: 28px; height: 28px; }
.mpo-cursor .mpo-a-ghost { left: -7px; top: -32px; width: 34px; height: 34px; transform-origin: 20% 95%; animation: mpo-bob 1.7s ease-in-out infinite; }
.mpo-cursor:not([data-on]) .mpo-a-ghost { animation: none; }
.mpo-eyes { transform: translate(var(--ex, 0px), var(--ey, 0px)); }
.mpo-tag { position: absolute; left: 15px; top: 17px; max-width: 13ch; padding: 2px 7px 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font: 600 12px/1.25 var(--font-body, system-ui, sans-serif); color: var(--c-ink); background: var(--c); border-radius: 8px; box-shadow: 0 0 0 1.5px rgb(12 14 20 / .8); }
.mpo-cursor[data-kind="pen"] .mpo-tag { left: 10px; top: 6px; }
.mpo-cursor[data-kind="ghost"] .mpo-tag { left: 24px; top: -10px; }
.mpo-cursor[data-flip-x] .mpo-tag { left: auto; right: 6px; }
.mpo-cursor[data-flip-y] .mpo-tag { top: auto; bottom: 8px; }

.mpo-mark { position: absolute; width: 0; height: 0; }
.mpo-mark i { position: absolute; left: -32px; top: -32px; width: 64px; height: 64px; box-sizing: border-box; border-radius: 50%; opacity: 0; }
.mpo-ping i { border: 4px solid var(--c); box-shadow: 0 0 0 1.5px rgb(12 14 20 / .7), inset 0 0 0 1.5px rgb(12 14 20 / .7); animation: mpo-ring .95s cubic-bezier(.15,.7,.3,1) both; }
.mpo-ping i:nth-child(2) { animation-delay: .22s; }
.mpo-ping i:nth-child(3) { left: -7px; top: -7px; width: 14px; height: 14px; border-width: 0; background: var(--c); animation: mpo-dot 1.2s ease-out both; }
.mpo-touch i { left: -20px; top: -20px; width: 40px; height: 40px; background: var(--c); box-shadow: 0 0 0 2px rgb(12 14 20 / .7); animation: mpo-tap .8s ease-out both; }

@keyframes mpo-ring { from { transform: scale(.12); opacity: 1; } 55% { opacity: .95; } to { transform: scale(1.35); opacity: 0; } }
@keyframes mpo-dot { 0% { transform: scale(0); opacity: 1; } 18% { transform: scale(1.25); } 30%, 65% { transform: scale(1); opacity: 1; } to { transform: scale(.6); opacity: 0; } }
@keyframes mpo-tap { from { transform: scale(.4); opacity: .75; } to { transform: scale(1); opacity: 0; } }
@keyframes mpo-bob { 0%, 100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-3px) rotate(4deg); } }

.mpo-tools { display: inline-flex; align-items: center; gap: 6px; }
.mpo-tools .mpo-icon { display: block; width: 20px; height: 20px; pointer-events: none; }
.mpo-tools button { flex: none; touch-action: manipulation; }
.mpo-extra { display: inline-flex; align-items: center; gap: 2px; }
.mpo-tools .mpo-pen { gap: 7px; min-height: 38px; padding: 5px 12px; font-size: .9375rem; }
.mpo-tools .mpo-pen[aria-pressed="true"] { background: var(--accent, #ffc65c); border-color: var(--accent, #ffc65c); color: var(--accent-ink, #231800); --mpo-me: currentColor; }
.mpo-tools .mpo-pen[aria-pressed="true"] .mpo-key { background: none; border-color: currentColor; }
.mpo-tools .icon-btn[aria-pressed="true"] { color: var(--accent, #ffc65c); box-shadow: inset 0 0 0 2px var(--accent, #ffc65c); }
.mpo-tools .icon-btn:disabled { opacity: .4; cursor: default; }

@media (prefers-reduced-motion: reduce) {
  .mpo-cursor .mpo-a-ghost { animation: none; }
  .mpo-ping i, .mpo-ping i:nth-child(3), .mpo-touch i { animation: none !important; opacity: .95; } /* shown still, then removed by script */
  .mpo-ping i:nth-child(2) { display: none; }
}
`;

let users = 0;
let node = null;

/** Adds the stylesheet for the first overlay on the page; the returned function removes it with the last one. */
export function useStyles() {
  if (!users++) {
    node = document.createElement('style');
    node.dataset.for = 'overlay';
    node.textContent = CSS;
    document.head.append(node);
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (!--users) { node.remove(); node = null; }
  };
}
