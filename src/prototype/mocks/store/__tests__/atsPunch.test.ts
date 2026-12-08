// PROTOTYPE-SETUP (Attendance module): check-in and check-out through the mock store — edited times (earlier only,
// recorded time kept, audit, notes to the approvers and Admin / HR), forgotten check-outs with a date, night shifts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addDays } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { attendanceExport } from '../atsAttendanceExport';
import { checkIn, checkOut, checkOutPrevious, overviewOf } from '../atsEss';
import { notesFor } from '../atsInbox';
import { atsAttendance, atsWorkSchedule, attendanceDay, publicHolidayOn, recordOf, saveRecord } from '../atsStore';
import { updateSettings } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const rahul = findEmployee('ACME-003')!;
const arjun = findEmployee('ACME-001')!;

/** A working day a week or more ahead (nothing recorded yet), Tue–Thu, not a holiday. */
const futureDay = () => {
    let d = addDays(new Date().toISOString().slice(0, 10), 8);
    while (![2, 3, 4].includes(new Date(`${d}T00:00:00`).getDay()) || publicHolidayOn(M, d)) d = addDays(d, 1);
    return d;
};
const clock = (date: string, hhmm: string) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${date}T${hhmm}:00`));
};
const clearRahul = () => atsAttendance.update(M, all => Object.fromEntries(Object.entries(all).filter(([, r]) => r.employeeId !== rahul.id)));

beforeEach(() => resetAllCollections());
afterEach(() => vi.useRealTimers());

describe('edited check-in', () => {
    it('off by default; when allowed, only earlier than now, keeps the recorded time and tells the approvers and HR', () => {
        const d = futureDay();
        clock(d, '10:05');
        clearRahul();
        expect(() => checkIn(M, rahul, { at: '09:30' })).toThrow('Your company doesn’t allow editing the check-in time.');
        updateSettings(M, { punchEdit: { in: true, out: true } });
        expect(() => checkIn(M, rahul, { at: '10:30' })).toThrow('The check-in time can only be earlier than now.');
        const v = checkIn(M, rahul, { at: '09:30' });
        expect(v.today).toMatchObject({ checkIn: '09:30', inEdited: '10:05', status: 'present' });
        expect(recordOf(M, rahul, d)!.audit![0]).toMatchObject({ field: 'Check-in', after: '09:30', by: rahul.fullName });
        const text = `${rahul.fullName} marked their check-in for ${new Date(`${d}T00:00:00`).toDateString().slice(0, 3)}`;
        expect(notesFor(M, arjun.id)[0].text).toContain(text.slice(0, 30));
        expect(notesFor(M, 'HR')[0]).toMatchObject({ kind: 'edited', text: expect.stringContaining('as 9:30 AM, but checked in at 10:05 AM') });
    });
    it('a location that asks for a name needs it', () => {
        const d = futureDay();
        clock(d, '09:20');
        clearRahul();
        expect(() => checkIn(M, rahul, { location: 'CLIENT' })).toThrow('Add the name for Client site.');
        const v = checkIn(M, rahul, { location: 'CLIENT', client: 'Brightline' });
        expect(recordOf(M, rahul, d)!.locations).toEqual([{ at: '09:20', location: 'CLIENT', client: 'Brightline' }]);
        expect(v.punch.locations.map(l => l.name)).toEqual(['Office', 'WFH', 'Client site']);
    });
});

describe('check-out', () => {
    it('defaults to the current location; a different one joins the timeline at the check-out time and the audit trail', () => {
        const d = futureDay();
        clock(d, '09:20');
        clearRahul();
        checkIn(M, rahul, { location: 'OFFICE' });
        clock(d, '13:00');
        expect(overviewOf(M, rahul).today.currentLocation).toEqual({ location: 'OFFICE' });
        clock(d, '18:40');
        checkOut(M, rahul, { location: 'HOME' });
        const rec = recordOf(M, rahul, d)!;
        expect(rec.locations).toEqual([
            { at: '09:20', location: 'OFFICE' },
            { at: '18:40', location: 'HOME' },
        ]);
        expect(rec.audit!.at(-1)).toMatchObject({ field: 'Location at check-out', before: 'Office', after: 'WFH', why: 'Changed from Office to WFH' });
        expect(rec.outLocation).toEqual({ location: 'HOME' });
        expect(attendanceDay(M, rahul, d)).toMatchObject({ inLocationText: 'Office', outLocationText: 'WFH' });
    });
    it('a client site keeps its name; an old record without a check-out location reads the last timeline entry', () => {
        const d = futureDay();
        clock(d, '09:20');
        clearRahul();
        checkIn(M, rahul, { location: 'CLIENT', client: 'Acme Retail' });
        clock(d, '18:40');
        expect(() => checkOut(M, rahul, { location: 'CLIENT' })).toThrow('Add the name for Client site.');
        checkOut(M, rahul, { location: 'CLIENT', client: 'Acme Retail' });
        expect(attendanceDay(M, rahul, d)).toMatchObject({ inLocationText: 'Client site · Acme Retail', outLocationText: 'Client site · Acme Retail' });
        const x = attendanceExport(M, [rahul], 'daily', d, d);
        const row = x.rows[0];
        expect(row[x.columns.indexOf('Check-in location')]).toBe('Client site · Acme Retail');
        expect(row[x.columns.indexOf('Check-out location')]).toBe('Client site · Acme Retail');
        const old = { ...recordOf(M, rahul, d)! };
        delete old.outLocation;
        saveRecord(M, { ...old, locations: [...(old.locations ?? []), { at: '15:00', location: 'HOME' }] });
        expect(attendanceDay(M, rahul, d).outLocationText).toBe('WFH');
    });
    it('keeping the current location changes nothing', () => {
        const d = futureDay();
        clock(d, '09:20');
        clearRahul();
        checkIn(M, rahul, { location: 'OFFICE' });
        clock(d, '18:40');
        checkOut(M, rahul, { location: 'OFFICE' });
        const rec = recordOf(M, rahul, d)!;
        expect(rec.locations).toHaveLength(1);
        expect(rec.audit!.some(a => a.field === 'Location at check-out')).toBe(false);
    });
    it('an edited check-out: after the check-in, not later than now; the recorded time is kept', () => {
        const d = futureDay();
        clock(d, '09:30');
        clearRahul();
        checkIn(M, rahul);
        clock(d, '19:00');
        expect(() => checkOut(M, rahul, { at: '19:30', date: d })).toThrow('The check-out time can’t be later than now.');
        const v = checkOut(M, rahul, { at: '18:30', date: d });
        expect(v.today).toMatchObject({ checkOut: '18:30', outEdited: '19:00', status: 'present' });
    });
    it('a forgotten check-out: pre-filled with the shift end; set with its date', () => {
        const d = futureDay();
        const next = addDays(d, 1);
        clock(next, '09:00');
        clearRahul();
        saveRecord(M, { employeeId: rahul.id, date: d, checkIn: '09:30', checkOut: null, source: 'ess' });
        const v = overviewOf(M, rahul);
        expect(v.today.forgotten).toMatchObject({ date: d, prefill: { date: d, time: '18:30' }, inWindow: true });
        expect(v.today.canCheckIn).toBe(false);
        const after = checkOutPrevious(M, rahul, { at: '18:30', date: d });
        expect(recordOf(M, rahul, d)).toMatchObject({ checkOut: '18:30', outDays: 0, outEdited: '09:00' });
        expect(after.today.canCheckIn).toBe(true);
    });
});

describe('night shift 10 PM – 6 AM', () => {
    it('a check-in at 1 AM counts toward last night’s shift (late from its start); the card stays on that session', () => {
        const d = futureDay();
        // Demo data is rebuilt each day, so the night shift (from d) is set up on the morning after.
        const next = addDays(d, 1);
        clock(next, '01:00');
        clearRahul();
        atsWorkSchedule.update(M, ws => ({ ...ws, employees: { ...ws.employees, [rahul.id]: [{ from: d, shift: { start: '22:00', end: '06:00' }, weeklyOff: ['SATURDAY', 'SUNDAY'] }] } }));
        expect(overviewOf(M, rahul).today.nightNote).toMatch(/^This counts toward your shift that started \w{3} \d{1,2} \w{3} at 10:00 PM\.$/);
        const v = checkIn(M, rahul);
        expect(recordOf(M, rahul, d)).toMatchObject({ checkIn: '01:00', inDays: 1 });
        expect(v.today).toMatchObject({ sessionDate: d, status: 'late', lateMinutes: 180 });
        clock(next, '06:05');
        const out = checkOut(M, rahul);
        expect(recordOf(M, rahul, d)).toMatchObject({ checkOut: '06:05', outDays: 1 });
        expect(out.today.sessionDate).toBe(next);
    });
});
