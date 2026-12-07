// PROTOTYPE-SETUP (Attendance module): attendance disputes through the mock store — the "how far back" window, no
// dispute on full-day leave, weekly offs allowed, edit restarts at Level 1, the extra approval for big changes, the
// deduction given back on approval, notifications.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { correctionsView, createCorrection, createOvertime, editCorrection } from '../atsEss';
import { notesFor } from '../atsInbox';
import { leaveViewOf } from '../atsLeave';
import { atsLeaveRequests } from '../atsRequests';
import { atsAttendance, publicHolidayOn, recordOf, saveRecord, today } from '../atsStore';
import { decideRequest, updateSettings } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const rahul = findEmployee('ACME-003')!;
const arjun = findEmployee('ACME-001')!;

/** The nth working day back from today (Mon–Fri, not a holiday). */
const workday = (n: number) => {
    let d = today();
    let k = 0;
    while (k < n) {
        d = addDays(d, -1);
        if (![0, 6].includes(new Date(`${d}T00:00:00`).getDay()) && !publicHolidayOn(M, d)) k += 1;
    }
    return d;
};
const saturday = () => {
    let d = addDays(today(), -1);
    while (new Date(`${d}T00:00:00`).getDay() !== 6) d = addDays(d, -1);
    return d;
};
/** Rahul came in late on `date` (10:30, out 18:30). */
const lateOn = (date: string) => {
    atsAttendance.update(M, all => Object.fromEntries(Object.entries(all).filter(([, r]) => !(r.employeeId === rahul.id && r.date === date))));
    saveRecord(M, { employeeId: rahul.id, date, checkIn: '10:30', checkOut: '18:30', outDays: 0, source: 'ess' });
};

beforeEach(() => resetAllCollections());

describe('raising a dispute', () => {
    it('only inside the "how far back" window', () => {
        updateSettings(M, { attWindowDays: 3 });
        const old = workday(6);
        lateOn(old);
        expect(() => createCorrection(M, rahul, { date: old, checkIn: '09:30', checkOut: '18:30', reason: 'Badge reader' })).toThrow('You can only dispute the last 3 days.');
    });
    it('not on a full-day leave day', () => {
        const d = workday(2);
        atsAttendance.update(M, all => Object.fromEntries(Object.entries(all).filter(([, r]) => !(r.employeeId === rahul.id && r.date === d))));
        const template = atsLeaveRequests.get(M).find(l => l.trail.status === 'APPROVED')!;
        atsLeaveRequests.update(M, list => [...list, { ...template, id: 'lv-dispute-test', employeeId: rahul.id, start: d, end: d, half: null, days: 1 }]);
        expect(() => createCorrection(M, rahul, { date: d, checkIn: '09:30', checkOut: '18:30', reason: 'x' })).toThrow('On leave. No dispute needed.');
    });
    it('weekly offs can be disputed (people work on them)', () => {
        const sat = saturday();
        const c = createCorrection(M, rahul, { date: sat, checkIn: '10:00', checkOut: '14:00', reason: 'Worked the release' });
        expect(c.trail.status).toBe('PENDING_MANAGER');
    });
    it('one open dispute per day; the approver is told by email and in-app', () => {
        const d = workday(2);
        lateOn(d);
        createCorrection(M, rahul, { date: d, checkIn: '09:30', checkOut: '18:30', reason: 'Badge reader' });
        expect(() => createCorrection(M, rahul, { date: d, checkIn: '09:35', checkOut: '18:30', reason: 'x' })).toThrow(/already an open dispute/);
        expect(notesFor(M, arjun.id)[0]).toMatchObject({ kind: 'dispute', title: 'Attendance dispute to review', email: true });
    });
});

