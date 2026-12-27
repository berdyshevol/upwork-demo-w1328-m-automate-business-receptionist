import { BUSINESS, DAY_NAMES } from './seed';

export interface LocalNow {
  date: string; // YYYY-MM-DD
  minutes: number; // minutes since midnight
}

export function nowLocal(d = new Date()): LocalNow {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function fromMin(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function fmtTime(hhmm: string): string {
  const min = toMin(hhmm);
  const h = Math.floor(min / 60);
  const m = min % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function fmtDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${DAY_NAMES[weekday(date)]}, ${MONTHS[m - 1]} ${d}`;
}

export function fmtShort(date: string, time: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${DAY_NAMES[weekday(date)].slice(0, 3)} ${MONTHS[m - 1].slice(0, 3)} ${d} at ${fmtTime(time)}`;
}

export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WD_SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MON_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

export interface ParsedWhen {
  date?: string;
  time?: string;
  rest: string;
}

/** Extracts a business-local date and time from free text. Weekday names mean the next occurrence (today if that time is still ahead). */
export function parseWhen(input: string, now: LocalNow = nowLocal()): ParsedWhen {
  let text = ` ${input.toLowerCase().replace(/[?!,]/g, ' ')} `;
  let date: string | undefined;
  let weekdayHit: number | undefined;
  let nextHit = false;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = text.match(re);
    if (m) {
      fn(m);
      text = text.replace(m[0], ' ');
      return true;
    }
    return false;
  };

  take(/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => (date = `${m[1]}-${m[2]}-${m[3]}`)) ||
    take(new RegExp(`\\b(${MON_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?\\b`), (m) => {
      const mi = MON_RE.split('|').findIndex((alt) => new RegExp(`^(?:${alt})$`).test(m[1]));
      const y = m[3] ? Number(m[3]) : Number(now.date.slice(0, 4));
      let d = `${y}-${String(mi + 1).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
      if (!m[3] && d < now.date && d < addDays(now.date, -31)) d = `${y + 1}${d.slice(4)}`;
      date = d;
    }) ||
    take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
      const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : Number(now.date.slice(0, 4));
      let d = `${y}-${String(Number(m[1])).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
      if (!m[3] && d < addDays(now.date, -31)) d = `${y + 1}${d.slice(4)}`;
      date = d;
    }) ||
    take(/\b(day after tomorrow)\b/, () => (date = addDays(now.date, 2))) ||
    take(/\b(tomorrow|tmrw)\b/, () => (date = addDays(now.date, 1))) ||
    take(/\b(yesterday)\b/, () => (date = addDays(now.date, -1))) ||
    take(/\b(today|tonight|this (?:afternoon|evening|morning))\b/, () => (date = now.date)) ||
    take(new RegExp(`\\b(next\\s+|this\\s+|on\\s+)?(${WD.join('|')}|${WD_SHORT.join('|')})s?\\b`), (m) => {
      nextHit = (m[1] ?? '').trim() === 'next';
      const word = m[2];
      weekdayHit = WD.indexOf(word) >= 0 ? WD.indexOf(word) : WD_SHORT.indexOf(word);
    });

  let time: string | undefined;
  const setTime = (h: number, min: number, mer?: string) => {
    if (h > 23 || min > 59) return;
    let hour = h;
    if (mer) {
      const pm = mer.startsWith('p');
      if (hour === 12) hour = pm ? 12 : 0;
      else if (pm) hour += 12;
    } else if (hour >= 1 && hour <= 7) hour += 12;
    time = fromMin(hour * 60 + min);
  };
  take(/\b(noon|midday)\b/, () => (time = '12:00')) ||
    take(/\b(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/, (m) => setTime(Number(m[1]), Number(m[2]), m[3])) ||
    take(/\b(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)/, (m) => setTime(Number(m[1]), 0, m[2])) ||
    take(/\b(?:at|for|around|about)\s+(\d{1,2})(?:\s*o'?clock)?(?:\s+(?:in the )?(morning|afternoon|evening))?\b(?!\s*(?:people|persons|minutes|mins|days|weeks))/, (m) => {
      const mer = m[2] ? (m[2] === 'morning' ? 'am' : 'pm') : undefined;
      setTime(Number(m[1]), 0, mer);
    }) ||
    take(new RegExp(`\\b(?:at|around)\\s+(${Object.keys(NUM_WORDS).join('|')})(?:\\s*o'?clock)?\\b`), (m) => setTime(NUM_WORDS[m[1]], 0)) ||
    take(/\b(\d{1,2})\s*o'?clock\b/, (m) => setTime(Number(m[1]), 0));

  if (weekdayHit !== undefined) {
    const today = weekday(now.date);
    let delta = (weekdayHit - today + 7) % 7;
    if (nextHit && delta === 0) delta = 7;
    let d = addDays(now.date, delta);
    if (delta === 0 && time && toMin(time) <= now.minutes) d = addDays(d, 7);
    date = d;
  }

  return { date, time, rest: text.trim() };
}
