import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instantOf, wallOf } from './wallclock.ts';

test('wallOf: returns wall clock fields as a UTC timestamp in the given IANA zone', () => {
  const utc = Date.UTC(2026, 11, 24, 15, 30, 45);
  assert.equal(wallOf(utc, 'UTC'), utc);
  assert.equal(wallOf(utc, 'Asia/Kolkata'), Date.UTC(2026, 11, 24, 21, 0, 45));
  assert.equal(wallOf(utc, 'America/New_York'), Date.UTC(2026, 11, 24, 10, 30, 45));
  assert.equal(Number.isNaN(wallOf(NaN, 'UTC')), true);
});

test('wallOf: undefined zone uses local clock fields', () => {
  const t = new Date(2026, 5, 10, 8, 15, 20).getTime();
  assert.equal(wallOf(t, undefined), Date.UTC(2026, 5, 10, 8, 15, 20));
});

test('instantOf: finds the next instant after `from` matching the wall clock', () => {
  // 2026-12-24 15:00 in America/New_York (EST, UTC-5) -> 20:00 UTC
  const wall = Date.UTC(2026, 11, 24, 15, 0, 0);
  const expected = Date.UTC(2026, 11, 24, 20, 0, 0);
  assert.equal(instantOf(wall, expected - 60_000, 'America/New_York'), expected);
  assert.equal(instantOf(wall, expected, 'America/New_York'), null);
  assert.equal(instantOf(wall, expected + 60_000, 'America/New_York'), null);
});

test('instantOf: spring-forward gap shifts skipped wall time forward by the skipped offset', () => {
  // America/New_York springs forward on 2026-03-08 from 01:59:59 EST (-5) to 03:00:00 EDT (-4).
  // 02:30 never occurs; instantOf shifts it to 03:30 EDT (07:30 UTC).
  const wall = Date.UTC(2026, 2, 8, 2, 30, 0);
  const from = Date.UTC(2026, 2, 8, 5, 0, 0);
  assert.equal(instantOf(wall, from, 'America/New_York'), Date.UTC(2026, 2, 8, 7, 30, 0));
});

test('instantOf: fall-back overlap picks the first occurrence after `from`', () => {
  // America/New_York falls back on 2026-11-01 at 02:00 EDT (-4) -> 01:00 EST (-5).
  // 01:30 occurs twice: 05:30 UTC (EDT) and 06:30 UTC (EST).
  const wall = Date.UTC(2026, 10, 1, 1, 30, 0);
  const first = Date.UTC(2026, 10, 1, 5, 30, 0);
  const second = Date.UTC(2026, 10, 1, 6, 30, 0);
  assert.equal(instantOf(wall, first - 60_000, 'America/New_York'), first);
  assert.equal(instantOf(wall, first, 'America/New_York'), second);
  assert.equal(instantOf(wall, second, 'America/New_York'), null);
});