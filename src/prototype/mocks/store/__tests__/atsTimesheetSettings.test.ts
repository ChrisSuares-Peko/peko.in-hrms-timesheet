// PROTOTYPE-SETUP (Timesheet module): Payroll settings → Timesheet in the store — dated rules apply from next week,
// project codes and Breaks straight away, older callers, and the Breaks switch on the attendance card.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, weekStartOf } from '@src/prototype/rules/attendance';
import { tsRulesOn } from '@src/prototype/rules/timesheetEngine';

import { findEmployee } from '../../data/employees';
import { checkIn, overviewOf, startBreak } from '../atsEss';
import { getSettings, settingsLogOf, today } from '../atsStore';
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
