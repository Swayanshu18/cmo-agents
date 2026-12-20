import { UserError } from '../core/claude.js';

/**
 * Turns "tomorrow at 10 AM" or "after 30 minutes" into an exact time in the person's time zone
 * (Asia/Kolkata unless told otherwise), so it can be read back and confirmed before anything is scheduled.
 */
export const DEFAULT_TZ = () => process.env.MKT_TZ || 'Asia/Kolkata';
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function parts(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'long' })
    .formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, dow: DAYS.indexOf(p.weekday.toLowerCase()) };
}
export function offsetMinutes(date, tz) {
  const p = parts(date, tz);
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}
/** The moment when the wall clock in `tz` shows this date and time. */
export function zoned(y, m, d, h, mi, tz) {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess - offsetMinutes(new Date(guess), tz) * 60000;
  t = guess - offsetMinutes(new Date(t), tz) * 60000; // once more, in case a clock change sits in between
  return new Date(t);
}
export function isoIn(date, tz) {
  const p = parts(date, tz), off = offsetMinutes(date, tz), a = Math.abs(off), pad = (n) => String(n).padStart(2, '0');
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:00${off < 0 ? '-' : '+'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
const say = (date, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' }).format(date);

function clock(text) {
  const t = text.trim().toLowerCase();
  if (t === 'noon' || t === 'midday') return [12, 0];
  if (t === 'midnight') return [0, 0];
  const m = t.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/);
  if (!m) return null;
  let h = +m[1]; const mi = +(m[2] ?? 0), ap = m[3]?.[0];
  if (mi > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
  if (!ap && !m[2] && h < 7) return null; // "at 5" is unclear: ask for am or pm
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  return [h, mi];
}

/**
 * Returns { at, iso, tz, local, uk, utc } for one moment, or { recurring, rule, time, tz } for a repeat.
 * Throws a UserError that says what to write when the phrase is unclear or in the past.
 */
export function parseWhen(input, { now = new Date(), tz = DEFAULT_TZ() } = {}) {
  const text = String(input).trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(publish|post|schedule)( it)? /, '');
  const result = (at) => {
    if (at.getTime() < now.getTime() - 60_000) throw new UserError(`That time has passed (${say(at, tz)}). Give a time in the future.`);
    return { at, iso: isoIn(at, tz), tz, local: say(at, tz), uk: say(at, 'Europe/London'), utc: at.toISOString() };
  };
  const today = parts(now, tz);
  const timeOf = (s) => { const c = clock(s); if (!c) throw new UserError(`I could not read the time "${s}". Write it like 6 PM, 10:30 AM or 18:30.`); return c; };

  if (/^(now|right now|immediately|asap)$/.test(text)) return result(now);
  let m = text.match(/^(?:in|after) (\d+(?:\.\d+)?) ?(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)$/);
  if (m) return result(new Date(now.getTime() + Number(m[1]) * (m[2].startsWith('h') ? 3600_000 : 60_000)));

  m = text.match(/^(?:every day|daily|everyday)(?: at)? (.+)$/) || text.match(/^every (weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?: at)? (.+)$/);
  if (m) {
    const [h, mi] = timeOf(m.length === 3 ? m[2] : m[1]);
    const day = m.length === 3 ? m[1] : 'day', hhmm = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    return { recurring: true, rule: `every ${day} at ${hhmm}`, time: hhmm, day, tz };
  }
  m = text.match(/^(?:over|across) the next (\d+) days?$/);
  if (m) throw new UserError(`For a campaign over ${m[1]} days, give each post its own date in the calendar (mkt calendar add), then schedule each one.`);

  m = text.match(/^(today|tonight|tomorrow|day after tomorrow)(?: at)? (.+)$/) || text.match(/^(.+?) (today|tonight|tomorrow)$/)?.slice(0).reverse();
  if (m) {
    const [word, t] = /^(today|tonight|tomorrow|day after tomorrow)$/.test(m[1]) ? [m[1], m[2]] : [m[1], m[2]];
    const add = { today: 0, tonight: 0, tomorrow: 1, 'day after tomorrow': 2 }[word];
    const [h, mi] = timeOf(t);
    const base = new Date(Date.UTC(today.y, today.m - 1, today.d + add));
    return result(zoned(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), h, mi, tz));
  }
  m = text.match(/^(?:on )?(next )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?: at)? (.+)$/);
  if (m) {
    const [h, mi] = timeOf(m[3]);
    let add = (DAYS.indexOf(m[2]) - today.dow + 7) % 7;
    if (add === 0 && (h * 60 + mi <= today.h * 60 + today.mi)) add = 7;
    if (m[1] && add < 7) add += add === 0 ? 7 : 0;
    const base = new Date(Date.UTC(today.y, today.m - 1, today.d + add));
    return result(zoned(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), h, mi, tz));
  }
  m = text.match(/^(\d{4})-(\d{2})-(\d{2})[ t](\d{1,2}:\d{2})(?::\d{2})?$/);
  if (m) { const [h, mi] = timeOf(m[4]); return result(zoned(+m[1], +m[2], +m[3], h, mi, tz)); }
  m = text.match(/^(?:on )?(\d{1,2}) ([a-z]{3})[a-z]*(?: (\d{4}))?(?: at)? (.+)$/) || text.match(/^(?:on )?([a-z]{3})[a-z]* (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?(?: at)? (.+)$/);
  if (m) {
    const [d, mon] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
    const month = MONTHS.indexOf(mon) + 1;
    if (month > 0 && d >= 1 && d <= 31) {
      const [h, mi] = timeOf(m[4]);
      let y = m[3] ? +m[3] : today.y;
      let at = zoned(y, month, d, h, mi, tz);
      if (!m[3] && at < now) at = zoned(++y, month, d, h, mi, tz);
      return result(at);
    }
  }
  if (/^[\d\s:.apm]+$/.test(text)) {
    const [h, mi] = timeOf(text);
    let at = zoned(today.y, today.m, today.d, h, mi, tz);
    if (at < now) { const b = new Date(Date.UTC(today.y, today.m - 1, today.d + 1)); at = zoned(b.getUTCFullYear(), b.getUTCMonth() + 1, b.getUTCDate(), h, mi, tz); }
    return result(at);
  }
  throw new UserError(`I could not read "${input}". Try: now, after 30 minutes, today at 6 PM, tomorrow at 10 AM, Monday at 9 AM, 24 Dec at 7 PM, or every day at 7 PM.`);
}
