/**
 * @file Send quotas, global and per IP. Counters live in memory and are not
 * shared, so a second instance multiplies every budget by the instance count.
 *
 * Per IP: at most one accepted send per 30 seconds, and 5 per sliding hour.
 * Globally: 20 per sliding hour and 50 per sliding day.
 * IPv6 is keyed by its /64, so a household that rotates addresses shares a
 * bucket. IPv4-mapped addresses (::ffff:a.b.c.d) use the IPv4 key.
 *
 * Only accepted sends are stored. Each attempt drops timestamps outside the
 * longest window that still applies, so a quiet process does not need a timer.
 * 
 * @author Eneko Sanz <contact@eneko.me>
 * @copyright 2020–2026 Eneko Sanz
 * @license MIT
 */

const IP_GAP_MS = 30 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const IP_HOUR_MAX = 5;
const GLOBAL_HOUR_MAX = 20;
const GLOBAL_DAY_MAX = 50;

/**
 * Builds the in-memory limiter. `now` replaces `Date.now` so a test can move
 * the clock; production calls this with no arguments.
 *
 * @param {{ now?: () => number }} [options]
 */
export function createContactLimiter(options) {
  const now = options && options.now ? options.now : Date.now;
  /**
   * Accepted sends for each client bucket, oldest first. The key comes from
   * `clientKey`. Timestamps older than an hour are removed on the next attempt.
   * @type {Map<string, number[]>}
   */
  const ipSends = new Map();
  /**
   * Every accepted send, oldest first. Timestamps older than a day are removed
   * on the next attempt.
   * @type {number[]}
   */
  const globalSends = [];

  return {
    /**
     * Records a send when the quotas allow it. Call this immediately before
     * the message is handed to SMTP: a later failure still consumes the slot.
     *
     * @param {string} ip
     * @returns {{ ok: true } | { ok: false, retryAfter: number }}
     */
    tryAccept(ip) {
      const t = now();

      // Drop history that can no longer affect a decision. Global timestamps
      // older than a day go. Per-client timestamps older than an hour go, and
      // a client with nothing left is removed. It runs on every attempt, so
      // the limiter needs no timer.
      dropOlderThan(globalSends, t - DAY_MS);
      for (const [key, stamps] of ipSends) {
        dropOlderThan(stamps, t - HOUR_MS);
        if (stamps.length === 0) ipSends.delete(key);
      }

      // For each quota that is already full, note how long until its oldest
      // timestamp ages out.
      const waits = [];

      // GLOBAL_DAY_MAX per day, all clients. The list above is already just
      // the last day.
      if (globalSends.length >= GLOBAL_DAY_MAX) {
        waits.push(globalSends[0] + DAY_MS - t);
      }

      // GLOBAL_HOUR_MAX per hour, all clients. Count timestamps newer than
      // one hour ago.
      let hourCount = 0;
      let oldestThisHour;
      for (let i = 0; i < globalSends.length; i++) {
        if (globalSends[i] > t - HOUR_MS) {
          if (oldestThisHour === undefined) oldestThisHour = globalSends[i];
          hourCount++;
        }
      }
      if (hourCount >= GLOBAL_HOUR_MAX) {
        waits.push(oldestThisHour + HOUR_MS - t);
      }

      const key = clientKey(ip);
      const stamps = ipSends.get(key) || [];

      // Check if the client has sent within the last IP_GAP_MS.
      if (stamps.length > 0 && t - stamps[stamps.length - 1] < IP_GAP_MS) {
        waits.push(IP_GAP_MS - (t - stamps[stamps.length - 1]));
      }

      // Check if the client has sent more than IP_HOUR_MAX times in the last
      // hour (the list was trimmed to the last hour above).
      if (stamps.length >= IP_HOUR_MAX) {
        waits.push(stamps[0] + HOUR_MS - t);
      }

      // The longest wait is the one that matters: every full quota has to clear
      // before the next send is allowed. Round up to seconds, and at least 1.
      if (waits.length > 0) {
        const waitMs = Math.max.apply(null, waits);
        return { ok: false, retryAfter: Math.max(1, Math.ceil(waitMs / 1000)) };
      }

      // Every quota has room.
      stamps.push(t);
      ipSends.set(key, stamps);
      globalSends.push(t);
      return { ok: true };
    }
  };
}

/**
 * Drops every timestamp at or before `cutoff` from the front of `stamps`.
 * The list is kept sorted ascending, so the scan stops at the first newer
 * one. The same array is mutated; callers keep their reference to it.
 *
 * @param {number[]} stamps
 * @param {number} cutoff
 */
function dropOlderThan(stamps, cutoff) {
  let i = 0;
  while (i < stamps.length && stamps[i] <= cutoff) i++;
  if (i > 0) stamps.splice(0, i);
}

/**
 * Returns the quota bucket for an address.
 *
 * IPv4 (`1.2.3.4`) is used unchanged. That same client is sometimes reported
 * as `::ffff:1.2.3.4`: the dotted address written with an IPv6 prefix. The
 * prefix is removed, so both spellings share one bucket.
 *
 * A real IPv6 address has eight groups. The first four name the network, and
 * the last four are a host id that one household rotates. Only the first four
 * are kept, so those rotating addresses share one bucket.
 *
 * A missing address is `'unknown'`.
 *
 * @param {string} ip
 * @returns {string}
 */
function clientKey(ip) {
  if (typeof ip !== 'string' || ip === '') return 'unknown';

  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];
  if (ip.indexOf(':') === -1) return ip;

  const groups = expandIpv6(ip);
  if (!groups) return ip.toLowerCase();
  return groups.slice(0, 4).map(group => group.padStart(4, '0')).join(':');
}

/**
 * Expands an IPv6 address to 8 hex groups, or returns null when it is not
 * a usable address. The zone id (the % suffix) is ignored.
 *
 * @param {string} ip
 * @returns {string[]|null}
 */
function expandIpv6(ip) {
  const zone = ip.indexOf('%');
  const address = (zone === -1 ? ip : ip.slice(0, zone)).toLowerCase();
  const halves = address.split('::');
  if (halves.length > 2) return null;

  const head = parseGroups(halves[0]);
  if (!head) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;

  const tail = parseGroups(halves[1]);
  if (!tail) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;

  const zeros = [];
  for (let i = 0; i < missing; i++) zeros.push('0');
  return head.concat(zeros, tail);
}

/**
 * Splits one side of an IPv6 address, the part before or after `::`, into
 * hex groups. An empty side is valid: `::` at the start or the end contributes
 * nothing, so it returns `[]`. Returns null when a group is not 1–4 hex digits.
 *
 * @param {string} part
 * @returns {string[]|null}
 */
function parseGroups(part) {
  if (part === '') return [];
  const groups = part.split(':');
  for (let i = 0; i < groups.length; i++) {
    if (!/^[0-9a-f]{1,4}$/.test(groups[i])) return null;
  }
  return groups;
}
