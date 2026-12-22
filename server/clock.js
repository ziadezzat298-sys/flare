/**
 * Streak days are UTC calendar days (YYYY-MM-DD).
 * FLARE_DAY lets tests simulate the passage of days without touching the code.
 */
export function today() {
  const fake = process.env.FLARE_DAY;
  if (fake && /^\d{4}-\d{2}-\d{2}$/.test(fake)) return fake;
  return new Date().toISOString().slice(0, 10);
}

export function nowIso() {
  return new Date().toISOString();
}

export function prevDay(day) {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
