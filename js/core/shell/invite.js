// Copy or share the room link.
import { APP_NAME } from '../../config.js';
import { toast } from '../ui.js';
import { roomLink } from './env.js';

export const canShare = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;

export async function copyLink(code) {
  const text = roomLink(code);
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const box = Object.assign(document.createElement('textarea'), { value: text });
    box.style.cssText = 'position:fixed;opacity:0';
    document.body.append(box);
    box.select();
    try { ok = document.execCommand('copy'); } catch { /* not available */ }
    box.remove();
  }
  toast(ok ? 'Link copied. Send it to whoever should play.' : 'Copy did not work here. Select the link and copy it by hand.', { tone: ok ? 'good' : 'bad' });
  return ok;
}

export async function shareLink(code) {
  try { await navigator.share({ title: APP_NAME, text: 'Play with me', url: roomLink(code) }); } catch { /* closed the sheet */ }
}

export const invite = (code) => (canShare() ? shareLink(code) : copyLink(code));
