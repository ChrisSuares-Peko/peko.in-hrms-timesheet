// PROTOTYPE-SETUP (Timesheet module): the timesheet engine — dated rules and the settings migration (step 2); day
// targets, logged time, gaps and short / over are added with the engine (step 4).
import { describe, expect, it } from 'vitest';

import type { AtsSettings } from '@src/domains/attendanceTimesheet/types';

import { DEFAULT_SETTINGS } from '../attendance';
import { settingTab, settingsChanges } from '../attendanceSettings';
import { TS_DEFAULT_RULES } from '../timesheetDefaults';
import {
    breaksLine,
    filingFieldsOf,
    pendingTsChange,
    snapshotTsRules,
    timesheetSettingsOf,
    tsExampleLine,
    tsRulesFrom,
    tsRulesOf,
    tsRulesOn,
    weekEndOf,
} from '../timesheetEngine';

// Wednesday 16 Dec 2026; its week runs Mon 14 – Sun 20 Dec.
const WED = '2026-12-16';

describe('dated timesheet rules', () => {
    it('a change this week applies from next Monday; this week keeps the old rules', () => {
        const before = tsRulesOf(DEFAULT_SETTINGS);
        const hist = snapshotTsRules([], before, WED);
        expect(hist).toEqual([{ to: '2026-12-20', at: WED, rules: before }]);
        const s = { ...DEFAULT_SETTINGS, tsEntry: 'hours' as const, tsHist: hist };
        // Monday of this week, today, and Sunday: still start and end times.
        ['2026-12-14', WED, '2026-12-20'].forEach(d => expect(tsRulesOn(s, d).tsEntry).toBe('time'));
        // From next Monday: hours only.
        expect(tsRulesOn(s, '2026-12-21').tsEntry).toBe('hours');
        expect(pendingTsChange(hist, WED)).toBe('2026-12-21');
        expect(pendingTsChange(hist, '2026-12-21')).toBeNull();
    });

    it('a second change in the same week keeps the first snapshot; earlier weeks keep their own rules', () => {
        const first = snapshotTsRules([], TS_DEFAULT_RULES, WED);
        const second = snapshotTsRules(first, { ...TS_DEFAULT_RULES, tsEntry: 'hours' }, '2026-12-18');
        expect(second).toBe(first);
        // Two weeks of changes: week 1 (to 20 Dec) day rule, week 2 (to 27 Dec) week rule, now overlaps on.
        const hist = [
            { to: '2026-12-20', at: WED, rules: { ...TS_DEFAULT_RULES, tsRule: 'day' as const } },
            { to: '2026-12-27', at: '2026-12-22', rules: { ...TS_DEFAULT_RULES, tsRule: 'week' as const } },
        ];
        const s = { ...DEFAULT_SETTINGS, tsRule: 'week' as const, tsOverlap: true, tsHist: hist };
        expect(tsRulesOn(s, '2026-12-15')).toMatchObject({ tsRule: 'day', tsOverlap: false });
        expect(tsRulesOn(s, '2026-12-23')).toMatchObject({ tsRule: 'week', tsOverlap: false });
        expect(tsRulesOn(s, '2026-12-28')).toMatchObject({ tsRule: 'week', tsOverlap: true });
    });

    it('the week ends on Sunday, also across a year end', () => {
        expect(weekEndOf('2026-12-31')).toBe('2027-01-03');
        expect(weekEndOf('2026-12-20')).toBe('2026-12-20');
    });

    it('invalid values keep the defaults', () => {
        expect(tsRulesFrom({ tsEntry: 'x', tsFixedMin: -5, breakMinutes: 999, tsRule: 'month' } as never)).toEqual(TS_DEFAULT_RULES);
    });
});