describe('editing a dispute', () => {
    it('before final approval: the old one is deleted and a new one starts again at Level 1', () => {
        const d = workday(2);
        lateOn(d);
        const c = createCorrection(M, rahul, { date: d, checkIn: '09:30', checkOut: '18:30', reason: 'Badge reader' });
        decideRequest(M, 'attendance', c.id, { role: 'MANAGER', manager: arjun }, 'APPROVED'); // now with Level 2
        const edited = editCorrection(M, rahul, c.id, { checkIn: '09:40', checkOut: '18:30', outDays: 0, reason: 'Badge reader, 9:40' });
        expect(edited.id).not.toBe(c.id);
        expect(edited.trail.status).toBe('PENDING_MANAGER');
        const mine = correctionsView(M, rahul).filter(x => x.date === d);
        expect(mine.map(x => x.id)).toEqual([edited.id]);
        expect(recordOf(M, rahul, d)!.audit!.some(a => a.why.startsWith('Dispute edited'))).toBe(true);
    });
});

describe('extra approval for big changes', () => {
    it('only when the times change by more than the limit; a missed time always counts', () => {
        updateSettings(M, { extraApproval: { attendance: { on: true, when: 'over', threshold: 60, by: 'head' } } as never });
        const d1 = workday(2);
        lateOn(d1);
        const small = createCorrection(M, rahul, { date: d1, checkIn: '10:00', checkOut: '18:30', reason: 'x' }); // 30 min
        expect(small.trail.steps.some(s => s.endorsement)).toBe(false);
        const d2 = workday(3);
        lateOn(d2);
        const big = createCorrection(M, rahul, { date: d2, checkIn: '08:30', checkOut: '18:30', reason: 'x' }); // 120 min
        // Rahul's department head is Arjun (Level 1 too), so the step is skipped; a named person isn't.
        expect(big.trail.steps.filter(s => s.endorsement)).toHaveLength(0);
        updateSettings(M, { extraApproval: { attendance: { on: true, when: 'over', threshold: 60, by: findEmployee('ACME-021')!.id } } as never });
        const d3 = workday(4);
        lateOn(d3);
        const named = createCorrection(M, rahul, { date: d3, checkIn: '08:30', checkOut: '18:30', reason: 'x' });
        expect(named.trail.steps.map(s => [s.level, Boolean(s.endorsement)])).toEqual([
            [1, false],
            [1, true],
            [2, false],
        ]);
    });
});

describe('approval', () => {
    it('replaces the times and gives back the deduction it removes', () => {
        const d = workday(2);
        lateOn(d);
        const before = leaveViewOf(M, rahul).lateDeductions.find(x => x.date === d && x.kind === 'late');
        expect(before?.state).toBe('deducted');
        const c = createCorrection(M, rahul, { date: d, checkIn: '09:30', checkOut: '18:30', reason: 'Badge reader' });
        decideRequest(M, 'attendance', c.id, { role: 'MANAGER', manager: arjun }, 'APPROVED');
        decideRequest(M, 'attendance', c.id, { role: 'PAYROLL' }, 'APPROVED');
        expect(recordOf(M, rahul, d)).toMatchObject({ checkIn: '09:30', source: 'correction' });
        expect(leaveViewOf(M, rahul).lateDeductions.find(x => x.date === d && x.kind === 'late')?.state).toBe('reversed');
        expect(notesFor(M, rahul.id).some(n => n.title === 'Attendance dispute approved')).toBe(true);
    });
});

// PROTOTYPE-SETUP (Attendance module: Payroll settings → Overtime): the extra approval for longer overtime.
describe('extra approval for longer overtime', () => {
    it('more than the limit (hours) adds the endorser after Level 1', () => {
        const ceo = findEmployee('ACME-021')!;
        updateSettings(M, { extraApproval: { overtime: { on: true, when: 'over', threshold: 2, by: ceo.id } } as never });
        const short = createOvertime(M, rahul, { kind: 'planned', date: addDays(today(), 3), minutes: 60, description: 'Release' });
        expect(short.trail.steps.some(st => st.endorsement)).toBe(false);
        const long = createOvertime(M, rahul, { kind: 'planned', date: addDays(today(), 4), minutes: 180, description: 'Migration' });
        expect(long.trail.steps.find(st => st.endorsement)).toMatchObject({ approverId: ceo.id });
    });
});
