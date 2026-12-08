// PROTOTYPE-SETUP (Attendance module): Payroll → Attendance through the mock store — the daily log's filters, the
// monthly summary for payroll, the day record's audit trail after an upload, and the employment-date rule.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { importAttendanceUpload } from '../atsAttendanceImport';
import { adminAttendanceDay, adminAttendanceMonth, adminDayRecord } from '../atsPayrollAttendance';
import { atsAttendance, publicHolidayOn, today } from '../atsStore';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const rahul = findEmployee('ACME-003')!;

const lastWorkday = () => {
    let d = addDays(today(), -1);
    while ([0, 6].includes(new Date(`${d}T00:00:00`).getDay()) || publicHolidayOn(M, d)) d = addDays(d, -1);
    return d;
};

beforeEach(() => resetAllCollections());

describe('daily log', () => {
    it('lists everyone employed that day, with counts that match the rows', () => {
        const v = adminAttendanceDay(M, lastWorkday());
        expect(v.rows.length).toBe(v.counts.all);
        (['present', 'late', 'absent', 'missing'] as const).forEach(f => expect(v.rows.filter(r => r.filters.includes(f)).length).toBe(v.counts[f]));
        expect(v.departments.length).toBeGreaterThan(0);
        expect(adminAttendanceDay(M, lastWorkday(), 'Engineering').rows.every(r => r.employee.department === 'Engineering')).toBe(true);
    });
});

describe('monthly summary', () => {
    it('payable days = days employed − loss of pay; the grid has a day per date', () => {
        const v = adminAttendanceMonth(M, today().slice(0, 7));
        const r = v.rows.find(x => x.employee.id === rahul.id)!;
        expect(r.days).toHaveLength(v.dates.length);
        const employed = r.days.filter(d => d.date <= today()).length;
        expect(r.summary.payableDays).toBe(Math.max(0, employed - r.summary.lopDays));
        expect(v.monthToDate).toBe(true);
    });

    it('limited to some people (My team) lists only them, with no department filter', () => {
        const v = adminAttendanceMonth(M, today().slice(0, 7), undefined, [rahul.id]);
        expect(v.rows.map(r => r.employee.id)).toEqual([rahul.id]);
        expect(v.departments).toEqual([]);
    });
});

describe('day record', () => {
    it('an uploaded row is in the day’s audit trail with the file name', () => {
        const d = lastWorkday();
        atsAttendance.update(M, all => Object.fromEntries(Object.entries(all).filter(([, x]) => !(x.employeeId === rahul.id && x.date === d))));
        importAttendanceUpload(M, { rows: [{ employeeId: rahul.employeeId, date: d, checkIn: '09:30', checkOut: '18:30' }], fileName: 'november.xlsx' });
        const rec = adminDayRecord(M, String(rahul.id), d);
        expect(rec.source).toBe('upload');
        expect(rec.uploadFile).toBe('november.xlsx');
        expect(rec.audit[0]).toMatchObject({ field: 'Upload', after: '09:30–18:30', why: 'Bulk attendance upload (november.xlsx)' });
    });
});
