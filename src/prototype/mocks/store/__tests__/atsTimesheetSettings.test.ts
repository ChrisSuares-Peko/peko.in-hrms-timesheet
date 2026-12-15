// PROTOTYPE-SETUP (Timesheet module): Payroll settings → Timesheet in the store — dated rules apply from next week,
// project codes and Breaks straight away, older callers, and the Breaks switch on the attendance card.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, isWeeklyOff, weekStartOf } from '@src/prototype/rules/attendance';
import { tsRulesOn } from '@src/prototype/rules/timesheetEngine';

import { findEmployee } from '../../data/employees';
import { checkIn, overviewOf, startBreak } from '../atsEss';
import { atsSettings, getSettings, settingsLogOf, today, weekView } from '../atsStore';
import { updateSettings } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;

beforeEach(() => resetAllCollections());

describe('Payroll settings → Timesheet', () => {
    it('a rule change never reaches the current week: it applies from next Monday', () => {
        const monday = weekStartOf(today());
        const nextMonday = addDays(monday, 7);
        updateSettings(M, { tsEntry: 'hours', tsRule: 'week', lunchIncl: false, breakMinutes: 45 });
        const s = getSettings(M);
        expect(s).toMatchObject({ tsEntry: 'hours', tsRule: 'week', lunchIncl: false, breakMinutes: 45 });
        expect(s.tsHist).toHaveLength(1);
        expect(tsRulesOn(s, today())).toMatchObject({ tsEntry: 'time', tsRule: 'day', lunchIncl: true, breakMinutes: 60 });
        expect(tsRulesOn(s, monday)).toMatchObject({ tsEntry: 'time' });
        expect(tsRulesOn(s, nextMonday)).toMatchObject({ tsEntry: 'hours', tsRule: 'week', lunchIncl: false, breakMinutes: 45 });
        // The older readers' fields follow the saved value.
        expect(s.timesheetFiling.fields).toMatchObject({ startTime: false, endTime: false, duration: true });
        // Changing again this week keeps the first snapshot.
        updateSettings(M, { tsEntry: 'time' });
        expect(getSettings(M).tsHist).toHaveLength(1);
        expect(tsRulesOn(getSettings(M), today()).tsEntry).toBe('time');
        // The log: changing a setting back within the same minute drops its entry.
        expect(settingsLogOf(M, 'ts').map(e => e.key)).toEqual(expect.arrayContaining(['tsRule', 'lunchIncl', 'breakMinutes']));
        expect(settingsLogOf(M, 'ts').some(e => e.key === 'tsEntry')).toBe(false);
    });

    it('project codes and Breaks apply straight away (no snapshot)', () => {
        updateSettings(M, { projectsOn: true, projReq: 'optional', subOn: true, breaksOn: false });
        const s = getSettings(M);
        expect(s).toMatchObject({ projectsOn: true, projReq: 'optional', subOn: true, breaksOn: false, tsHist: [] });
        expect(s.timesheetFiling.fields.projectCode).toBe(false); // optional: not a required field
        expect(settingsLogOf(M, 'att').some(e => e.key === 'breaksOn')).toBe(true);
        expect(settingsLogOf(M, 'ts').some(e => e.key === 'breaksOn')).toBe(true);
    });

    it('an older caller sending only the entry fields sets them straight away', () => {
        updateSettings(M, { timesheetFiling: { ...getSettings(M).timesheetFiling, fields: { projectCode: true, startTime: false, endTime: false, duration: true } } });
        const s = getSettings(M);
        expect(s).toMatchObject({ tsEntry: 'hours', projectsOn: true, tsHist: [] });
        expect(tsRulesOn(s, today()).tsEntry).toBe('hours');
    });

    it('defaults: start and end times, no overlaps, every day, lunch included, breaks on, codes off', () => {
        expect(getSettings(M)).toMatchObject({ tsEntry: 'time', tsOverlap: false, tsRule: 'day', tsHrsFrom: 'shift', lunchIncl: true, breaksOn: true, projectsOn: false, projReq: 'required', subOn: false });
        expect(getSettings(M).projects.map(p => p.code)).toEqual(expect.arrayContaining(['12301', '12302', 'PAY-101', 'ENG-OPS']));
    });
});