describe('settings migration', () => {
    it('older settings: the entry fields become how time is logged; the code list becomes projects', () => {
        const old = {
            timesheetFiling: { frequency: 'WEEKLY', fields: { projectCode: true, startTime: false, endTime: false, duration: true }, projectCodes: ['PAY-101', 'XYZ-9'] },
        } as unknown as Partial<AtsSettings>;
        const ts = timesheetSettingsOf(old);
        expect(ts).toMatchObject({ tsEntry: 'hours', projectsOn: true, projReq: 'required', subOn: false, breaksOn: true, tsHist: [] });
        expect(ts.projects.find(p => p.code === 'PAY-101')).toMatchObject({ name: 'Payments', archived: false });
        expect(ts.projects.find(p => p.code === 'XYZ-9')).toMatchObject({ name: 'XYZ-9' });
        expect(ts.projects.find(p => p.code === '12301')?.subs).toHaveLength(6);
        expect(ts.nonProj.map(x => x.code)).toEqual(['BREAK', 'ADMIN', 'TRAINING']);
    });

    it('saved projects are kept as they are (codes upper-case, repeats dropped); BREAK always stays', () => {
        const ts = timesheetSettingsOf({
            projects: [
                { code: 'abc', name: 'A', archived: true, subs: [{ code: '01', name: 'x' }, { code: '01', name: 'y' }] },
                { code: 'ABC', name: 'dup', archived: false, subs: [] },
            ],
            nonProj: [{ code: 'meet', name: 'Meetings' }],
        } as unknown as Partial<AtsSettings>);
        expect(ts.projects).toEqual([{ code: 'ABC', name: 'A', archived: true, subs: [{ code: '01', name: 'x' }] }]);
        expect(ts.nonProj.map(x => x.code)).toEqual(['BREAK', 'MEET']);
    });

    it('the derived entry fields follow the current rules', () => {
        expect(filingFieldsOf({ tsEntry: 'time', projectsOn: true, projReq: 'optional' })).toEqual({ projectCode: false, startTime: true, endTime: true, duration: true });
        expect(filingFieldsOf({ tsEntry: 'hours', projectsOn: true, projReq: 'required' })).toEqual({ projectCode: true, startTime: false, endTime: false, duration: true });
    });
});

describe('settings wording and the change log', () => {
    it('example line', () => {
        expect(tsExampleLine(TS_DEFAULT_RULES, true)).toBe('Checked in 9:00 AM, out 6:00 PM → 9h to log a day. Short: can’t submit. Over: goes towards overtime.');
        expect(tsExampleLine({ ...TS_DEFAULT_RULES, lunchIncl: false, tsRule: 'week' }, true)).toContain('→ 8h to log a day, checked across the week.');
        expect(tsExampleLine({ ...TS_DEFAULT_RULES, tsHrsFrom: 'fixed', tsFixedMin: 480 }, false)).toContain('Fixed 8h a day → 8h');
    });

    it('breaks line per mode', () => {
        expect(breaksLine(true, 'both')).toContain('added to the timesheet automatically');
        expect(breaksLine(true, 'timesheet')).toContain('Break code');
        expect(breaksLine(false, 'timesheet')).toContain('can still log a break');
        expect(breaksLine(false, 'attendance')).toContain('Breaks aren’t recorded');
    });

    it('new settings have readable names and values; Breaks shows in both tabs', () => {
        const log = settingsChanges(
            { tsEntry: 'time', tsRule: 'day', lunchIncl: true, tsFixedMin: 540, projReq: 'required', breaksOn: true },
            { tsEntry: 'hours', tsRule: 'week', lunchIncl: false, tsFixedMin: 480, projReq: 'optional', breaksOn: false },
            { at: '2026-12-16T10:00:00Z', by: 'Admin / HR', names: { person: String, leaveType: String } }
        );
        const by = Object.fromEntries(log.map(e => [e.key, e]));
        expect(by.tsEntry).toMatchObject({ label: 'Each timesheet entry has', before: 'Start and end time', after: 'Hours only', tab: 'ts' });
        expect(by.tsRule).toMatchObject({ before: 'Every day', after: 'Across the week' });
        expect(by.lunchIncl).toMatchObject({ label: 'Lunch break', before: 'Included in the shift', after: 'Not included' });
        expect(by.tsFixedMin).toMatchObject({ before: '9 h', after: '8 h' });
        expect(by.projReq).toMatchObject({ before: 'Required', after: 'Optional' });
        expect(by.breaksOn).toMatchObject({ label: 'Employees record their breaks', tab: 'breaks' });
        expect(settingTab('projects')).toBe('proj');
    });
});
