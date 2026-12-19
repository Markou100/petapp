// Date rules for reminders. Every date here is a calendar day written YYYY-MM-DD,
// and nothing reads the clock: "today" is always passed in. Days are counted on
// the calendar, so a day with a clock change is still one day.

export type RepeatKind = 'none' | 'daily' | 'weekly' | 'monthly' | 'every_n_days';

export interface RepeatRule {
  repeat_kind: RepeatKind;
  repeat_every?: number | null;
  // For monthly reminders: the day of the month first chosen, so that one started
  // on the 31st returns to the 31st after a shorter month.
  anchor_day?: number | null;
}

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

const DAY = 86400000;

function toUtc(date: string): number {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d);
}

export function addDays(date: string, n: number): string {
  return fromUtc(toUtc(date) + n * DAY);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY);
}

function lastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

// The day `anchor` of the month `monthsAhead` months after the month of `date`,
// or that month's last day when it is shorter.
function anchoredMonth(date: string, monthsAhead: number, anchor: number): string {
  const [y, m] = parts(date);
  const index = m - 1 + monthsAhead;
  const year = y + Math.floor(index / 12);
  const month = ((index % 12) + 12) % 12;
  return fromUtc(Date.UTC(year, month, Math.min(anchor, lastDayOfMonth(year, month))));
}

// The next date for a reminder whose occurrence on `dueOn` has just been done.
// It is always after both the due date and today, however late or early it was done.
// A reminder that does not repeat has no next date.
export function nextAfterDone(rule: RepeatRule, dueOn: string, today: string): string | null {
  if (rule.repeat_kind === 'none') return null;

  const floor = today > dueOn ? today : dueOn;

  if (rule.repeat_kind === 'monthly') {
    const anchor = rule.anchor_day && rule.anchor_day >= 1 && rule.anchor_day <= 31 ? rule.anchor_day : parts(dueOn)[2];
    const [dy, dm] = parts(dueOn);
    const [fy, fm] = parts(floor);
    // Start at the month of the floor date and move on until the day is past it.
    let ahead = Math.max(1, (fy - dy) * 12 + (fm - dm));
    let candidate = anchoredMonth(dueOn, ahead, anchor);
    while (candidate <= floor) {
      ahead += 1;
      candidate = anchoredMonth(dueOn, ahead, anchor);
    }
    return candidate;
  }

  const every = rule.repeat_every && rule.repeat_every >= 1 ? Math.floor(rule.repeat_every) : 1;
  const step = rule.repeat_kind === 'daily' ? 1 : rule.repeat_kind === 'weekly' ? 7 : every;
  const steps = Math.floor(daysBetween(dueOn, floor) / step) + 1;
  return addDays(dueOn, steps * step);
}

// When a bag of food opened on `startedOn` runs out, and the day to remind about it.
export function foodDates(input: {
  bagGrams: number;
  dailyGrams: number;
  startedOn: string;
  remindDaysBefore: number;
}): { runsOutOn: string; dueOn: string } {
  const days = Math.max(1, Math.floor(input.bagGrams / Math.max(1, input.dailyGrams)));
  const runsOutOn = addDays(input.startedOn, days);
  const reminder = addDays(runsOutOn, -Math.max(0, input.remindDaysBefore));
  return { runsOutOn, dueOn: reminder < input.startedOn ? input.startedOn : reminder };
}
