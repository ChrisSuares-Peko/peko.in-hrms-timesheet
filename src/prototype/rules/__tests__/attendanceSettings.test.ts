// PROTOTYPE-SETUP (Attendance module: settings): switches, attendance off / on, rule history and the change log.
import { describe, expect, it } from 'vitest';

import type { AtsSettings, RuleSnapshot, SettingsLogEntry } from '@src/domains/attendanceTimesheet/types';

import { DEFAULT_SETTINGS } from '../attendance';
import {
    DEFAULT_ATT_DEDUCTIONS,
    addToOrder,
    addableToOrder,
    applyAttendanceOffJob,
    applyAttendanceSwitch,
    attTrackedOn,
    deductionsFrom,
    deductionsOf,
    locationsFrom,
    mergeLog,
    modeOf,
    moveInOrder,
    nextWorkingDay,
    pendingRuleChange,
    removeFromOrder,
    ruleSetOn,
    rulesOf,
    settingTab,
    settingsChanges,
    snapshotRules,
} from '../attendanceSettings';

const weekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00`).getDay());
const names = { person: (id: number) => `P${id}`, leaveType: (id: string) => id };

describe('switches', () => {
    it('Attendance + Timesheet make the mode; "Neither" is both off', () => {
        expect(modeOf(true, true)).toBe('both');
        expect(modeOf(true, false)).toBe('attendance');
        expect(modeOf(false, true)).toBe('timesheet');
        expect(modeOf(false, false)).toBe('none');
    });
});

describe('attendance off and on', () => {
    const on = { attendanceOn: true, attOffFrom: null, attOffRanges: [] };
    it('turning off takes effect from tomorrow; turning on again before then cancels it', () => {
        const off = applyAttendanceSwitch(on, false, '2026-12-07');
        expect(off).toEqual({ attendanceOn: true, attOffFrom: '2026-12-08', attOffRanges: [] });
        expect(applyAttendanceSwitch(off, true, '2026-12-07')).toEqual(on);
    });
    it('the job switches it off on the date and opens an off period; nothing before the date', () => {
        const off = applyAttendanceSwitch(on, false, '2026-12-07');
        expect(applyAttendanceOffJob(off, '2026-12-07')).toBeNull();
        expect(applyAttendanceOffJob(off, '2026-12-08')).toEqual({ attendanceOn: false, attOffFrom: null, attOffRanges: [{ from: '2026-12-08', to: null }] });
    });
    it('switching on starts tracking today: the off period closes yesterday, and those days are never tracked', () => {
        const wasOff = { attendanceOn: false, attOffFrom: null, attOffRanges: [{ from: '2026-12-08', to: null }] };
        const back = applyAttendanceSwitch(wasOff, true, '2026-12-14');
        expect(back.attOffRanges).toEqual([{ from: '2026-12-08', to: '2026-12-13' }]);
        expect(attTrackedOn(back, '2026-12-07')).toBe(true);
        expect(attTrackedOn(back, '2026-12-10')).toBe(false);
        expect(attTrackedOn(back, '2026-12-14')).toBe(true);
    });
    it('never on before: every earlier day is an off period', () => {
        const never = { attendanceOn: false, attOffFrom: null, attOffRanges: [] };
        expect(attTrackedOn(never, '2026-12-01')).toBe(false);
        const first = applyAttendanceSwitch(never, true, '2026-12-14');
        expect(attTrackedOn(first, '2026-12-01')).toBe(false);
        expect(attTrackedOn(first, '2026-12-14')).toBe(true);
    });
});

describe('rules from the next working day', () => {
    const base = { ...DEFAULT_SETTINGS, ruleHist: [] as RuleSnapshot[] };
    it('the next working day skips weekly offs', () => {
        expect(nextWorkingDay('2026-12-11', weekend)).toBe('2026-12-14'); // Fri → Mon
        expect(nextWorkingDay('2026-12-08', weekend)).toBe('2026-12-09');
    });
    it('a change on Friday keeps the old rules up to Sunday; Monday uses the new ones', () => {
        const hist = snapshotRules([], rulesOf(base), '2026-12-11', weekend);
        const changed: AtsSettings = { ...base, graceMinutes: 30, ruleHist: hist };
        expect(ruleSetOn(changed, '2026-12-10').graceMinutes).toBe(DEFAULT_SETTINGS.graceMinutes);
        expect(ruleSetOn(changed, '2026-12-13').graceMinutes).toBe(DEFAULT_SETTINGS.graceMinutes);
        expect(ruleSetOn(changed, '2026-12-14').graceMinutes).toBe(30);
        expect(pendingRuleChange(hist, '2026-12-11')).toBe('2026-12-14');
        expect(pendingRuleChange(hist, '2026-12-14')).toBeNull();
    });
    it('changing again the same day keeps the original rules for the earlier days', () => {
        const h1 = snapshotRules([], rulesOf(base), '2026-12-08', weekend);
        const h2 = snapshotRules(h1, rulesOf({ ...base, graceMinutes: 20 }), '2026-12-08', weekend);
        expect(h2).toBe(h1);
    });
    it('rule changes mid-month: each day uses the rules it had', () => {
        const h1 = snapshotRules([], rulesOf(base), '2026-12-04', weekend); // up to Sun 6 Dec
        const mid = { ...base, graceMinutes: 20, ruleHist: h1 };
        const h2 = snapshotRules(h1, rulesOf(mid), '2026-12-15', weekend); // up to Tue 15 Dec
        const late = { ...mid, graceMinutes: 30, ruleHist: h2 };
        expect(ruleSetOn(late, '2026-12-03').graceMinutes).toBe(DEFAULT_SETTINGS.graceMinutes);
        expect(ruleSetOn(late, '2026-12-10').graceMinutes).toBe(20);
        expect(ruleSetOn(late, '2026-12-16').graceMinutes).toBe(30);
    });
});

describe('deductions', () => {
    it('older settings: the late deduction in days becomes the late row (0 = off); the others use the defaults', () => {
        expect(deductionsOf(undefined, 0.25).late).toEqual({ ...DEFAULT_ATT_DEDUCTIONS.late, days: 0.25 });
        expect(deductionsOf(undefined, 0).late.on).toBe(false);
        expect(deductionsOf(undefined, 0).absent).toEqual(DEFAULT_ATT_DEDUCTIONS.absent);
    });
    it('invalid values keep the current ones; half day and absent always count each one', () => {
        const d = deductionsFrom({ late: { on: true, every: 3, days: 9, as: 'lop' }, half: { on: true, every: 4, days: 0.5, as: 'lop' } }, DEFAULT_ATT_DEDUCTIONS);
        expect(d.late).toEqual({ on: true, every: 3, days: 0.5, as: 'lop' });
        expect(d.half.every).toBe(1);
    });
});

describe('work locations', () => {
    const cur = [
        { id: 'OFFICE', name: 'Office', on: true, ask: false, builtIn: true },
        { id: 'HOME', name: 'WFH', on: true, ask: false, builtIn: true },
        { id: 'CLIENT', name: 'Client site', on: true, ask: true, builtIn: true },
    ];
    it('renames and adds; at least one stays on; built-in ones can’t be removed; names unique', () => {
        const added = locationsFrom([...cur, { name: 'Co-working', ask: false, on: true }], cur);
        expect(added.map(l => l.name)).toEqual(['Office', 'WFH', 'Client site', 'Co-working']);
        expect(() => locationsFrom(cur.map(l => ({ ...l, on: false })), cur)).toThrow('Keep at least one work location on.');
        expect(() => locationsFrom(cur.slice(1), cur)).toThrow('Office is built in');
        expect(() => locationsFrom([...cur, { name: 'office' }], cur)).toThrow('already a work location');
    });
});

describe('settings change log', () => {
    it('lists each named setting that changed, with readable values, on its tab', () => {
        const before = { ...DEFAULT_SETTINGS };
        const after = { ...DEFAULT_SETTINGS, graceMinutes: 20, autoOut: { on: true, at: '23:59' }, overtimeMinimumMinutes: 45, updatedAt: 'x' };
        const log = settingsChanges(before, after, { at: '2026-12-07T10:00:00Z', by: 'Admin / HR', names });
        expect(log.map(e => [e.key, e.tab, e.before, e.after]).sort()).toEqual([
            ['autoOut.on', 'att', 'Off', 'On'],
            ['graceMinutes', 'att', '10', '20'],
            ['overtimeMinimumMinutes', 'ot', '30', '45'],
        ]);
    });
    it('tabs: approvals and extra approval go with their request type', () => {
        expect(settingTab('level1.timesheet')).toBe('ts');
        expect(settingTab('extraApproval.overtime.on')).toBe('ot');
        expect(settingTab('emailCc.attendance.people')).toBe('att');
        expect(settingTab('leavePolicy.lateOrder')).toBe('att');
    });
    it('one entry per setting per minute; back to where it started drops it', () => {
        const e = (after: string, at: string): SettingsLogEntry => ({ id: at, at, tab: 'att', key: 'graceMinutes', label: 'Grace', before: '10', after, by: 'HR' });
        let log = mergeLog([], [e('1', '2026-12-07T10:00:05Z')]);
        log = mergeLog(log, [e('15', '2026-12-07T10:00:40Z')]);
        expect(log).toHaveLength(1);
        expect(log[0].after).toBe('15');
        log = mergeLog(log, [e('10', '2026-12-07T10:00:50Z')]);
        expect(log).toHaveLength(0);
        log = mergeLog(mergeLog([], [e('1', '2026-12-07T10:00:05Z')]), [e('2', '2026-12-07T10:01:05Z')]);
        expect(log).toHaveLength(2);
    });
});

describe('order of leave deductions', () => {
    it('moves, removes (one always stays) and adds leave types', () => {
        expect(moveInOrder(['A', 'B', 'C'], 2, -1)).toEqual(['A', 'C', 'B']);
        expect(moveInOrder(['A', 'B'], 0, -1)).toEqual(['A', 'B']);
        expect(moveInOrder(['A', 'B'], 1, 1)).toEqual(['A', 'B']);
        expect(removeFromOrder(['A', 'B'], 0)).toEqual(['B']);
        expect(removeFromOrder(['A'], 0)).toEqual(['A']);
        expect(addToOrder(['A'], 'B')).toEqual(['A', 'B']);
        expect(addToOrder(['A'], 'A')).toEqual(['A']);
        const types = [
            { id: 'A', active: true },
            { id: 'B', active: true },
            { id: 'C', active: false },
            { id: 'M', active: true, kind: 'event' },
        ];
        expect(addableToOrder(['A'], types).map(t => t.id)).toEqual(['B']);
    });
});
