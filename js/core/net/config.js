// Third-party infrastructure used to connect two players. Edit this file to add or swap servers.
// None of these services can read a game: they see hashed topic names and ciphertext only.

/** Neutral namespace shared by everyone using this site. Keep it free of personal or project names. */
export const APP_ID = 'duo-table-1';

/**
 * Public MQTT brokers (secure WebSocket). They carry encrypted game traffic until a direct connection is up,
 * or for the whole game when a network does not allow one. They also introduce the two browsers to each other.
 * Every reachable broker is used at once, so both players always share at least one. Dead ones cost nothing.
 */
export const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
];

/** Nostr relays: a second, independent way for the two browsers to find each other. All on port 443. */
export const NOSTR_RELAYS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://relay.ditto.pub',
  'wss://nostr.data.haus',
  'wss://relay.guggero.org',
];

/**
 * Relays that also carry the (encrypted) game when a network blocks both direct connections and the MQTT ports.
 * Must accept ephemeral events from anyone. Used sparingly: they are rate limited and run by volunteers.
 */
export const BACKUP_RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.snort.social'];

/** STUN tells a browser its public address so a direct connection can be attempted. Free and stateless. */
export const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/**
 * TURN (optional). Not needed: when no direct connection is possible the encrypted MQTT relay takes over.
 * With TURN those players get lower latency. Free tiers exist (Cloudflare, metered.ca, expressturn.com).
 * Anything put here is public, so use credentials that are limited to TURN.
 */
export const TURN_SERVERS = [
  // { urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:443?transport=tcp'], username: 'user', credential: 'secret' },
];

/** Milliseconds. */
export const TIMING = {
  tick: 1000,
  helloFast: 1000, // while looking for the partner
  helloSlow: 4000, // host idling, or a guest that was told the room is full
  pingDirect: 2000, // on the path in use
  pingRelay: 3000,
  pingSpare: 15000, // on the relay while the direct path is in use
  directStall: 3000, // unanswered ping on the direct path: use the relay
  lost: 7000, // unanswered ping on every path: "reconnecting"
  stuck: 2500, // a message still not confirmed over the relays: use all of them, the backups too
  shout: 30000, // and keep doing that for this long
  directRetry: 15000, // the same on the direct path: use the relay for this long, then try the direct path again
  leadNew: 5000, // two guests and no host: so long a page that has never heard one waits until somebody else may lead
  leadLeft: 15000, // so long after the host said goodbye, or fell silent while nobody was looking at his page. A reload takes a slow phone 5 to 9 s
  leadLost: 30000, // so long after he just fell silent: a dropout
  holdSeat: 6000, // after a player vanished (usually a reload) somebody who was already told "full" keeps waiting this long
  volatileRelay: 100, // at most one cursor packet per 100 ms on public brokers
  volatileBackup: 400, // and far fewer on the backup relays
  giveUp: 20000, // nothing reachable at all: tell the player (we keep trying)
};
