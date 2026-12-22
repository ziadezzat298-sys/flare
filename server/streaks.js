import { prevDay } from './clock.js';

/**
 * Streak engine.
 *
 * Rule: a pair of friends earns one streak day when BOTH of them send at least
 * one message on the same UTC calendar day. The streak grows by exactly one
 * day per such day and resets to 0 (best streak is kept) once a full day is
 * missed.
 */

export const MILESTONES = [
  1, 3, 7, 10, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365, 450, 500,
];

export const MAJOR_MILESTONES = [50, 100, 200, 365, 500];

export const MILESTONE_INFO = {
  1: { name: 'First Spark', emoji: '✨' },
  3: { name: 'Warming Up', emoji: '🔥' },
  7: { name: 'One Week', emoji: '🔥' },
  10: { name: 'Golden Ten', emoji: '🌼' },
  14: { name: 'Two Weeks', emoji: '⚡' },
  21: { name: 'Habit Formed', emoji: '⚡' },
  30: { name: 'Full Month', emoji: '🌟' },
  50: { name: 'Blaze', emoji: '🔥' },
  75: { name: 'Inferno', emoji: '🌋' },
  100: { name: 'Century Flame', emoji: '💜' },
  150: { name: 'Violet Storm', emoji: '💜' },
  200: { name: 'Cobalt Century', emoji: '💙' },
  250: { name: 'Azure Legend', emoji: '💎' },
  300: { name: 'Titan Flame', emoji: '💎' },
  365: { name: 'Solar Year', emoji: '🌞' },
  450: { name: 'Starlight', emoji: '🌟' },
  500: { name: 'Obsidian Eternal', emoji: '🖤' },
};

export function emptyStreakRow(pair, userA, userB, today) {
  return {
    pair_key: pair,
    user_a: userA,
    user_b: userB,
    current_streak: 0,
    best_streak: 0,
    last_counted_day: null,
    last_a_day: null,
    last_b_day: null,
    started_day: null,
    updated_at: today,
  };
}

/**
 * The true streak value today: a stored streak only counts while the last
 * counted day is today or yesterday. Otherwise it has expired.
 */
export function effectiveStreak(row, today) {
  if (!row || !row.last_counted_day) return 0;
  if (row.last_counted_day === today) return row.current_streak;
  if (row.last_counted_day === prevDay(today)) return row.current_streak;
  return 0;
}

export function nextMilestone(current) {
  for (const m of MILESTONES) {
    if (m > current) return m;
  }
  return null;
}

/**
 * Pure transition: feed one message activity into a streak row and get the
 * next row plus what happened. `slot` is 'a' for the lower user id.
 *
 * Returns { row, counted, milestone, previousStreak, expired }.
 */
export function applyActivity(row, { slot, day }) {
  const next = { ...row };
  const sentField = slot === 'a' ? 'last_a_day' : 'last_b_day';
  if (!next[sentField] || next[sentField] < day) next[sentField] = day;

  const bothSentToday = next.last_a_day === day && next.last_b_day === day;
  const alreadyCounted = next.last_counted_day === day;
  if (!bothSentToday || alreadyCounted) {
    return { row: next, counted: false, milestone: null, previousStreak: next.current_streak, expired: false };
  }

  const previousEffective = effectiveStreak(next, day);
  const previousStreak = previousEffective;
  const expired = previousEffective === 0 && (next.current_streak || 0) > 0;

  if (next.last_counted_day === prevDay(day)) {
    next.current_streak = (next.current_streak || 0) + 1;
  } else {
    next.current_streak = 1;
    next.started_day = day;
  }
  next.last_counted_day = day;
  next.best_streak = Math.max(next.best_streak || 0, next.current_streak);
  next.updated_at = new Date().toISOString();

  const milestone = MILESTONES.includes(next.current_streak) ? next.current_streak : null;
  return { row: next, counted: true, milestone, previousStreak, expired };
}

/** Streak state as exposed to clients. */
export function streakView(row, pair, today, mySlot) {
  const current = effectiveStreak(row, today);
  const myDay = row ? row[mySlot === 'a' ? 'last_a_day' : 'last_b_day'] : null;
  const theirDay = row ? row[mySlot === 'a' ? 'last_b_day' : 'last_a_day'] : null;
  return {
    pairKey: pair,
    current,
    best: row ? Math.max(row.best_streak || 0, current) : 0,
    lastCountedDay: row ? row.last_counted_day : null,
    startedDay: row ? row.started_day : null,
    activeToday: current > 0 && row && row.last_counted_day === today,
    iSentToday: myDay === today,
    theySentToday: theirDay === today,
    nextMilestone: nextMilestone(current),
  };
}
