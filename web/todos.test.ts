import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY_TIME,
  GROUP_COLORS,
  bucketOf,
  byDue,
  cleanDue,
  cleanGroupName,
  cleanGrouping,
  cleanRemind,
  dueAt,
  dueFires,
  dueLabel,
  fireTimes,
  hasTime,
  nextColor,
  pastFires,
  prioBucketOf,
  remindLabel,
} from './todos.ts';

test('cleanDue and hasTime: accepts valid dates and date-times, rejects malformed or impossible dates', () => {
  assert.equal(cleanDue('2026-12-24'), '2026-12-24');
  assert.equal(cleanDue('  2026-12-24T15:00  '), '2026-12-24T15:00');
  assert.equal(cleanDue('2024-02-29'), '2024-02-29'); // leap year
  assert.equal(cleanDue('2026-02-29'), null); // non-leap year
  assert.equal(cleanDue('2026-04-31'), null); // April has 30 days
  assert.equal(cleanDue('2026-13-01'), null);
  assert.equal(cleanDue('2026-12-24T25:00'), null);
  assert.equal(cleanDue('2026-12-24T15:60'), null);
  assert.equal(cleanDue('2026-12-24 15:00'), null);
  assert.equal(cleanDue(''), null);
  assert.equal(cleanDue(null), null);
  assert.equal(cleanDue(123), null);

  assert.equal(hasTime('2026-12-24T15:00'), true);
  assert.equal(hasTime('2026-12-24'), false);
});

test('dueAt: uses DAY_TIME when no time is given and delegates to zone when passed', () => {
  const [dh, dmi] = DAY_TIME.split(':').map(Number);
  assert.equal(dueAt('2026-12-24'), new Date(2026, 11, 24, dh, dmi).getTime());
  assert.equal(dueAt('2026-12-24T15:30'), new Date(2026, 11, 24, 15, 30).getTime());
  assert.equal(Number.isNaN(dueAt('not-a-date')), true);

  // Custom zone: shift UTC wall clock by +2 hours
  const plusTwo = (wall: number) => wall - 2 * 3600_000;
  assert.equal(dueAt('2026-12-24T15:00', plusTwo), Date.UTC(2026, 11, 24, 13, 0));
});

