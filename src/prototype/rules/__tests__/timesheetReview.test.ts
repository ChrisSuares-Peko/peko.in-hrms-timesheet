// PROTOTYPE-SETUP (Timesheet update, 18 Dec): the review check (tsCheck), board cells, outside time, stuck groups.
import { describe, expect, it } from 'vitest';

import { boardNote, dayCell, outsideMinutes, remindText, nudgeText, stuckGroups, tsCheck, type ReviewDayInput } from '../timesheetReview';

const day = (date: string, logged: number, target = 480, extra: Partial<ReviewDayInput> = {}): ReviewDayInput => ({
    date,
    logged,
    target,
    counts: true,
    past: true,
    future: false,
    leave: false,
    off: false,
    overtimeMinutes: 0,
    overtimeRequested: false,
    outsideMinutes: 0,
    ...extra,
});

describe('tsCheck', () => {
    it('no flags = clean; small differences are noise', () => {
        const c = tsCheck([day('2026-12-07', 480), day('2026-12-08', 450), day('2026-12-09', 530), day('2026-12-12', 0, 0, { off: true })]);
        expect(c.clean).toBe(true);
        expect(c.flags).toEqual([]);
        expect(c.logged).toBe(1460);
        expect(c.needed).toBe(1440);
    });

    it('a past day 1h+ short is red; today or a future day is not flagged short', () => {
        const c = tsCheck([day('2026-12-07', 420), day('2026-12-08', 400, 480, { past: false })]);
        expect(c.flags).toEqual([{ date: '2026-12-07', kind: 'short', text: 'Mon 7 Dec: 1h short', tone: 'red' }]);
        expect(c.clean).toBe(false);
    });

    it('1h+ over is amber; overtime suggested and not requested replaces it; requested overtime is not flagged', () => {
        expect(tsCheck([day('2026-12-07', 545)]).flags[0]).toMatchObject({ kind: 'over', text: 'Mon 7 Dec: 1h 5m over the day (9h 5m logged)' });
        expect(tsCheck([day('2026-12-07', 545, 480, { overtimeMinutes: 65 })]).flags).toEqual([
            { date: '2026-12-07', kind: 'overtime', text: 'Mon 7 Dec: 1h 5m overtime, not requested yet', tone: 'amber' },
        ]);
        // Requested: the overtime is with its approvers; still 1h+ over the day.
        expect(tsCheck([day('2026-12-07', 545, 480, { overtimeMinutes: 65, overtimeRequested: true })]).flags.map(f => f.kind)).toEqual(['over']);
        expect(tsCheck([day('2026-12-07', 520, 480, { overtimeMinutes: 40, overtimeRequested: true })]).clean).toBe(true);
        // Under an hour of overtime is noise, requested or not.
        expect(tsCheck([day('2026-12-07', 520, 480, { overtimeMinutes: 40 })]).clean).toBe(true);
    });

    it('30m+ outside check-in / check-out is blue; 29m is not', () => {
        expect(tsCheck([day('2026-12-07', 480, 480, { outsideMinutes: 30 })]).flags).toEqual([
            { date: '2026-12-07', kind: 'outside', text: 'Mon 7 Dec: 30m logged outside check-in / check-out', tone: 'blue' },
        ]);
        expect(tsCheck([day('2026-12-07', 480, 480, { outsideMinutes: 29 })]).clean).toBe(true);
    });

    it('a change after approval comes first and is never clean', () => {
        const c = tsCheck([day('2026-12-07', 420)], { change: true });
        expect(c.flags.map(f => f.kind)).toEqual(['change', 'short']);
        expect(c.change).toBe(true);
        expect(tsCheck([day('2026-12-07', 480)], { change: true }).clean).toBe(false);
    });

    it('days that don’t count (not employed, future) add nothing', () => {
        const c = tsCheck([day('2026-12-07', 0, 480, { counts: false }), day('2026-12-20', 0, 480, { counts: false, future: true, past: false })]);
        expect(c).toMatchObject({ logged: 0, needed: 0, clean: true });
    });
});

