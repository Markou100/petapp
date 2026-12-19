import { addDays, foodDates, nextAfterDone } from '../src/reminders/schedule';

test('addDays crosses months, years, the leap day and both clock-change days', () => {
  expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
  expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
  expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
  expect(addDays('2026-03-10', -10)).toBe('2026-02-28');
  expect(addDays('2026-03-10', 0)).toBe('2026-03-10');
});

test('a reminder that does not repeat has no next date', () => {
  expect(nextAfterDone({ repeat_kind: 'none' }, '2026-05-01', '2026-05-01')).toBeNull();
});

test('daily, done on time, gives tomorrow', () => {
  expect(nextAfterDone({ repeat_kind: 'daily' }, '2026-05-01', '2026-05-01')).toBe('2026-05-02');
});

test('daily, done three days late, gives tomorrow and never a past date', () => {
  expect(nextAfterDone({ repeat_kind: 'daily' }, '2026-05-01', '2026-05-04')).toBe('2026-05-05');
});

test('weekly keeps its weekday when done late', () => {
  // Due Monday 4 May, done Wednesday 20 May: next is Monday 25 May.
  expect(nextAfterDone({ repeat_kind: 'weekly' }, '2026-05-04', '2026-05-20')).toBe('2026-05-25');
  expect(nextAfterDone({ repeat_kind: 'weekly' }, '2026-05-04', '2026-05-04')).toBe('2026-05-11');
});

test('every 10 days steps from the due date', () => {
  expect(nextAfterDone({ repeat_kind: 'every_n_days', repeat_every: 10 }, '2026-05-01', '2026-05-01')).toBe('2026-05-11');
  expect(nextAfterDone({ repeat_kind: 'every_n_days', repeat_every: 10 }, '2026-05-01', '2026-05-25')).toBe('2026-05-31');
});

test('monthly on the 31st uses the last day of shorter months and returns to the 31st', () => {
  const rule = { repeat_kind: 'monthly' as const, anchor_day: 31 };
  expect(nextAfterDone(rule, '2026-01-31', '2026-01-31')).toBe('2026-02-28');
  expect(nextAfterDone(rule, '2026-02-28', '2026-02-28')).toBe('2026-03-31');
  expect(nextAfterDone(rule, '2026-03-31', '2026-03-31')).toBe('2026-04-30');
  expect(nextAfterDone(rule, '2028-01-31', '2028-01-31')).toBe('2028-02-29');
  expect(nextAfterDone(rule, '2026-12-31', '2026-12-31')).toBe('2027-01-31');
});

test('monthly without a stored anchor uses the due date\'s own day', () => {
  expect(nextAfterDone({ repeat_kind: 'monthly' }, '2026-05-15', '2026-05-15')).toBe('2026-06-15');
});

test('monthly done two months late lands on the next anchor day after today', () => {
  expect(nextAfterDone({ repeat_kind: 'monthly', anchor_day: 10 }, '2026-01-10', '2026-03-20')).toBe('2026-04-10');
  expect(nextAfterDone({ repeat_kind: 'monthly', anchor_day: 10 }, '2026-01-10', '2026-03-10')).toBe('2026-04-10');
  expect(nextAfterDone({ repeat_kind: 'monthly', anchor_day: 10 }, '2026-01-10', '2026-03-09')).toBe('2026-03-10');
});

test('done early gives the occurrence after the due date', () => {
  expect(nextAfterDone({ repeat_kind: 'weekly' }, '2026-05-11', '2026-05-08')).toBe('2026-05-18');
  expect(nextAfterDone({ repeat_kind: 'daily' }, '2026-05-11', '2026-05-08')).toBe('2026-05-12');
});

test('an invalid step never loops forever', () => {
  expect(nextAfterDone({ repeat_kind: 'every_n_days', repeat_every: 0 }, '2026-05-01', '2026-05-20')).toBe('2026-05-21');
  expect(nextAfterDone({ repeat_kind: 'every_n_days', repeat_every: null }, '2026-05-01', '2026-05-20')).toBe('2026-05-21');
});

test('a reminder many years overdue still resolves at once', () => {
  expect(nextAfterDone({ repeat_kind: 'daily' }, '2000-01-01', '2026-05-20')).toBe('2026-05-21');
  expect(nextAfterDone({ repeat_kind: 'monthly', anchor_day: 31 }, '2000-01-31', '2026-05-20')).toBe('2026-05-31');
});

test('food: 2000 g at 150 g a day from 1 December runs out on 14 December and reminds on 11 December', () => {
  expect(foodDates({ bagGrams: 2000, dailyGrams: 150, startedOn: '2026-12-01', remindDaysBefore: 3 })).toEqual({
    runsOutOn: '2026-12-14',
    dueOn: '2026-12-11',
  });
});

test('food: the reminder day is never before the day the bag was opened', () => {
  expect(foodDates({ bagGrams: 400, dailyGrams: 200, startedOn: '2026-12-01', remindDaysBefore: 7 })).toEqual({
    runsOutOn: '2026-12-03',
    dueOn: '2026-12-01',
  });
});

test('food: a portion equal to the bag runs out the next day', () => {
  expect(foodDates({ bagGrams: 300, dailyGrams: 300, startedOn: '2026-12-01', remindDaysBefore: 0 })).toEqual({
    runsOutOn: '2026-12-02',
    dueOn: '2026-12-02',
  });
});
