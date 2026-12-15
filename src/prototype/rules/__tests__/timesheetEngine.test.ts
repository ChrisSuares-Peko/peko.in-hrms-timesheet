// PROTOTYPE-SETUP (Timesheet module): the timesheet engine — dated rules and the settings migration (step 2); day
// targets, logged time, gaps and short / over are added with the engine (step 4).
import { describe, expect, it } from 'vitest';

import type { AtsSettings, ShortItem } from '@src/domains/attendanceTimesheet/types';

import { DEFAULT_SETTINGS } from '../attendance';
import { settingTab, settingsChanges } from '../attendanceSettings';
import { TS_DEFAULT_RULES } from '../timesheetDefaults';
import {
    type TsDayCheck,
    type TsRow,
    breaksLine,
    dayGaps,
    dayTarget,
    gapChip,
    isDue,
    loggedMins,
    shortLine,
    shortList,
    shortMinutes,
    shortText,
    tsOvertimeMins,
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
import { type PeriodReview, submissionPrompt } from '../timesheetFiling';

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

// ---- the engine ----------------------------------------------------------------------------------------------------

const R = TS_DEFAULT_RULES;
const t = (start: string, end: string, extra: Partial<TsRow> = {}): TsRow => ({ start, end, mins: 0, ...extra });
const h = (mins: number, extra: Partial<TsRow> = {}): TsRow => ({ start: null, end: null, mins, ...extra });
const ATT = { checkIn: '09:00', checkOut: '18:00', minutesAtWork: 540, missing: false, breakMinutes: 0 };
const DAY = { shiftMin: 540, weeklyOff: false, holiday: false, leave: null } as const;

describe('logged time', () => {
    it('start / end: overlaps count once (9–12 + 11:30–5 = 8h)', () => {
        expect(loggedMins([t('09:00', '12:00'), t('11:30', '17:00')], R)).toBe(480);
        expect(loggedMins([t('09:00', '12:00'), t('13:00', '14:00')], R)).toBe(240);
        // Next-day times: 10 PM – 2 AM.
        expect(loggedMins([t('22:00', '02:00', { endNext: true })], R)).toBe(240);
    });

    it('hours only: totals by hours', () => {
        expect(loggedMins([h(180), h(90), h(60)], R)).toBe(330);
    });

    it('break rows count only when lunch is included', () => {
        const rows = [t('09:00', '13:00'), t('13:00', '14:00', { isBreak: true }), t('14:00', '18:00')];
        expect(loggedMins(rows, { lunchIncl: true })).toBe(540);
        expect(loggedMins(rows, { lunchIncl: false })).toBe(480);
        // Hours-only break rows ("Break · 1h").
        expect(loggedMins([h(240), h(60, { isBreak: true }), h(240)], { lunchIncl: false })).toBe(480);
    });
});

describe('day target', () => {
    it('timesheet only: the shift, or the fixed hours; weekly off 0', () => {
        expect(dayTarget({ mode: 'timesheet', rules: R, ...DAY, att: null })).toBe(540);
        expect(dayTarget({ mode: 'timesheet', rules: { ...R, tsHrsFrom: 'fixed', tsFixedMin: 480 }, ...DAY, att: null })).toBe(480);
        expect(dayTarget({ mode: 'timesheet', rules: R, ...DAY, weeklyOff: true, att: null })).toBe(0);
    });

    it('lunch not included: the break minutes come off (or the recorded breaks, with attendance)', () => {
        const out = { ...R, lunchIncl: false, breakMinutes: 60 };
        expect(dayTarget({ mode: 'timesheet', rules: out, ...DAY, att: null })).toBe(480);
        expect(dayTarget({ mode: 'both', rules: out, ...DAY, att: ATT })).toBe(480);
        expect(dayTarget({ mode: 'both', rules: out, ...DAY, att: { ...ATT, breakMinutes: 45 } })).toBe(495);
        expect(dayTarget({ mode: 'both', rules: R, ...DAY, att: { ...ATT, breakMinutes: 45 } })).toBe(540);
    });

    it('attendance + timesheet: check-in to check-out; no check-in 0; worked weekly off counts', () => {
        expect(dayTarget({ mode: 'both', rules: R, ...DAY, att: { ...ATT, checkOut: '17:00', minutesAtWork: 480 } })).toBe(480);
        expect(dayTarget({ mode: 'both', rules: R, ...DAY, att: null })).toBe(0);
        expect(dayTarget({ mode: 'both', rules: R, ...DAY, weeklyOff: true, att: { ...ATT, minutesAtWork: 240 } })).toBe(240);
    });

    it('missing check-out uses the shift until it’s fixed', () => {
        expect(dayTarget({ mode: 'both', rules: R, ...DAY, att: { ...ATT, checkOut: null, minutesAtWork: 0, missing: true } })).toBe(540);
    });

    it('half-day leave adds half a shift; full-day leave and weekday holidays are the shift', () => {
        expect(dayTarget({ mode: 'both', rules: R, ...DAY, leave: 'half', att: { ...ATT, checkOut: '13:30', minutesAtWork: 270 } })).toBe(540);
        expect(dayTarget({ mode: 'both', rules: R, ...DAY, leave: 'full', att: null })).toBe(540);
        expect(dayTarget({ mode: 'timesheet', rules: R, ...DAY, holiday: true, att: null })).toBe(540);
        expect(dayTarget({ mode: 'attendance', rules: R, ...DAY, att: ATT })).toBe(0);
    });
});

describe('gaps (attendance + timesheet, start and end times)', () => {
    const W = { from: 9 * 60, to: 18 * 60 };
    it('first task late, last task early, a gap mid-day', () => {
        const gaps = dayGaps({ mode: 'both', rules: R, window: W, rows: [t('09:30', '12:00'), t('12:30', '17:50')] });
        expect(gaps.map(g => g.text)).toEqual(['9:00–9:30 AM (30m)', '12:00–12:30 PM (30m)', '5:50–6:00 PM (10m)']);
        expect(gapChip(gaps)).toBe('Not logged: 9:00–9:30 AM (30m) +2');
    });
    it('breaks and leave rows cover time; overlapping entries are fine', () => {
        expect(dayGaps({ mode: 'both', rules: R, window: W, rows: [t('09:00', '13:00'), t('13:00', '14:00', { isBreak: true }), t('12:00', '18:00')] })).toEqual([]);
    });
    it('none with hours only, in timesheet only, or before check-out', () => {
        expect(dayGaps({ mode: 'both', rules: { tsEntry: 'hours' }, window: W, rows: [] })).toEqual([]);
        expect(dayGaps({ mode: 'timesheet', rules: R, window: W, rows: [] })).toEqual([]);
        expect(dayGaps({ mode: 'both', rules: R, window: null, rows: [] })).toEqual([]);
    });
    it('crosses AM / PM in its text', () => {
        expect(dayGaps({ mode: 'both', rules: R, window: { from: 690, to: 735 }, rows: [] })[0].text).toBe('11:30 AM–12:15 PM (45m)');
    });
});

describe('short and over', () => {
    const d = (date: string, target: number, logged: number, extra: Partial<TsDayCheck> = {}): TsDayCheck => ({ date, target, logged, gaps: [], due: true, rule: 'day', ...extra });

    it('every day: each short day (or a day with gaps); over is fine; days not due are skipped', () => {
        const items = shortList([d('2026-12-14', 540, 540), d('2026-12-15', 540, 480), d('2026-12-16', 540, 600), d('2026-12-17', 540, 0, { due: false })]);
        expect(items).toEqual([{ kind: 'day', date: '2026-12-15', target: 540, logged: 480, gap: 60, gaps: [] }]);
        expect(shortText(items[0])).toBe('1h not logged');
        const gap = { from: 540, to: 570, minutes: 30, text: '9:00–9:30 AM (30m)' };
        expect(shortList([d('2026-12-14', 540, 600, { gaps: [gap] })])[0]).toMatchObject({ gap: 0, gaps: [gap] });
        expect(shortText(shortList([d('2026-12-14', 540, 600, { gaps: [gap] })])[0])).toBe('Gaps in the day');
    });

    it('across the week: a short day made up on another day is fine; a short week lists its short days', () => {
        const week = (mon: number, tue: number) => [d('2026-12-14', 540, mon, { rule: 'week' }), d('2026-12-15', 540, tue, { rule: 'week' })];
        expect(shortList(week(480, 600))).toEqual([]);
        const items = shortList(week(480, 540));
        expect(items).toEqual([{ kind: 'week', weekStart: '2026-12-14', target: 1080, logged: 1020, gap: 60, days: [{ date: '2026-12-14', target: 540, logged: 480, gap: 60 }] }]);
        expect(shortText(items[0])).toBe('1h short this week (17h of 18h)');
        expect(shortMinutes(items)).toBe(60);
    });

    it('days due: past days, today once checked out, or every day in timesheet only', () => {
        const T = '2026-12-16';
        expect(isDue({ date: '2026-12-15', today: T, mode: 'both', checkedOut: false, employed: true })).toBe(true);
        expect(isDue({ date: T, today: T, mode: 'both', checkedOut: false, employed: true })).toBe(false);
        expect(isDue({ date: T, today: T, mode: 'both', checkedOut: true, employed: true })).toBe(true);
        expect(isDue({ date: T, today: T, mode: 'timesheet', checkedOut: false, employed: true })).toBe(true);
        expect(isDue({ date: '2026-12-17', today: T, mode: 'timesheet', checkedOut: false, employed: true })).toBe(false);
        expect(isDue({ date: '2026-12-15', today: T, mode: 'both', checkedOut: true, employed: false })).toBe(false);
    });

    it('overtime (timesheet only): logged over the target, without leave rows or BREAK entries when lunch isn’t included', () => {
        const rows = [t('09:00', '13:00'), t('13:00', '14:00', { projectCode: 'BREAK' }), t('14:00', '19:30'), t('09:00', '13:00', { isLeave: true })];
        expect(tsOvertimeMins({ rows, rules: { lunchIncl: true }, target: 540, weeklyOff: false })).toBe(90);
        expect(tsOvertimeMins({ rows, rules: { lunchIncl: false }, target: 480, weeklyOff: false })).toBe(90);
        expect(tsOvertimeMins({ rows: [h(240)], rules: R, target: 0, weeklyOff: true })).toBe(240);
    });
});

// PROTOTYPE-SETUP (Timesheet module, step 6): the submission prompt with what's short.
describe('submitting: time not logged blocks', () => {
    const review = (extra: Partial<PeriodReview> = {}): PeriodReview => ({ issues: [], overlaps: [], gaps: [], timelineChecks: true, skipped: [], unlogged: [], ...extra });
    const dayShort: ShortItem = { kind: 'day', date: '2026-12-14', target: 540, logged: 510, gap: 30, gaps: [] };
    it('short → "short" (blocking); missing details still come first', () => {
        expect(submissionPrompt(review({ short: [dayShort] }), 'manual')).toBe('short');
        expect(submissionPrompt(review({ short: [dayShort], issues: [{ entryId: 'a', date: '2026-12-14', message: 'x' }] }), 'manual')).toBe('issues');
    });
    it('nothing short → no prompt: overlaps, gaps and unlogged time no longer ask to be acknowledged', () => {
        const noisy = review({ short: [], overlaps: [{ a: 'a', b: 'b', date: '2026-12-14', from: 600, to: 630 }], unlogged: [{ date: '2026-12-14', minutes: 30 }] });
        expect(submissionPrompt(noisy, 'manual')).toBeNull();
        // Older callers (no short list) keep the warnings.
        expect(submissionPrompt({ ...noisy, short: undefined }, 'manual')).toBe('overlaps');
    });
    it('automatic submission never prompts', () => {
        expect(submissionPrompt(review({ short: [dayShort] }), 'auto')).toBeNull();
    });
    it('the week card line', () => {
        expect(shortLine([dayShort], 'week')).toBe('30m not logged yet. A week can’t be submitted until its hours are logged.');
        expect(shortText(dayShort)).toBe('30m not logged');
    });
});
