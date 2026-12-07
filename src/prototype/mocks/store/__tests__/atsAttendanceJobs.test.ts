// PROTOTYPE-SETUP (Attendance module): the background jobs through the mock store — auto check-out, the missing
// check-out reminder (once per shift) and deduction notices (once per deduction).
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { atsJobState, runAttendanceJobs } from '../atsAttendanceJobs';
import { notesFor } from '../atsInbox';
import { atsAttendance, publicHolidayOn, recordOf, saveRecord, today } from '../atsStore';
import { updateSettings } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const rahul = findEmployee('ACME-003')!;

/** The last working day before today (Mon–Fri, not a public holiday). */
const lastWorkday = () => {
    let d = addDays(today(), -1);
    while ([0, 6].includes(new Date(`${d}T00:00:00`).getDay()) || publicHolidayOn(M, d)) d = addDays(d, -1);
    return d;
};

/** Rahul checked in on `date` and never checked out (nothing else open). */
const openOn = (date: string) => {
    atsAttendance.update(M, all => Object.fromEntries(Object.entries(all).filter(([, r]) => !(r.employeeId === rahul.id && r.checkIn && !r.checkOut))));
    saveRecord(M, { employeeId: rahul.id, date, checkIn: '09:30', checkOut: null, source: 'ess' });
};

beforeEach(() => resetAllCollections());

describe('auto check-out', () => {
    it('checks out an earlier open shift at the set time, flagged auto, with an audit line and an in-app note', () => {
        const day = lastWorkday();
        openOn(day);
        updateSettings(M, { autoOut: { on: true, at: '23:59' } });
        runAttendanceJobs(M, true);
        const r = recordOf(M, rahul, day)!;
        expect(r).toMatchObject({ checkOut: '23:59', outDays: 0, auto: true });
        expect(r.audit?.[0]).toMatchObject({ by: 'System', field: 'Check-out', after: '23:59' });
        expect(notesFor(M, rahul.id)[0]).toMatchObject({ kind: 'auto', title: 'Checked out automatically' });
    });
    it('off: the shift stays open', () => {
        const day = lastWorkday();
        openOn(day);
        runAttendanceJobs(M, true);
        expect(recordOf(M, rahul, day)!.checkOut).toBeNull();
    });
});

describe('missing check-out reminder', () => {
    it('once per shift, by email and in-app', () => {
        const day = lastWorkday();
        openOn(day);
        runAttendanceJobs(M, true);
        runAttendanceJobs(M, true);
        const reminders = notesFor(M, rahul.id).filter(n => n.kind === 'reminder');
        expect(reminders).toHaveLength(1);
        expect(reminders[0]).toMatchObject({ title: 'You haven’t checked out', email: true, link: { to: 'attendance', date: day } });
    });
});

describe('deduction notices', () => {
    it('the first run takes existing deductions as notified; later ones are notified once', () => {
        runAttendanceJobs(M, true);
        expect(notesFor(M, rahul.id).filter(n => n.kind === 'deduction')).toHaveLength(0);
        const seen = Object.keys(atsJobState.get(M).notified).filter(k => k.startsWith(`${rahul.id}|`));
        // Forget them: the next run notifies each once, the run after that nothing new.
        atsJobState.update(M, s => ({ ...s, notified: Object.fromEntries(Object.entries(s.notified).filter(([k]) => !k.startsWith(`${rahul.id}|`))) }));
        runAttendanceJobs(M, true);
        const notes = notesFor(M, rahul.id).filter(n => n.kind === 'deduction');
        expect(notes).toHaveLength(seen.length);
        runAttendanceJobs(M, true);
        expect(notesFor(M, rahul.id).filter(n => n.kind === 'deduction')).toHaveLength(seen.length);
        notes.forEach(n => expect(n.title).toMatch(/^(Late check-in|Early check-out|Half day|Absent) on /));
    });
});
