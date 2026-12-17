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
    APPROVAL_LEVEL_TEXT,
    approvalLevel,
    approvalSwitchesOf,
    dayGaps,
    dayTag,
    dayTarget,
    hoursRuleLine,
    missingMinutes,
    needsApproval,
    periodProgress,
    weekTarget,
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
    it('"In short:" line for each hours-to-log rule', () => {
        const R0 = TS_DEFAULT_RULES;
        expect(hoursRuleLine(R0, true)).toBe('Every working day needs each day’s check-in to check-out logged. Short: can’t submit. Over: goes towards overtime.');
        expect(hoursRuleLine({ ...R0, lunchIncl: false }, false)).toBe(
            'Every working day needs the shift (9h for 9:00 AM – 6:00 PM), minus a 1h lunch logged. Short: can’t submit. Over: goes towards overtime.'
        );
        expect(hoursRuleLine({ ...R0, tsRule: 'week', tsHrsFrom: 'fixed', tsFixedMin: 540 }, false)).toBe(
            'Each week needs 9h × the working days (45h for a 5-day week). A short day can be made up on another day that week. Short: can’t submit. Over: goes towards overtime.'
        );
        expect(hoursRuleLine({ ...R0, tsRule: 'week', tsWeekMode: 'total', tsWeekMin: 3480, tsDayMinOn: true, tsDayMinMin: 480 }, true)).toBe(
            'Each week needs 58h in total. Every working day needs at least 8h. Short: can’t submit. Over: goes towards overtime.'
        );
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
        expect(by.lunchIncl).toMatchObject({ label: 'Lunch break', before: 'Included in the hours', after: 'Not included' });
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
    const WK = { ...R, tsRule: 'week' as const };
    const d = (date: string, target: number, logged: number, extra: Partial<TsDayCheck> = {}): TsDayCheck => ({ date, target, logged, gaps: [], due: true, rules: R, ...extra });

    it('every day: each short day (or a day with gaps); over is fine; days not due are skipped', () => {
        const items = shortList([d('2026-12-14', 540, 540), d('2026-12-15', 540, 480), d('2026-12-16', 540, 600), d('2026-12-17', 540, 0, { due: false })]);
        expect(items).toEqual([{ kind: 'day', date: '2026-12-15', target: 540, logged: 480, gap: 60, gaps: [] }]);
        expect(shortText(items[0])).toBe('1h not logged');
        const gap = { from: 540, to: 570, minutes: 30, text: '9:00–9:30 AM (30m)' };
        expect(shortList([d('2026-12-14', 540, 600, { gaps: [gap] })])[0]).toMatchObject({ gap: 0, gaps: [gap] });
        expect(shortText(shortList([d('2026-12-14', 540, 600, { gaps: [gap] })])[0])).toBe('Gaps in the day');
    });

    it('across the week: a short day made up on another day is fine; a short week lists its short days', () => {
        const week = (mon: number, tue: number) => [d('2026-12-14', 540, mon, { rules: WK }), d('2026-12-15', 540, tue, { rules: WK })];
        expect(shortList(week(480, 600))).toEqual([]);
        const items = shortList(week(480, 540));
        expect(items).toEqual([{ kind: 'week', weekStart: '2026-12-14', target: 1080, logged: 1020, gap: 60, days: [{ date: '2026-12-14', target: 540, logged: 480, gap: 60 }] }]);
        expect(shortText(items[0])).toBe('1h short in total (17h of 18h)');
        expect(shortMinutes(items)).toBe(60);
    });

    // PROTOTYPE-SETUP (Timesheet update): the week rule — hours a day × working days, a fixed weekly total, a minimum each day.
    const weekOf = (logged: number[], rules: TsDayCheck['rules'], target = 540) =>
        logged.map((l, i) => d(`2026-12-${14 + i}`, target, l, { rules }));

    it('week rule, hours a day × working days: 9h × 5 = 45h', () => {
        expect(weekTarget(weekOf([0, 0, 0, 0, 0], WK), WK)).toBe(2700);
        expect(shortList(weekOf([600, 600, 480, 480, 540], WK))).toEqual([]);
        expect(shortList(weekOf([600, 600, 480, 480, 500], WK))[0]).toMatchObject({ kind: 'week', target: 2700, logged: 2660, gap: 40 });
    });

    it('week rule, a fixed total: 58h — 57h is blocked, 58h passes; a weekly off isn’t a working day', () => {
        const T58 = { ...WK, tsWeekMode: 'total' as const, tsWeekMin: 3480 };
        const items = shortList(weekOf([720, 720, 660, 660, 660], T58));
        expect(items).toEqual([{ kind: 'week', weekStart: '2026-12-14', target: 3480, logged: 3420, gap: 60, days: [] }]);
        expect(shortText(items[0])).toBe('1h short in total (57h of 58h)');
        expect(shortList(weekOf([720, 720, 720, 660, 660], T58))).toEqual([]);
        // A weekend day worked adds to the logged total, not to the target.
        const withSat = [...weekOf([720, 720, 660, 660, 660], T58), d('2026-12-19', 0, 60, { rules: T58, offDay: true })];
        expect(shortList(withSat)).toEqual([]);
    });

    it('week rule, a part week or a single day gets 58 ÷ 5 per working day', () => {
        const T58 = { ...WK, tsWeekMode: 'total' as const, tsWeekMin: 3480 };
        expect(weekTarget([d('2026-12-14', 540, 0, { rules: T58 })], T58)).toBe(696);
        expect(shortList([d('2026-12-14', 540, 690, { rules: T58 })])[0]).toMatchObject({ kind: 'week', target: 696, gap: 6 });
        expect(weekTarget(weekOf([0, 0, 0], T58), T58)).toBe(2088);
    });

    it('week rule, minimum each day 8h: a 60h week with a 7h day is blocked', () => {
        const MIN = { ...WK, tsWeekMode: 'total' as const, tsWeekMin: 3480, tsDayMinOn: true, tsDayMinMin: 480 };
        const items = shortList(weekOf([780, 780, 780, 780, 420], MIN));
        expect(items).toEqual([{ kind: 'day', date: '2026-12-18', target: 480, logged: 420, gap: 60, gaps: [], min: true }]);
        expect(shortText(items[0])).toBe('1h below the 8h daily minimum');
        // Capped at the day's own target (a 4h day needs 4h, not 8h).
        expect(shortList([d('2026-12-14', 240, 240, { rules: { ...MIN, tsWeekMode: 'perday' } })])).toEqual([]);
        // Total and minimum both short: the total first; the least to log counts the shared hour once.
        const both = shortList(weekOf([720, 720, 660, 660, 420], MIN));
        expect(both.map(x => x.kind)).toEqual(['week', 'day']);
        expect(missingMinutes(both)).toBe(300);
        expect(missingMinutes(shortList(weekOf([720, 720, 720, 720, 420], MIN)))).toBe(180);
        expect(missingMinutes(shortList(weekOf([780, 780, 780, 720, 420], MIN)))).toBe(60);
        // Without the minimum, the short day is made up on the others.
        expect(shortList(weekOf([780, 780, 780, 780, 420], { ...MIN, tsDayMinOn: false }))).toEqual([]);
    });

    it('period progress ("Logged X of Y"): due days only; a fixed weekly total counts its share', () => {
        expect(periodProgress([d('2026-12-14', 540, 500), d('2026-12-15', 540, 540), d('2026-12-16', 540, 0, { due: false })])).toEqual({ days: 2, logged: 1040, target: 1080 });
        const T58 = { ...WK, tsWeekMode: 'total' as const, tsWeekMin: 3480 };
        // A month spanning two weeks: each week by its own share.
        expect(periodProgress([...weekOf([700, 700], T58), d('2026-12-21', 540, 700, { rules: T58 })]).target).toBe(3 * 696);
    });

    it('day cards: the tag by rule', () => {
        const base = { date: '2026-12-15', today: WED, target: 540, logged: 420, gaps: 0, rules: R };
        expect(dayTag(base)).toEqual({ text: '2h to log', tone: 'amber' });
        expect(dayTag({ ...base, logged: 540, gaps: 1 })).toEqual({ text: 'Gaps to fill', tone: 'amber' });
        expect(dayTag({ ...base, logged: 540 })).toEqual({ text: 'Done', tone: 'green' });
        expect(dayTag({ ...base, logged: 540, date: WED })).toEqual({ text: 'Today · done', tone: 'green' });
        const MIN = { ...WK, tsDayMinOn: true, tsDayMinMin: 480 };
        expect(dayTag({ ...base, rules: MIN })).toEqual({ text: '1h below minimum', tone: 'amber' });
        expect(dayTag({ ...base, rules: WK })).toEqual({ text: 'Logged', tone: 'green' });
        expect(dayTag({ ...base, rules: WK, logged: 0 })).toEqual({ text: 'Nothing logged', tone: 'muted' });
        expect(dayTag({ ...base, leaveLabel: 'Annual leave' }).text).toBe('Annual leave');
        expect(dayTag({ ...base, logged: 0, offDay: 'weekly-off' }).text).toBe('Weekly off');
        expect(dayTag({ ...base, date: '2026-12-17' }).text).toBe('Planned');
        expect(dayTag({ ...base, missingCheckOut: true })).toEqual({ text: 'Check-out missing', tone: 'red' });
        expect(dayTag({ ...base, date: WED, atWork: true })).toEqual({ text: 'Today', tone: 'blue' });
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

// PROTOTYPE-SETUP (Timesheet update): the two approval switches (one approval flow).
describe('approval switches', () => {
    const sw = (tsApprSubmit: boolean, tsApprChange: boolean) => ({ tsApprSubmit, tsApprChange });
    it('submit / change / both / none', () => {
        expect([sw(true, true), sw(true, false), sw(false, true), sw(false, false)].map(approvalLevel)).toEqual(['full', 'submit', 'change', 'none']);
        expect(APPROVAL_LEVEL_TEXT.submit).toBe('Partial · submissions only');
        // A new submission needs approval with "when submitted" on; a change with "for changes" on.
        expect(needsApproval(sw(true, false), false)).toBe(true);
        expect(needsApproval(sw(true, false), true)).toBe(false);
        expect(needsApproval(sw(false, true), false)).toBe(false);
        expect(needsApproval(sw(false, true), true)).toBe(true);
        expect(needsApproval(sw(false, false), false)).toBe(false);
        expect(needsApproval(sw(true, true), true)).toBe(true);
    });
    it('unset switches fall back to the old single approval switch (and auto-submit with it)', () => {
        expect(approvalSwitchesOf({ timesheetApproval: { enabled: false, submissionWeekday: 'FRIDAY', submissionTime: '23:00' } })).toEqual({
            tsApprSubmit: false,
            tsApprChange: false,
            tsAuto: false,
        });
        expect(approvalSwitchesOf({})).toEqual({ tsApprSubmit: true, tsApprChange: true, tsAuto: true });
        expect(approvalSwitchesOf({ tsApprSubmit: false, timesheetApproval: { enabled: true, submissionWeekday: 'FRIDAY', submissionTime: '23:00' } })).toMatchObject({
            tsApprSubmit: false,
            tsApprChange: true,
        });
    });
});