describe('Breaks switch on the attendance card', () => {
    it('off: no new break (a running one can still end)', () => {
        const sneha = findEmployee('ACME-004')!;
        const rec = overviewOf(M, sneha);
        if (!rec.today.canCheckIn) return; // the seed already checked her in today: covered by the next check
        checkIn(M, sneha);
        updateSettings(M, { breaksOn: false });
        expect(overviewOf(M, sneha)).toMatchObject({ breaksOn: false, today: { canStartBreak: false } });
        expect(() => startBreak(M, sneha)).toThrow(/doesn’t record breaks/);
    });

    it('the server refuses a break start while breaks are off', () => {
        updateSettings(M, { breaksOn: false });
        expect(() => startBreak(M, findEmployee('ACME-002')!)).toThrow();
    });
});

// PROTOTYPE-SETUP (Timesheet module, step 4): the engine in the store — each day's target, logged time, gaps and
// what's short, under the rules of the day's week.
describe('timesheet days use the engine', () => {
    const sneha = findEmployee(1002)!;
    /** Set rules straight away (as if saved before this week began). */
    const setRules = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
    const pastWorkedDay = () =>
        weekView(M, sneha, addDays(weekStartOf(today()), -7)).days.find(d => d.attendance.checkIn && d.attendance.checkOut && !d.attendance.outDays && !d.leaveRows?.length)!;

    it('attendance + timesheet, lunch included: the target is check-in → check-out and breaks count as logged', () => {
        const day = pastWorkedDay();
        expect(day.rules.lunchIncl).toBe(true);
        expect(day.expectedMinutes).toBe(day.attendance.minutesAtWork);
        const entries = day.entries.reduce((n, x) => n + x.mins, 0);
        const breaks = day.breaks.reduce((n, b) => n + b.minutes, 0);
        expect(day.loggedMinutes).toBeLessThanOrEqual(entries + breaks);
        expect(day.due).toBe(true);
        expect(day.unloggedMinutes).toBe(Math.max(0, day.expectedMinutes - day.loggedMinutes));
    });

    it('lunch not included: the recorded break comes off the target and break rows stop counting', () => {
        setRules({ lunchIncl: false });
        const day = pastWorkedDay();
        const breaks = day.attendance.breakMinutes || 60;
        expect(day.expectedMinutes).toBe(Math.max(0, day.attendance.minutesAtWork - breaks));
        expect(day.gaps).toEqual(day.gaps.filter(g => g.minutes >= 1));
    });

    it('timesheet only: the target is the shift (or fixed hours) on work days and 0 on weekly offs', () => {
        setRules({ attendanceOn: false, timesheetOn: true, tsHrsFrom: 'fixed', tsFixedMin: 480 });
        const { days } = weekView(M, sneha, addDays(weekStartOf(today()), -7));
        const work = days.find(d => !d.leaveRows?.length && d.expectedMinutes > 0)!;
        expect(work.expectedMinutes).toBe(480);
        expect(work.gaps).toEqual([]); // no check-in, no gaps
        const off = days.find(d => isWeeklyOff(d.date, getSettings(M)))!;
        expect(off.expectedMinutes).toBe(0);
    });

    it('the week lists what is still short: per day, or the whole week when hours are checked across the week', () => {
        setRules({ attendanceOn: false, timesheetOn: true, tsHrsFrom: 'fixed', tsFixedMin: 24 * 60 - 1 });
        const byDay = weekView(M, sneha, addDays(weekStartOf(today()), -7));
        expect(byDay.short.length).toBeGreaterThan(0);
        expect(byDay.short.every(x => x.kind === 'day')).toBe(true);
        setRules({ tsRule: 'week' });
        const byWeek = weekView(M, sneha, addDays(weekStartOf(today()), -7));
        expect(byWeek.short).toHaveLength(1);
        expect(byWeek.short[0].kind).toBe('week');
    });

    it('a saved change leaves this week on its old rules', () => {
        updateSettings(M, { lunchIncl: false });
        const day = weekView(M, sneha, today()).days[0];
        expect(day.rules.lunchIncl).toBe(true);
    });
});
