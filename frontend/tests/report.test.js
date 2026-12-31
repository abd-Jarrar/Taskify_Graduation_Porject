import test from 'node:test';
import assert from 'node:assert/strict';
import { chartSeries, lastDays, rangeProblem, scoreLevel } from '../src/lib/report.js';

test('presets include today', () => {
  assert.deepEqual(lastDays('2026-12-31', 7), { from: '2026-12-25', to: '2026-12-31' });
});

test('a range is checked before asking the server', () => {
  assert.equal(rangeProblem({ from: '2026-12-01', to: '2026-12-01' }), null);
  assert.equal(rangeProblem({ from: '', to: '2026-12-01' }), 'reports.rangeMissing');
  assert.equal(rangeProblem({ from: '2026-12-02', to: '2026-12-01' }), 'reports.rangeOrder');
  assert.equal(rangeProblem({ from: '2026-01-01', to: '2026-12-31' }), null); // 365 days
  assert.equal(rangeProblem({ from: '2025-01-01', to: '2026-12-31' }), 'reports.rangeLong');
});

test('long ranges are summed per 7 days and lose nothing', () => {
  const perDay = Array.from({ length: 100 }, (_, i) => ({ day: `d${i}`, created: 1 }));
  const s = chartSeries(perDay, 'created');
  assert.equal(s.length, 15);
  assert.equal(s.reduce((a, d) => a + d.n, 0), 100);
  assert.equal(chartSeries(perDay.slice(0, 30), 'created').length, 30);
});

test('score levels', () => {
  assert.deepEqual([100, 75, 74, 50, 49].map(scoreLevel), ['urgent', 'urgent', 'high', 'high', 'normal']);
});
