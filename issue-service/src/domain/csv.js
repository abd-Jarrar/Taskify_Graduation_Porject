/*
 * CSV files for spreadsheet programs (pure).
 * - Starts with a byte order mark, so Excel reads Arabic text correctly.
 * - Text that starts like a formula gets a leading apostrophe: an issue titled "=HYPERLINK(...)" must stay
 *   text when a colleague opens the export.
 */
const cell = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export const toCsv = (header, rows) => `\uFEFF${[header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

const TEXT = {
  en: {
    issues: ['Key', 'Title', 'Parent', 'Type', 'Priority', 'Status', 'Assignee', 'Reporter', 'Due date', 'Created', 'Finished', 'On time', 'Days to finish'],
    people: ['Person', 'Finished', 'On time', 'Late', 'On time %', 'Average days to finish', 'Open now', 'Overdue now'],
    HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low', yes: 'Yes', no: 'No', unassigned: 'Unassigned',
  },
  ar: {
    issues: ['المفتاح', 'العنوان', 'المهمة الأم', 'النوع', 'الأولوية', 'الحالة', 'المسند إليه', 'المبلّغ', 'تاريخ الاستحقاق', 'تاريخ الإنشاء', 'تاريخ الإنجاز', 'في الموعد', 'أيام الإنجاز'],
    people: ['الشخص', 'المنجزة', 'في الموعد', 'متأخرة', 'نسبة الالتزام %', 'متوسط أيام الإنجاز', 'المفتوحة الآن', 'المتأخرة الآن'],
    HIGH: 'عالية', MEDIUM: 'متوسطة', LOW: 'منخفضة', yes: 'نعم', no: 'لا', unassigned: 'غير مسندة',
  },
};

export function issuesCsv(rows, lang = 'en') {
  const t = TEXT[lang];
  return toCsv(t.issues, rows.map((r) => [
    r.key, r.title, r.parentKey, r.type, t[r.priority], r.status, r.assignee ?? t.unassigned, r.reporter,
    r.dueDate, r.createdDay, r.completedDay, r.onTime === null ? '' : r.onTime ? t.yes : t.no, r.completedDay ? r.days : '',
  ]));
}

export function peopleCsv(rows, lang = 'en') {
  const t = TEXT[lang];
  return toCsv(t.people, rows.map((p) => [
    p.name ?? t.unassigned, p.completed, p.onTime, p.late, p.onTimeRate, p.averageDays, p.open, p.overdue,
  ]));
}
