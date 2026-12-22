import test from 'node:test';
import assert from 'node:assert/strict';
import { applyActivity, effectiveStreak, nextMilestone, MILESTONES, emptyStreakRow } from '../server/streaks.js';
import { milestonePayload } from '../client/src/lib/streaks.js';

function row0() {
  return emptyStreakRow();
}

test('streak increments by one day only when both friends sent a message', () => {
  const today = '2026-01-01';
  let r = applyActivity(row0(), { slot: 'a', day: today });
  assert.equal(r.counted, false, 'one side alone does not count');
  assert.equal(r.row.current_streak, 0);

  r = applyActivity(r.row, { slot: 'b', day: today });
  assert.equal(r.counted, true, 'second side completes the exchange');
  assert.equal(r.row.current_streak, 1);
  assert.equal(r.previousStreak, 0);
  assert.equal(r.milestone, 1);
  assert.equal(effectiveStreak(r.row, today), 1);

  // Repeating on the same day does not double count.
  const again = applyActivity(r.row, { slot: 'a', day: today });
  assert.equal(again.counted, false);
  assert.equal(again.row.current_streak, 1);
});

test('streak continues on consecutive days and expires after a missed day', () => {
  let r = applyActivity(row0(), { slot: 'a', day: '2026-01-01' });
  r = applyActivity(r.row, { slot: 'b', day: '2026-01-01' });
  assert.equal(r.row.current_streak, 1);

  r = applyActivity(r.row, { slot: 'b', day: '2026-01-02' });
  assert.equal(r.counted, false);
  r = applyActivity(r.row, { slot: 'a', day: '2026-01-02' });
  assert.equal(r.row.current_streak, 2);
  assert.equal(r.row.best_streak, 2);

  // Next day viewed without activity: still alive (yesterday counted).
  assert.equal(effectiveStreak(r.row, '2026-01-03'), 2);
  // Two days later: a full day was missed -> expired.
  assert.equal(effectiveStreak(r.row, '2026-01-04'), 0);

  // A new exchange restarts at 1 but keeps the best streak.
  const fresh = applyActivity(r.row, { slot: 'a', day: '2026-01-04' });
  const fresh2 = applyActivity(fresh.row, { slot: 'b', day: '2026-01-04' });
  assert.equal(fresh2.row.current_streak, 1);
  assert.equal(fresh2.row.best_streak, 2);
});

test('milestones fire exactly once on reaching their value', () => {
  let row = row0();
  let day = new Date('2026-02-01T00:00:00Z');
  const fired = [];
  for (let i = 0; i < 60; i++) {
    const d = day.toISOString().slice(0, 10);
    row = applyActivity(row, { slot: 'a', day: d }).row;
    const r = applyActivity(row, { slot: 'b', day: d });
    row = r.row;
    if (r.milestone) fired.push(r.milestone);
    day = new Date(day.getTime() + 86400000);
  }
  assert.equal(row.current_streak, 60);
  assert.deepEqual(fired, [1, 3, 7, 10, 14, 21, 30, 50].filter((m) => MILESTONES.includes(m)));
});

test('nextMilestone walks through the progression to 500', () => {
  assert.equal(nextMilestone(0), 1);
  assert.equal(nextMilestone(1), 3);
  assert.equal(nextMilestone(49), 50);
  assert.equal(nextMilestone(365), 450);
  assert.equal(nextMilestone(500), null);
});

test('client milestone payload accepts live event objects and plain numbers', () => {
  // Live realtime events carry the full milestone record; the celebration must
  // get a numeric day value plus client-side info.
  const fromEvent = milestonePayload({
    id: 4,
    pairKey: '1:2',
    value: 1,
    day: '2026-01-01',
    info: { name: 'First Spark', emoji: '✨' },
  });
  assert.equal(fromEvent.value, 1);
  assert.equal(typeof fromEvent.value, 'number');
  assert.equal(fromEvent.info.name, 'First Spark');
  assert.equal(fromEvent.info.emoji, '✨');
  assert.ok(fromEvent.info.blurb, 'celebration card keeps a blurb');

  const fromNumber = milestonePayload(50);
  assert.equal(fromNumber.value, 50);
  assert.equal(fromNumber.info.name, 'Blaze');

  const fromString = milestonePayload('100');
  assert.equal(fromString.value, 100);
  assert.equal(fromString.info.name, 'Century Flame');
});
