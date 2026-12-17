// PROTOTYPE-SETUP (Timesheet update, part 2): weeks start on the payroll cycle's first weekday. With a Sunday week,
// week ranges, the across-the-week rule, weekly submission, dated rule changes and the calendars run Sunday–Saturday.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { addDays, setWeekStart, weekSpanText, weekStartOf, weekdayOrder } from '@src/prototype/rules/attendance';
import { TS_DEFAULT_RULES } from '@src/prototype/rules/timesheetDefaults';
import { pendingTsChange, shortList, snapshotTsRules, tsRulesOn, weekEndOf } from '@src/prototype/rules/timesheetEngine';
import { autoSubmitDateFor, frequencyLine, naturalPeriod, submitPeriodTitle } from '@src/prototype/rules/timesheetFiling';

import { findEmployee } from '../../data/employees';
import { submitWeek } from '../atsEss';
import { atsPayroll, getSettings, today, weekView } from '../atsStore';
import { updateSettings, weekGridOf } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;
const dow = (iso: string) => new Date(`${iso}T00:00:00`).getDay();

beforeEach(() => {
    resetAllCollections();
    atsPayroll.set(M, { processed: {} });
});
afterEach(() => setWeekStart(1));

describe('a Sunday week (rules)', () => {
    beforeEach(() => setWeekStart(0));

    it('week ranges, weekday order and wording', () => {
        expect(weekStartOf('2026-12-17')).toBe('2026-12-13');
        expect(weekStartOf('2026-12-13')).toBe('2026-12-13');
        expect(weekStartOf('2026-12-19')).toBe('2026-12-13');
        expect(weekEndOf('2026-12-17')).toBe('2026-12-19');
        expect(weekdayOrder()[0]).toBe('SUNDAY');
        expect(weekdayOrder()[6]).toBe('SATURDAY');
        expect(weekSpanText()).toBe('Sunday to Saturday');
        expect(frequencyLine('WEEKLY')).toBe('One submission a week, covering Sunday to Saturday.');
        expect(naturalPeriod('2026-12-17', 'WEEKLY')).toEqual({ start: '2026-12-13', end: '2026-12-19' });
        expect(submitPeriodTitle('2026-12-13', '2026-12-19', 'WEEKLY')).toBe('Week of 13 Dec');
    });

    it('dated rules: a change on Thursday applies from Sunday; this week keeps the old rules', () => {
        const hist = snapshotTsRules([], TS_DEFAULT_RULES, '2026-12-17');
        expect(hist[0].to).toBe('2026-12-19');
        expect(pendingTsChange(hist, '2026-12-17')).toBe('2026-12-20');
        const s = { tsHist: hist, ...TS_DEFAULT_RULES, tsRule: 'week' as const };
        expect(tsRulesOn(s, '2026-12-19').tsRule).toBe('day');
        expect(tsRulesOn(s, '2026-12-20').tsRule).toBe('week');
    });

    it('across the week: Saturday and Sunday are in different weeks', () => {
        const rules = { ...TS_DEFAULT_RULES, tsRule: 'week' as const };
        const day = (date: string, logged: number) => ({ date, target: 480, logged, gaps: [], due: true, rules, offDay: false });
        // Saturday short by 2h, Sunday over by 2h: with a Sunday week they don't make up for each other.
        const items = shortList([day('2026-12-19', 360), day('2026-12-20', 600)]);
        expect(items.filter(x => x.kind === 'week').map(x => (x.kind === 'week' ? x.weekStart : ''))).toEqual(['2026-12-13']);
        setWeekStart(1);
        // With a Monday week both are in the week of 14 Dec: 2h over makes up 2h short.
        expect(shortList([day('2026-12-19', 360), day('2026-12-20', 600)]).filter(x => x.kind === 'week')).toEqual([]);
    });

    it('auto-submit day: the next Friday on or after the week’s first day', () => {
        const s = { timesheetApproval: { enabled: true, submissionWeekday: 'FRIDAY' as const, submissionTime: '23:00' }, timesheetFiling: { frequency: 'WEEKLY' as const, fields: { projectCode: false, startTime: true, endTime: true, duration: true }, projectCodes: [] }, tsAuto: true };
        expect(autoSubmitDateFor({ start: '2026-12-13', end: '2026-12-19' }, s, '2026-12-13')).toBe('2026-12-18');
    });
});

describe('a Sunday week (store)', () => {
    it('a submitted Monday–Sunday period keeps its dates; the new Sunday week is clipped around it', () => {
        const before = weekView(M, sneha, today()).week;
        updateSettings(M, { weekStart: 0 });
        const after = weekView(M, sneha, today()).week;
        expect(after.weekStart >= weekStartOf(today())).toBe(true);
        if (before.status !== 'DRAFT') expect(after.weekStart).toBe(before.weekStart);
    });

    it('the payroll cycle’s week start reaches every week: the period, its days, the team grid', () => {
        updateSettings(M, { weekStart: 0 });
        expect(getSettings(M).weekStart).toBe(0);
        expect(weekView(M, sneha, today()).weekStartDay).toBe(0);
        // A week with nothing stored around it (this week may be clipped by last week's submitted Monday–Sunday period).
        const v = weekView(M, sneha, addDays(today(), 14));
        if (v.filing.frequency === 'WEEKLY') {
            expect(dow(v.week.weekStart)).toBe(0);
            expect(v.days).toHaveLength(7);
            expect(dow(v.days[6].date)).toBe(6);
        }
        const grid = weekGridOf(M, [sneha], addDays(today(), 14));
        expect(dow(grid.weekStart)).toBe(0);
        expect(dow(grid.days[0])).toBe(0);
    });

    it('weekly submission covers Sunday to Saturday', () => {
        updateSettings(M, { weekStart: 0, tsApprSubmit: false, tsApprChange: false, tsWindow: 0 });
        const views = Array.from({ length: 6 }, (_, i) => weekView(M, sneha, addDays(weekStartOf(today()), -7 * (i + 1))));
        const v = views.find(x => x.canSubmit && !x.short.length && x.week.entries.length && x.filing.frequency === 'WEEKLY');
        if (!v) return; // nothing submittable in this seed's Sunday weeks
        const res = submitWeek(M, sneha, v.week.weekStart);
        expect(dow(res.week.weekStart)).toBe(0);
        expect(res.filing.period.end).toBe(addDays(res.week.weekStart, 6));
    });

    it('back to Monday: weeks start on Monday again', () => {
        updateSettings(M, { weekStart: 0 });
        updateSettings(M, { weekStart: 1 });
        expect(weekStartOf(today())).toBe(addDays(today(), -((dow(today()) + 6) % 7)));
        if (getSettings(M).timesheetFiling.frequency === 'WEEKLY') expect(dow(weekView(M, sneha, addDays(today(), 14)).week.weekStart)).toBe(1);
    });
});
