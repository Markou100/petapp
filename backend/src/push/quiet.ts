import { KINDS } from './kinds';

const ZONE = 'Europe/Athens';

// The wall-clock date and time in Athens at a given moment.
function athensParts(at: Date): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

// How far ahead of UTC the clocks in Athens are at a given moment, in milliseconds.
function athensOffset(at: Date): number {
  const shown = athensParts(at);
  const [y, m, d] = shown.date.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 0, shown.minutes) - Math.floor(at.getTime() / 60_000) * 60_000;
}

// The moment at which the clocks in Athens show the given date and time.
//
// On the night the clocks go forward an hour does not exist: a time inside it resolves to
// the same reading an hour later, never to a moment before it. On the night they go back
// an hour happens twice: a time inside it resolves to its second occurrence.
function athensMoment(date: string, minutes: number): Date {
  const [y, m, d] = date.split('-').map(Number);
  const wanted = Date.UTC(y, m - 1, d, 0, minutes);
  const day = 24 * 60 * 60_000;
  // The offsets in force just before and just after any change near this time.
  const candidates = [athensOffset(new Date(wanted - day)), athensOffset(new Date(wanted + day))].map((offset) => wanted - offset);
  const exact = candidates.filter((c) => {
    const shown = athensParts(new Date(c));
    return shown.date === date && shown.minutes === minutes;
  });
  return new Date(Math.max(...(exact.length > 0 ? exact : candidates)));
}

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function nextDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// When a notification of this kind, raised at `now`, may be sent to a person with these
// quiet hours. Kinds that are not held, and anything raised outside the quiet hours, go at
// once. Quiet hours are judged by the clock in Athens and may run past midnight.
export function sendAfter(kind: string, now: Date, settings: { quiet_start: string; quiet_end: string }): Date {
  if (!KINDS[kind]?.holdable) return now;

  const start = minutesOf(settings.quiet_start);
  const end = minutesOf(settings.quiet_end);
  if (start === end) return now;

  const { date, minutes } = athensParts(now);
  const wraps = start > end;
  const inside = wraps ? minutes >= start || minutes < end : minutes >= start && minutes < end;
  if (!inside) return now;

  // After midnight of a period that began yesterday, or inside a same-day period, it ends today.
  const endsTomorrow = wraps && minutes >= start;
  return athensMoment(endsTomorrow ? nextDay(date) : date, end);
}
