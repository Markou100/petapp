// Today's calendar date where the app's owners live, as YYYY-MM-DD. "Not in the
// future" is judged against this, not against the server's clock in another zone.
export function todayInAthens(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now);
}