test('cleanRemind: deduplicates, rounds, filters bounds (1..28d), sorts descending, caps at 8', () => {
  assert.deepEqual(cleanRemind([15, '60', 15, 14.6, 0, -5, NaN, Infinity, 28 * 1440 + 1]), [60, 15]);
  assert.deepEqual(cleanRemind([28 * 1440]), [40320]);
  assert.deepEqual(cleanRemind([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), [10, 9, 8, 7, 6, 5, 4, 3]);
  assert.deepEqual(cleanRemind('not-an-array'), []);
});

test('remindLabel: formats preset steps, exact weeks/days/hours, and arbitrary minutes', () => {
  assert.equal(remindLabel(15), '15 min');
  assert.equal(remindLabel(60), '1 hour');
  assert.equal(remindLabel(1440), '1 day');
  assert.equal(remindLabel(10080), '1 week');
  assert.equal(remindLabel(20160), '2 weeks');
  assert.equal(remindLabel(4320), '3 days');
  assert.equal(remindLabel(120), '2 hours');
  assert.equal(remindLabel(90), '90 min');

  const tr = (k: string, v?: Record<string, string | number>) => `[${k}:${v?.n ?? ''}]`;
  assert.equal(remindLabel(90, tr), '[{n} min:90]');
});

test('fireTimes, dueFires, and pastFires: schedules reminders, skips stale bursts, keeps due-time alert', () => {
  const utc = (wall: number) => wall;
  const due = '2026-12-24T15:00';
  const base = Date.UTC(2026, 11, 24, 15, 0);

  const times = fireTimes(due, [60, 15], utc);
  assert.deepEqual(times, [
    { key: '60@2026-12-24T15:00', at: base - 60 * 60_000, before: 60 },
    { key: '15@2026-12-24T15:00', at: base - 15 * 60_000, before: 15 },
    { key: '0@2026-12-24T15:00', at: base, before: 0 },
  ]);
  assert.deepEqual(fireTimes('bad', [15], utc), []);

  // At 14:46 (14 min before due): 60m and 15m are both due -> latest (15m) sends, 60m is skipped
  const burst = dueFires(due, [60, 15], [], base - 14 * 60_000, utc);
  assert.deepEqual(burst.send.map((f) => f.key), ['15@2026-12-24T15:00']);
  assert.deepEqual(burst.skip.map((f) => f.key), ['60@2026-12-24T15:00']);

  // Already-fired keys are ignored
  const afterFired = dueFires(due, [60, 15], ['60@2026-12-24T15:00', '15@2026-12-24T15:00'], base - 10 * 60_000, utc);
  assert.deepEqual(afterFired, { send: [], skip: [] });

  // Stale reminder older than `late` window is skipped, while due-time (before=0) still sends
  const stale = dueFires(due, [24 * 60], [], base + 10 * 60_000, utc, 12 * 3600_000);
  assert.deepEqual(stale.send.map((f) => f.key), ['0@2026-12-24T15:00']);
  assert.deepEqual(stale.skip.map((f) => f.key), ['1440@2026-12-24T15:00']);

  // pastFires marks reminders at or before `now`
  assert.deepEqual(pastFires(due, [60, 15], base - 15 * 60_000, utc), ['60@2026-12-24T15:00', '15@2026-12-24T15:00']);
});

test('dueLabel and bucketOf: classifies overdue, today, tomorrow, weekdays, future dates, and no date', () => {
  const now = new Date(2026, 11, 21, 12, 0).getTime(); // Mon Dec 21, 2026 12:00

  // Same-day timed item earlier today is overdue, while date-only item today is not overdue
  assert.deepEqual(dueLabel('2026-12-21T09:00', now), { text: 'Today 09:00', tone: 'overdue' });
  assert.equal(bucketOf('2026-12-21T09:00', now), 'Overdue');
  assert.deepEqual(dueLabel('2026-12-21', now), { text: 'Today', tone: 'today' });
  assert.equal(bucketOf('2026-12-21', now), 'Today');

  // Yesterday & multi-day overdue
  assert.deepEqual(dueLabel('2026-12-20', now), { text: 'Yesterday', tone: 'overdue' });
  assert.deepEqual(dueLabel('2026-12-18T14:30', now), { text: '3 days overdue', tone: 'overdue' });

  // Tomorrow & within 7 days
  assert.deepEqual(dueLabel('2026-12-22', now), { text: 'Tomorrow', tone: 'soon' });
  assert.equal(bucketOf('2026-12-22', now), 'Next 7 days');
  assert.deepEqual(dueLabel('2026-12-24T15:00', now), { text: 'Thu 15:00', tone: 'soon' });
  assert.deepEqual(dueLabel('2026-12-26', now), { text: 'Sat', tone: 'later' });
  assert.equal(bucketOf('2026-12-26', now), 'Next 7 days');

  // Beyond 7 days (same year vs next year) & no date
  assert.deepEqual(dueLabel('2026-12-30', now), { text: '30 Dec', tone: 'later' });
  assert.equal(bucketOf('2026-12-30', now), 'Later');
  assert.deepEqual(dueLabel('2027-01-05T08:00', now), { text: '5 Jan 2027 08:00', tone: 'later' });
  assert.equal(bucketOf(null, now), 'No date');
});

test('byDue: orders earliest due date first, then undated items newest first', () => {
  const items = [
    { id: 'undated-old', due: null, at: 100 },
    { id: 'later', due: '2026-12-25', at: 500 },
    { id: 'undated-new', due: undefined, at: 300 },
    { id: 'earlier-old', due: '2026-12-20', at: 200 },
    { id: 'earlier-new', due: '2026-12-20', at: 400 },
  ];
  assert.deepEqual(
    [...items].sort(byDue).map((x) => x.id),
    ['earlier-new', 'earlier-old', 'later', 'undated-new', 'undated-old'],
  );
});

test('grouping, priority buckets, group names, and nextColor helpers', () => {
  assert.equal(cleanGrouping('priority'), 'priority');
  assert.equal(cleanGrouping('due'), 'due');
  assert.equal(cleanGrouping('other'), 'due');
  assert.equal(cleanGrouping(null), 'due');

  assert.equal(prioBucketOf(1), 'Urgent');
  assert.equal(prioBucketOf(2), 'High');
  assert.equal(prioBucketOf(3), 'Medium');
  assert.equal(prioBucketOf(4), 'Low');
  assert.equal(prioBucketOf(0), 'No priority');
  assert.equal(prioBucketOf(99), 'No priority');
  assert.equal(prioBucketOf(null), 'No priority');

  assert.equal(cleanGroupName('  Work\n\tTasks  '), 'Work Tasks');
  assert.equal(cleanGroupName('   '), null);
  assert.equal(cleanGroupName(42), null);
  const clipped = cleanGroupName('a'.repeat(39) + '🚀');
  assert.ok(clipped && clipped.length <= 40 && !clipped.includes('\uFFFD'));

  assert.equal(nextColor([]), GROUP_COLORS[0]);
  assert.equal(nextColor([GROUP_COLORS[0]]), GROUP_COLORS[1]);
  assert.equal(nextColor(GROUP_COLORS), GROUP_COLORS[0]);
});