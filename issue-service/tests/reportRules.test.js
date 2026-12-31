import test from 'node:test';
import assert from 'node:assert/strict';
import { issuesCsv, peopleCsv, toCsv } from '../src/domain/csv.js';
import { buildReport, daysInRange, onTime, shiftDay } from '../src/domain/reportRules.js';
import { calendarQuerySchema, reportCsvQuerySchema, reportQuerySchema } from '../src/validation/schemas.js';

const range = { from: '2026-12-01', to: '2026-12-03' };
const rows = [
  { createdDay: '2026-11-20', completedDay: '2026-12-01', dueDate: '2026-12-01', assigneeId: 'a', days: 11 }, // on time
  { createdDay: '2026-12-01', completedDay: '2026-12-03', dueDate: '2026-12-02', assigneeId: 'a', days: 2 }, // late
  { createdDay: '2026-12-02', completedDay: '2026-12-02', dueDate: null, assigneeId: null, days: 0.5 },
  { createdDay: '2026-12-02', completedDay: '2026-12-20', dueDate: null, assigneeId: 'b', days: 18 }, // finished after the range
];

test('buildReport counts what was created and finished inside the range', () => {
  const { summary, perDay, people } = buildReport(rows, [{ assigneeId: 'b', open: 4, overdue: 1 }], range);
  assert.deepEqual(summary, { created: 3, completed: 3, onTime: 1, late: 1, onTimeRate: 50, averageDays: 4.5, open: 4, overdue: 1 });
  assert.deepEqual(perDay, [
    { day: '2026-12-01', created: 1, completed: 1 }, { day: '2026-12-02', created: 2, completed: 1 }, { day: '2026-12-03', created: 0, completed: 1 },
  ]);
  assert.deepEqual(people.map((p) => [p.assigneeId, p.completed, p.open]), [['a', 2, 0], ['b', 0, 4], [null, 1, 0]]);
});

test('an empty report has no rates instead of dividing by zero', () => {
  const { summary } = buildReport([], [], range);
  assert.equal(summary.onTimeRate, null);
  assert.equal(summary.averageDays, null);
});

test('day helpers', () => {
  assert.equal(daysInRange('2026-12-31', '2027-01-01'), 2);
  assert.equal(shiftDay('2027-01-01', -1), '2026-12-31');
  assert.equal(onTime({ completedDay: null, dueDate: '2026-12-01' }), null);
});

test('CSV: quoting, byte order mark, and formulas stay text', () => {
  assert.equal(toCsv(['a', 'b'], [['x,y', 'say "hi"'], [null, 3]]), '\uFEFFa,b\r\n"x,y","say ""hi"""\r\n,3\r\n');
  const [, line] = toCsv(['t'], [['=HYPERLINK("http://x")']]).split('\r\n');
  assert.equal(line, `"'=HYPERLINK(""http://x"")"`);
});

test('CSV headers and values follow the language', () => {
  const row = { key: 'WEB-1', title: 'مهمة', parentKey: null, type: 'Task', priority: 'HIGH', status: 'Done', assignee: null, reporter: 'Omar', dueDate: '2026-12-01', createdDay: '2026-12-01', completedDay: '2026-12-01', onTime: true, days: 0 };
  assert.match(issuesCsv([row], 'ar'), /المفتاح.*\r\nWEB-1,مهمة,,Task,عالية,Done,غير مسندة,Omar,2026-12-01,2026-12-01,2026-12-01,نعم,0\r\n/);
  const person = { name: 'Omar', completed: 2, onTime: 1, late: 1, onTimeRate: 50, averageDays: 6.5, open: 0, overdue: 0 };
  assert.match(peopleCsv([person]), /\r\nOmar,2,1,1,50,6\.5,0,0\r\n$/);
});

test('date ranges are checked', () => {
  const q = reportQuerySchema.parse({ to: '2026-12-31' });
  assert.equal(q.from, '2026-12-02'); // 30 days, both ends included
  const bad = (schema, value) => assert.equal(schema.safeParse(value).success, false, JSON.stringify(value));
  bad(reportQuerySchema, { from: '2026-12-31', to: '2026-12-01' });
  bad(reportQuerySchema, { from: '2020-01-01', to: '2026-12-01' });
  bad(reportCsvQuerySchema, { content: 'secrets' });
  bad(calendarQuerySchema, { from: '0000-01-01', to: '0000-01-31' });
  bad(calendarQuerySchema, { from: '2026-01-01', to: '2026-12-31' });
  bad(calendarQuerySchema, {});
});
