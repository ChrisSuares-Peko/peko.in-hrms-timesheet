// PROTOTYPE-SETUP (Timesheet module, step 6): a short period can't be submitted — by hand (422 with what's missing) or
// automatically (skipped, the employee is told once). Per day, or across the week when HR sets "Across the week".
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, weekStartOf } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { addEntry, deleteEntry, submitWeek } from '../atsEss';
import { notesFor } from '../atsInbox';
import { atsSettings, getSettings, today, weekView } from '../atsStore';
import { runSubmissionDay } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;

beforeEach(() => resetAllCollections());

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
/** A past day this week with timed entries (or last week's, early in the week). */
const pastDayWithEntries = () => {
    const monday = weekStartOf(today());
    const days = [...weekView(M, sneha, monday).days, ...weekView(M, sneha, addDays(monday, -7)).days];
    return days.find(d => d.date < today() && d.due && !d.locked && d.entries.some(x => x.start))!;
};
/** Deletes the day's last timed entry (the end of the day is no longer covered); returns it. */
const makeShort = () => {
    const day = pastDayWithEntries();
    const last = day.entries.filter(x => x.start).at(-1)!;
    deleteEntry(M, sneha, last.id);
    return { day, last };
};

describe('submitting a short period', () => {
    it('by hand: refused with what is missing; logging the time lets it go', () => {
        const { day, last } = makeShort();
        const view = weekView(M, sneha, day.date);
        expect(view.short[0]).toMatchObject({ kind: 'day', date: day.date });
        let error: { message: string; status: number } | null = null;
        try {
            submitWeek(M, sneha, view.week.weekStart);
        } catch (e) {
            error = e as { message: string; status: number };
        }
        expect(error).toMatchObject({ status: 422, message: expect.stringMatching(/^Log the missing time to submit: \w{3} \d+ \w{3} — /) });
        // Log it again.
        addEntry(M, sneha, { date: last.date, start: last.start, end: last.end, startNext: last.startNext, endNext: last.endNext, description: last.description, projectCode: last.projectCode, location: last.location, client: last.client });
        const back = weekView(M, sneha, day.date);
        expect(back.short.some(x => x.kind === 'day' && x.date === day.date)).toBe(false);
        if (!back.short.length) expect(submitWeek(M, sneha, back.week.weekStart).week.status).not.toBe('DRAFT');
    });

    it('automatically: skipped, and the employee is told once', () => {
        const { day } = makeShort();
        const ws = weekView(M, sneha, day.date).week.weekStart;
        const first = runSubmissionDay(M);
        expect(first.skipped?.some(x => x.employeeId === sneha.id && x.weekStart === ws)).toBe(true);
        runSubmissionDay(M);
        const notes = notesFor(M, sneha.id).filter(n => n.title === 'Timesheet not submitted');
        expect(notes).toHaveLength(1);
        expect(notes[0]).toMatchObject({ kind: 'timesheet', link: { to: 'timesheet', date: day.date }, text: expect.stringMatching(/has time that isn’t logged/) });
    });

    it('across the week: a short day is fine while the week adds up; the week total is what is listed', () => {
        set({ tsRule: 'week' });
        const { day, last } = makeShort();
        const view = weekView(M, sneha, day.date);
        const item = view.short.find(x => x.kind === 'week');
        expect(item).toMatchObject({ kind: 'week', gap: expect.any(Number) });
        if (item?.kind === 'week') {
            expect(item.gap).toBeGreaterThanOrEqual(last.mins);
            expect(item.days.map(d => d.date)).toContain(day.date);
        }
        expect(view.short.every(x => x.kind === 'week')).toBe(true);
    });

    it('over is fine: extra time never blocks', () => {
        set({ tsOverlap: true });
        const day = pastDayWithEntries();
        addEntry(M, sneha, { date: day.date, start: '22:00', end: '23:00', description: 'Extra' });
        const view = weekView(M, sneha, day.date);
        expect(view.short.some(x => x.kind === 'day' && x.date === day.date)).toBe(false);
    });

    it('timesheet only: today is due (no check-out to wait for)', () => {
        set({ attendanceOn: false, timesheetOn: true });
        const v = weekView(M, sneha, today());
        expect(v.days.find(d => d.date === today())!.due).toBe(true);
        expect(v.days.find(d => d.date > today())?.due ?? false).toBe(false);
    });
});
