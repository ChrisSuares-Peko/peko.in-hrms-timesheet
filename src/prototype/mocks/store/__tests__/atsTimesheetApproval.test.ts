// PROTOTYPE-SETUP (Timesheet update): the two approval switches (one approval flow), auto-submit's own switch and the
// fixed weekly total, through the store. Approval off no longer stops submitting: the period is approved straight away.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, weekStartOf } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { deleteEntry, editEntry, submitWeek } from '../atsEss';
import { atsSettings, getSettings, today, weekView } from '../atsStore';
import { runSubmissionDay, updateSettings } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;

beforeEach(() => resetAllCollections());

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));

/** Sneha's periods over the last eight weeks, newest first. */
const recentViews = () =>
    Array.from({ length: 8 }, (_, i) => weekView(M, sneha, addDays(weekStartOf(today()), -7 * i))).filter(
        (v, i, all) => all.findIndex(x => x.week.weekStart === v.week.weekStart) === i
    );

/** A period that can be submitted now (a started draft, nothing short). */
const submittable = () => {
    const v = recentViews().find(x => x.canSubmit && !x.short.length && x.week.entries.length);
    if (!v) throw new Error('no submittable period in the seed');
    return v;
};

/** An approved period, edited after it was sent (a change waiting to be resubmitted). */
const editedApproved = () => {
    const v = recentViews().find(x => x.week.status === 'APPROVED' && x.week.entries.length && !x.short.length);
    if (!v) throw new Error('no approved period in the seed');
    const e = v.week.entries[0];
    editEntry(M, sneha, e.id, { ...e, description: `${e.description} (updated)` });
    const after = weekView(M, sneha, v.week.weekStart);
    expect(after.week.status).toBe('DRAFT');
    return after;
};

const lastEvent = (ws: string) => weekView(M, sneha, ws).week.history.at(-1)!;

describe('approval switches', () => {
    it('both off: submitting works and the period is approved straight away', () => {
        set({ tsApprSubmit: false, tsApprChange: false });
        expect(getSettings(M).timesheetApproval.enabled).toBe(false);
        const v = submittable();
        const res = submitWeek(M, sneha, v.week.weekStart);
        expect(res.week.status).toBe('APPROVED');
        expect(res.week.decision?.comment).toBe('Approval is off: approved when submitted.');
        expect(lastEvent(v.week.weekStart).detail).toMatch(/No approval needed\./);
    });

    it('submissions on, changes off: a new submission waits; a change is approved and kept in the history', () => {
        set({ tsApprSubmit: true, tsApprChange: false });
        const v = submittable();
        expect(submitWeek(M, sneha, v.week.weekStart).week.status).not.toBe('APPROVED');
        const changed = editedApproved();
        const res = submitWeek(M, sneha, changed.week.weekStart);
        expect(res.week.status).toBe('APPROVED');
        expect(res.week.baselineEntries ?? null).toBeNull();
        expect(lastEvent(changed.week.weekStart).detail).toMatch(/Changes don’t need approval\./);
    });

    it('changes on, submissions off: a new submission is approved; a change goes to the same approvers', () => {
        set({ tsApprSubmit: false, tsApprChange: true });
        const v = submittable();
        expect(submitWeek(M, sneha, v.week.weekStart).week.status).toBe('APPROVED');
        const changed = editedApproved();
        const res = submitWeek(M, sneha, changed.week.weekStart);
        expect(['SUBMITTED', 'WITH_PAYROLL']).toContain(res.week.status);
        // One flow: the same timesheet route as a submission.
        expect(res.week.route).toEqual(weekView(M, sneha, v.week.weekStart).week.route);
    });

    it('both on: a change goes through Level 1 / Level 2 like a submission', () => {
        set({ tsApprSubmit: true, tsApprChange: true });
        const changed = editedApproved();
        expect(['SUBMITTED', 'WITH_PAYROLL']).toContain(submitWeek(M, sneha, changed.week.weekStart).week.status);
    });

    it('saving the switches derives "approval on" for older readers; an older body with the one switch sets both', () => {
        updateSettings(M, { tsApprSubmit: false, tsApprChange: true });
        expect(getSettings(M)).toMatchObject({ tsApprSubmit: false, tsApprChange: true, timesheetApproval: { enabled: true } });
        updateSettings(M, { timesheetApproval: { enabled: false, submissionWeekday: 'FRIDAY', submissionTime: '23:00' } });
        expect(getSettings(M)).toMatchObject({ tsApprSubmit: false, tsApprChange: false, timesheetApproval: { enabled: false } });
    });
});

describe('auto-submit switch', () => {
    it('off: the job sends nothing; on with approval off: it sends, approved straight away', () => {
        set({ tsAuto: false });
        expect(runSubmissionDay(M).submitted).toEqual([]);
        set({ tsAuto: true, tsApprSubmit: false, tsApprChange: false });
        const res = runSubmissionDay(M);
        expect(res.submitted.length).toBeGreaterThan(0);
        expect(res.submitted.every(x => x.autoApproved)).toBe(true);
    });
});

describe('across the week with a fixed total', () => {
    it('a total above what is logged blocks the week; its share is per working day', () => {
        set({ tsRule: 'week', tsWeekMode: 'total', tsWeekMin: 100 * 60, tsDayMinOn: false });
        const v = recentViews().find(x => x.days.filter(d => d.due && d.expectedMinutes > 0).length >= 5 && x.filing.frequency === 'WEEKLY')!;
        const item = v.short.find(x => x.kind === 'week');
        expect(item).toMatchObject({ kind: 'week', target: 6000 });
        set({ tsWeekMin: 60 });
        expect(weekView(M, sneha, v.week.weekStart).short.filter(x => x.kind === 'week')).toEqual([]);
    });

    it('minimum each day: a working day below it is listed (capped at its own target); fully logged days aren’t', () => {
        set({ tsRule: 'week', tsWeekMode: 'total', tsWeekMin: 60, tsDayMinOn: true, tsDayMinMin: 23 * 60 });
        const v = recentViews().find(x => x.days.some(d => d.due && !d.locked && d.attendance.status !== 'weekly-off' && d.entries.some(e => e.start)))!;
        // Every logged day reaches its own target (the 23h minimum is capped at it): nothing listed yet.
        const before = v.short.filter(x => x.kind === 'day' && x.min).map(x => (x.kind === 'day' ? x.date : ''));
        const day = v.days.find(d => d.due && !d.locked && d.attendance.status !== 'weekly-off' && d.entries.some(e => e.start) && !before.includes(d.date))!;
        deleteEntry(M, sneha, day.entries.filter(e => e.start).at(-1)!.id);
        const item = weekView(M, sneha, day.date).short.find(x => x.kind === 'day' && x.min && x.date === day.date);
        expect(item).toMatchObject({ kind: 'day', min: true, target: weekView(M, sneha, day.date).days.find(d => d.date === day.date)!.expectedMinutes });
    });
});
