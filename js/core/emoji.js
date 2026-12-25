// The emoji on offer, and the check that something is an emoji at all: what a partner's page sends could be anything.

const list = (text) => text.trim().split(/\s+/);

/** What the quick row starts with. It fills up with whatever this person uses. */
export const QUICK = list('😂 😛 😜 ❤️ 👍 🎉 😱 🤔 😭 🤪 😝 🥳 😎 🙈');

/** Many, not all: no country flags, which Windows cannot draw, and few that are too new for an older phone. */
export const GROUPS = [
  ['Faces', list(`
    😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢
    🤮 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 🫠 🫡 🫢 🫣 😈 👿 💀 ☠️ 💩
    🤡 👹 👺 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊`)],
  ['Hands and people', list(`
    👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 👂 👃 🧠 👀 👁️ 👅 👄 💋 👶 👧 👦 👩 👨 👵
    👴 🤦 🤷 🙅 🙆 🙋 🙇 💁 🕵️ 🥷 👸 🤴 🦸 🦹 🧙 🧚 🧛 🧜 🧞 🧟 💃 🕺 👯 🧘 🏃 👫 👭 👬 💏`)],
  ['Animals and nature', list(`
    🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🕷️ 🦂 🐢 🐍 🦎 🦖 🦕 🐙 🦑 🦐 🦀 🐡 🐠 🐬 🐳 🦈 🐊
    🐘 🦒 🦘 🐑 🐐 🦙 🐕 🐈 🦥 🦦 🦔 🐾 🌵 🎄 🌲 🌴 🌱 🍀 🍁 🍄 💐 🌹 🌻 🌸 🌈 ☀️ 🌙 ⭐ 🌟 ☁️ ⚡ ❄️ ☃️ 🔥 💧 🌊 🌍`)],
  ['Food', list(`
    🍎 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🌶️ 🌽 🥕 🥔 🥐 🍞 🧀 🥚 🍳 🥞 🥓 🍗 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🥗 🍝 🍜 🍣 🍱 🥟 🍤 🍚 🍦 🍩 🍪 🎂 🍰 🧁
    🍫 🍬 🍭 🍿 ☕ 🍵 🧋 🥤 🍺 🍻 🥂 🍷 🍸 🍹 🧊`)],
  ['Fun and travel', list(`
    🎉 🎊 🎈 🎁 🎃 🎆 🏆 🥇 🥈 🥉 ⚽ 🏀 🏈 ⚾ 🎾 🏐 🏓 🏸 🥊 🎯 🎳 🎮 🕹️ 🎲 🧩 ♟️ 🎰 🎨 🎬 🎤 🎧 🎸 🎹 🥁 🎺 🎻 🪄 🚗 🚀 ✈️ 🚁 🚲 🛸 ⛵ 🏖️ 🏝️ 🏠 🏰 🗿`)],
  ['Things', list(`
    💡 🔦 💣 🧨 💎 💰 💸 ⏰ ⏳ 📱 💻 📷 📞 🔑 🔒 🔨 ⚙️ 🧲 ⚔️ 🛡️ 🔮 🧸 🎒 👑 👓 🕶️ 🎩 👠 👟 💄 💍 📌 ✂️ 📚 ✏️ 🔍 🚽 🛁 🛏️ 🚪 🧻 🧹 🗑️ ⚰️`)],
  ['Hearts and signs', list(`
    ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 💤 💬 💭 ❗ ❓ ‼️ ⁉️ ✅ ❌ ⭕ 🚫 ⛔ ⚠️ ♻️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🔔 🎵 🎶 🆗
    🆒 🆕 🔝 🏁 🚩 🏳️‍🌈 🏴‍☠️`)],
];

// One emoji after Unicode's UTS #51: a flag, a key, or a picture, dressed or joined with others (a family has four). Extended_Pictographic also
// covers the places Unicode keeps free, so an emoji newer than this browser passes. Text and lone digits do not.
const TONE = '\\p{Emoji_Modifier}', PICTURE = `\\p{Extended_Pictographic}[\\uFE0F${TONE}]?`;
const ONE = `(?:\\p{Regional_Indicator}{2}|[0-9#*]\\uFE0F?\\u20E3|\\u{1F3F4}[\\u{E0020}-\\u{E007E}]{1,10}\\u{E007F}|${PICTURE}(?:\\u200D${PICTURE}){0,4}|${TONE})`;
const WHOLE = new RegExp(`^${ONE}$`, 'u'), ANY = new RegExp(ONE, 'gu');

export const isEmoji = (v) => typeof v === 'string' && v.length <= 40 && WHOLE.test(v);
/** The emoji in something typed or pasted. */
export const findEmoji = (text) => String(text).slice(0, 400).match(ANY) ?? [];

/** The quick row: what was used most, then the usual ones. @param {Record<string, number>} used */
export function quickRow(used = {}) {
  const mine = Object.entries(used).filter(([e, n]) => isEmoji(e) && n > 0).sort((a, b) => b[1] - a[1]).map(([e]) => e);
  return [...new Set([...mine, ...QUICK])].slice(0, QUICK.length);
}
/** Counts one more use. Old habits fade: once something has 40 uses, everything is halved. */
export function countUse(used, emoji) {
  const next = { ...used, [emoji]: (Number(used[emoji]) || 0) + 1 };
  return next[emoji] < 40 ? next : Object.fromEntries(Object.entries(next).map(([e, n]) => [e, Math.floor(n / 2)]).filter(([, n]) => n > 0));
}