describe('board cells', () => {
    it('on target, ▲ over, ▼ short, leave, off, future', () => {
        expect(dayCell(day('2026-12-07', 450))).toMatchObject({ kind: 'ok', text: '7h 30m' });
        expect(dayCell(day('2026-12-07', 545))).toMatchObject({ kind: 'over', text: '9h 5m ▲' });
        expect(dayCell(day('2026-12-07', 0))).toMatchObject({ kind: 'short', text: '0h ▼' });
        expect(dayCell(day('2026-12-07', 360))).toMatchObject({ kind: 'short', text: '6h ▼' });
        expect(dayCell(day('2026-12-07', 360, 480, { past: false }))).toMatchObject({ kind: 'ok' });
        expect(dayCell(day('2026-12-07', 480, 480, { leave: true }))).toMatchObject({ kind: 'leave', text: 'Leave' });
        expect(dayCell(day('2026-12-12', 0, 0, { off: true }))).toMatchObject({ kind: 'off', text: 'Off' });
        expect(dayCell(day('2026-12-12', 120, 0, { off: true }))).toMatchObject({ kind: 'ok', text: '2h' });
        expect(dayCell(day('2026-12-24', 0, 480, { future: true, past: false, counts: false }))).toMatchObject({ kind: 'future', text: '' });
    });
});

describe('outside check-in / check-out', () => {
    const e = (id: string, start: string, end: string) => ({ id, start, end });
    it('counts the timed minutes before check-in and after check-out', () => {
        expect(outsideMinutes([e('a', '08:30', '10:00'), e('b', '17:00', '18:45')], '09:00', '18:00')).toBe(75);
        expect(outsideMinutes([e('a', '09:00', '18:00')], '09:00', '18:00')).toBe(0);
        // Entirely after check-out.
        expect(outsideMinutes([e('a', '19:00', '20:00')], '09:00', '18:00')).toBe(60);
        // Breaks / leave rows and hours-only entries never count; no check-out = nothing to compare.
        expect(outsideMinutes([e('break:1', '07:00', '08:00'), { id: 'h', start: null, end: null }], '09:00', '18:00')).toBe(0);
        expect(outsideMinutes([e('a', '07:00', '08:00')], '09:00', null)).toBe(0);
    });
});

describe('stuck, notes and texts', () => {
    it('groups 2+ days by approver, oldest first', () => {
        const g = stuckGroups([
            { approverId: 7, waited: 2, item: 'a' },
            { approverId: 9, waited: 6, item: 'b' },
            { approverId: 7, waited: 4, item: 'c' },
            { approverId: 9, waited: 1, item: 'd' },
        ]);
        expect(g.map(x => [x.approverId, x.items.map(i => i.item)])).toEqual([
            [9, ['b']],
            [7, ['c', 'a']],
        ]);
    });

    it('board note', () => {
        const clean = { clean: true, flags: [] };
        const flagged = tsCheck([day('2026-12-07', 420)]);
        expect(boardNote({ waitingForYou: true, check: clean })).toBe('Clean');
        expect(boardNote({ waitingForYou: true, check: flagged })).toBe('1h short');
        expect(boardNote({ waitingForYou: false, check: clean, late: { left: 150, daysLate: 5 } })).toBe('2h 30m to log · 5 days late');
        expect(boardNote({ waitingForYou: false, check: clean, waitingWith: 'Priya Nair' })).toBe('With Priya Nair');
        expect(boardNote({ waitingForYou: false, check: clean })).toBeNull();
    });

    it('remind and nudge wording', () => {
        expect(remindText('Priya Nair', 'the week of 7–13 Dec', 150)).toBe('Priya Nair asked you to submit your timesheet for the week of 7–13 Dec (2h 30m still to log).');
        expect(nudgeText('Admin / HR', [{ name: 'Rohan Mehta', period: '7–13 Dec 2026' }])).toBe('Admin / HR asked you to review 1 timesheet: Rohan (7–13 Dec 2026).');
    });
});
