// PROTOTYPE-SETUP (Attendance module): the attendance engine — day shift, night shift, half-day leave, rule changes
// mid-month, shift changes, attendance switched off and on, deductions, auto check-out, reminders, disputes.
import { describe, expect, it } from 'vitest';

import type { AttDeductions } from '@src/domains/attendanceTimesheet/types';

import { DEFAULT_SETTINGS, type DayInput, deriveDay, formatDuration, shiftOver, shiftText } from '../attendance';
import {
    type AttEvent,
    absToClock,
    activeSessionDay,
    allocateAttDeductions,
    autoCheckOutAbs,
    autoCheckOutDue,
    checkInLocationOf,
    checkInShiftDay,
    checkOutLocationOf,
    placeText,
    checkOutLocationChange,
    dayDisputeBlock,
    deductionIfDisputed,
    deductionMarks,
    deductionReason,
    disputeChangeMinutes,
    disputeProblem,
    editedCheckInProblem,
    editedCheckOutProblem,
    eventsOfDay,
    extraApplies,
    forgottenCheckOut,
    isMissingCheckOut,
    monthSummary,
    reminderDue,
    scheduleOn,
    shiftChangeProblem,
} from '../attendanceEngine';
import { DEFAULT_ATT_DEDUCTIONS, applyAttendanceOffJob, applyAttendanceSwitch, attTrackedOn, rulesOf, ruleSetOn, snapshotRules } from '../attendanceSettings';

const DAY = { start: '09:30', end: '18:30' };
const NIGHT = { start: '22:00', end: '06:00' };
const rules = { graceMinutes: 15, halfDayThresholdMinutes: 270, weeklyOff: ['SATURDAY', 'SUNDAY'] as DayInput['settings']['weeklyOff'] };
// Wed 9 Dec 2026 (a working day); Fri 11 Dec; Sat 12 Dec.
const WED = '2026-12-09';
const day = (p: Partial<DayInput>) => deriveDay({ date: WED, today: '2026-12-10', checkIn: null, checkOut: null, settings: { ...rules, shift: DAY }, earlyGraceMinutes: 15, ...p });

describe('day shift 9:30 AM – 6:30 PM (grace 15, half day under 4.5 h, early grace 15)', () => {
    it('on time, and late from one minute past the grace', () => {
        expect(day({ checkIn: '09:45', checkOut: '18:30' }).status).toBe('present');
        expect(day({ checkIn: '09:46', checkOut: '18:30' })).toMatchObject({ status: 'late', lateMinutes: 16 });
    });
    it('left early only past the early grace; late wins over left early', () => {
        expect(day({ checkIn: '09:30', checkOut: '18:15' }).status).toBe('present');
        expect(day({ checkIn: '09:30', checkOut: '18:14' })).toMatchObject({ status: 'left-early', earlyMinutes: 16 });
        expect(day({ checkIn: '10:00', checkOut: '17:00' })).toMatchObject({ status: 'late', label: 'Late · left early', earlyMinutes: 90 });
    });
    it('half day: hours worked under the limit (breaks are not taken out)', () => {
        expect(day({ checkIn: '09:30', checkOut: '13:59', breaks: [{ start: '11:00', end: '12:00' }] })).toMatchObject({ status: 'half-day', minutesAtWork: 269 });
        expect(day({ checkIn: '09:30', checkOut: '14:00' }).status).toBe('left-early');
    });
    it('absent only after the shift end + grace; before that, yet to check in', () => {
        expect(day({ date: '2026-12-10', today: '2026-12-10', nowMinutes: 18 * 60 + 45 }).status).toBe('not-checked-in');
        expect(day({ date: '2026-12-10', today: '2026-12-10', nowMinutes: 18 * 60 + 46 }).status).toBe('absent');
        expect(day({}).status).toBe('absent'); // an earlier day
    });
    it('missing check-out: an earlier day still open is 0 hours; an open day today keeps counting', () => {
        expect(day({ checkIn: '09:30', missing: true })).toMatchObject({ status: 'missing-check-out', minutesAtWork: 0 });
        expect(day({ date: '2026-12-10', today: '2026-12-10', nowMinutes: 11 * 60, checkIn: '09:30' })).toMatchObject({ status: 'present', minutesAtWork: 90, open: true });
    });
    it('first-half leave moves the start to mid-shift; second-half leave moves the end', () => {
        // mid-shift = 14:00
        expect(day({ halfLeave: 'FIRST', checkIn: '14:10', checkOut: '18:30' }).status).toBe('present');
        expect(day({ halfLeave: 'FIRST', checkIn: '14:20', checkOut: '18:30' })).toMatchObject({ status: 'late', lateMinutes: 20 });
        expect(day({ halfLeave: 'SECOND', checkIn: '09:30', checkOut: '14:00' }).status).toBe('present'); // no half day with half-day leave
        expect(day({ halfLeave: 'SECOND', checkIn: '09:30', checkOut: '13:30' })).toMatchObject({ status: 'left-early', earlyMinutes: 30 });
        expect(day({ halfLeave: 'FIRST' })).toMatchObject({ status: 'absent', label: 'Half-day leave (first half) · Absent (other half)' });
    });
    it('not employed, attendance off, not on ESS: never absent', () => {
        expect(day({ employed: false }).status).toBe('none');
        expect(day({ tracked: false }).status).toBe('none');
        expect(day({ essActive: false }).status).toBe('not-on-ess');
    });
    it('weekly offs and holidays can be worked', () => {
        expect(day({ date: '2026-12-12' }).status).toBe('weekly-off');
        expect(day({ date: '2026-12-12', checkIn: '10:00', checkOut: '14:00' }).status).toBe('worked-off-day');
        expect(day({ holidayName: 'Christmas' })).toMatchObject({ status: 'holiday', label: 'Christmas' });
    });
});

describe('night shift 10 PM – 6 AM', () => {
    const night = (p: Partial<DayInput>) => day({ settings: { ...rules, shift: NIGHT }, ...p });
    it('the shift text says next day', () => {
        expect(shiftText(NIGHT)).toBe('10:00 PM–6:00 AM (next day)');
    });
    it('check-in 9:50 PM, check-out next morning: present, 8h 10m', () => {
        expect(night({ checkIn: '21:50', checkOut: '06:00', outDays: 1 })).toMatchObject({ status: 'present', minutesAtWork: 490 });
    });
    it('a check-in at 1 AM counts toward last night and is late from its start', () => {
        expect(checkInShiftDay({ today: '2026-12-10', time: '01:00', yesterday: { shift: NIGHT, off: false, onLeave: false, hasRecord: false } })).toEqual({ date: WED, inDays: 1 });
        expect(night({ checkIn: '01:00', inDays: 1, checkOut: '06:00', outDays: 1 })).toMatchObject({ status: 'late', lateMinutes: 180, minutesAtWork: 300 });
    });
    it('not toward last night when there was already a session, last night was off or on leave, or the shift is over', () => {
        const base = { shift: NIGHT, off: false, onLeave: false, hasRecord: false };
        expect(checkInShiftDay({ today: '2026-12-10', time: '01:00', yesterday: { ...base, hasRecord: true } }).date).toBe('2026-12-10');
        expect(checkInShiftDay({ today: '2026-12-10', time: '01:00', yesterday: { ...base, off: true } }).date).toBe('2026-12-10');
        expect(checkInShiftDay({ today: '2026-12-10', time: '01:00', yesterday: { ...base, onLeave: true } }).date).toBe('2026-12-10');
        expect(checkInShiftDay({ today: '2026-12-10', time: '07:00', yesterday: base }).date).toBe('2026-12-10');
        expect(checkInShiftDay({ today: '2026-12-10', time: '01:00', yesterday: { ...base, shift: DAY } }).date).toBe('2026-12-10');
    });
    it('absent only next morning (shift end + grace)', () => {
        expect(shiftOver({ date: WED, today: WED, nowMinutes: 23 * 60, shift: NIGHT, graceMinutes: 15 })).toBe(false);
        expect(shiftOver({ date: WED, today: '2026-12-10', nowMinutes: 6 * 60 + 15, shift: NIGHT, graceMinutes: 15 })).toBe(false);
        expect(shiftOver({ date: WED, today: '2026-12-10', nowMinutes: 6 * 60 + 16, shift: NIGHT, graceMinutes: 15 })).toBe(true);
        expect(night({ today: '2026-12-10', nowMinutes: 5 * 60 }).status).toBe('not-checked-in');
    });
    it('last night’s open night shift is the current session, not a missing check-out', () => {
        const active = activeSessionDay({ today: '2026-12-10', yesterdayNight: true, yesterdayOpen: true, todayHasRecord: false });
        expect(active).toBe(WED);
        expect(isMissingCheckOut({ date: WED, today: '2026-12-10', open: true, activeDay: active })).toBe(false);
        expect(isMissingCheckOut({ date: '2026-12-08', today: '2026-12-10', open: true, activeDay: active })).toBe(true);
    });
    it('the weekly off goes by the shift start date: Friday night’s shift is Friday', () => {
        expect(night({ date: '2026-12-11', checkIn: '22:00', checkOut: '06:00', outDays: 1 }).status).toBe('present');
        expect(night({ date: '2026-12-12' }).status).toBe('weekly-off');
    });
});

describe('effective-dated shifts and rules', () => {
    const company = [{ from: '0000-01-01', shift: DAY, weeklyOff: rules.weeklyOff }];
    it('a shift change applies from its date; earlier days keep the shift they had', () => {
        const own = [{ from: '2026-12-14', shift: NIGHT, weeklyOff: rules.weeklyOff }];
        expect(scheduleOn(company, own, '2026-12-11', { shift: DAY, weeklyOff: [] }).shift).toEqual(DAY);
        expect(scheduleOn(company, own, '2026-12-14', { shift: DAY, weeklyOff: [] }).shift).toEqual(NIGHT);
    });
    it('a change can only start today or later', () => {
        expect(shiftChangeProblem({ from: '2026-12-09', shift: NIGHT, weeklyOff: [] }, '2026-12-10')).toMatch(/today or a later date/);
        expect(shiftChangeProblem({ from: '2026-12-10', shift: NIGHT, weeklyOff: [] }, '2026-12-10')).toBeNull();
        expect(shiftChangeProblem({ from: '2026-12-10', shift: { start: '09:00', end: '09:00' }, weeklyOff: [] }, '2026-12-10')).toMatch(/same time/);
    });
    it('a rule change mid-month: the days before keep the old grace (late stays late)', () => {
        const s0 = { ...DEFAULT_SETTINGS, graceMinutes: 10 };
        const hist = snapshotRules([], rulesOf(s0), '2026-12-09', d => ['2026-12-12', '2026-12-13'].includes(d));
        const s1 = { ...s0, graceMinutes: 30, ruleHist: hist };
        const lateOn = (date: string) => day({ date, checkIn: '09:50', checkOut: '18:30', settings: { ...rules, shift: DAY, graceMinutes: ruleSetOn(s1, date).graceMinutes } }).status;
        expect(lateOn('2026-12-09')).toBe('late'); // grace 10
        expect(lateOn('2026-12-10')).toBe('present'); // grace 30 from the next working day
    });
    it('attendance off from tomorrow, then on again: nobody absent in the gap', () => {
        let sw = applyAttendanceSwitch({ attendanceOn: true, attOffFrom: null, attOffRanges: [] }, false, '2026-12-04');
        sw = applyAttendanceOffJob(sw, '2026-12-05') ?? sw;
        sw = applyAttendanceSwitch(sw, true, '2026-12-10');
        const status = (date: string) => day({ date, tracked: attTrackedOn(sw, date) }).status;
        expect(status('2026-12-04')).toBe('absent');
        expect(status('2026-12-07')).toBe('none');
        expect(status('2026-12-09')).toBe('none');
        expect(attTrackedOn(sw, '2026-12-10')).toBe(true);
    });
});

describe('deductions', () => {
    const D: AttDeductions = { ...DEFAULT_ATT_DEDUCTIONS, early: { ...DEFAULT_ATT_DEDUCTIONS.early, on: true } };
    const rulesOn = (over: Partial<AttDeductions> = {}) => () => ({ attDeductions: { ...D, ...over }, lateOrder: ['ANNUAL', 'CASUAL'] });
    const late = (date: string, minutes = 20): AttEvent => ({ date, kind: 'late', minutes });
    it('events come from the day: late, early, half day, absent', () => {
        expect(eventsOfDay({ date: WED, status: 'late', lateMinutes: 20, earlyMinutes: 30, minutesAtWork: 400 }).map(e => e.kind)).toEqual(['late', 'early']);
        expect(eventsOfDay({ date: WED, status: 'half-day', lateMinutes: 0, earlyMinutes: 200, minutesAtWork: 200 }).map(e => e.kind)).toEqual(['half']);
        expect(eventsOfDay({ date: WED, status: 'absent', lateMinutes: 0, minutesAtWork: 0 }).map(e => e.kind)).toEqual(['absent']);
        expect(eventsOfDay({ date: WED, status: 'on-leave', lateMinutes: 0, minutesAtWork: 0 })).toEqual([]); // leave takes it away
    });
    it('every Nth late check-in in a month deducts; the count starts again each month', () => {
        const r = rulesOn({ late: { on: true, every: 3, days: 0.5, as: 'leave' } });
        const marks = deductionMarks([late('2026-11-30'), late('2026-12-01'), late('2026-12-02'), late('2026-12-03'), late('2026-12-04')], r);
        expect(marks.map(m => [m.date, m.nth])).toEqual([['2026-12-03', 3]]);
        expect(deductionReason(marks[0], formatDuration)).toBe('Late by 20m · 3rd this month');
    });
    it('more than one on a day: only the larger one, or all of them', () => {
        const ev: AttEvent[] = [late(WED), { date: WED, kind: 'early', minutes: 40 }];
        const big = deductionMarks(ev, rulesOn({ early: { ...D.early, days: 1 } }));
        expect(big.map(m => m.kind)).toEqual(['early']);
        expect(deductionMarks(ev, rulesOn({ sameDay: 'all' })).map(m => m.kind)).toEqual(['late', 'early']);
    });
    it('taken from leave in order; when it runs out: loss of pay, or a negative balance on the first type', () => {
        const marks = deductionMarks([late('2026-12-01'), late('2026-12-02'), late('2026-12-03')], rulesOn());
        const left: Record<string, number> = { ANNUAL: 0.5, CASUAL: 0.5 };
        const lop = allocateAttDeductions(marks, t => left[t]);
        expect(lop.deductions.map(d => d.from)).toEqual(['ANNUAL', 'CASUAL', 'LOP']);
        expect(lop.lossOfPay).toBe(0.5);
        const neg = allocateAttDeductions(deductionMarks([late('2026-12-01'), late('2026-12-02'), late('2026-12-03')], rulesOn({ runOut: 'negative' })), t => left[t]);
        expect(neg.deductions.map(d => [d.from, Boolean(d.negative)])).toEqual([
            ['ANNUAL', false],
            ['CASUAL', false],
            ['ANNUAL', true],
        ]);
        expect(neg.byType.ANNUAL).toBe(1);
    });
    it('half day and absent are loss of pay by default', () => {
        const m = deductionMarks([{ date: WED, kind: 'absent', minutes: 0 }], rulesOn());
        expect(allocateAttDeductions(m, () => 10).deductions[0]).toMatchObject({ from: 'LOP', days: 1 });
    });
    it('a rule turned off deducts nothing', () => {
        expect(deductionMarks([late(WED)], rulesOn({ late: { ...D.late, on: false } }))).toEqual([]);
    });
});

describe('edits and forgotten check-outs', () => {
    it('an edited check-in can only be earlier than now', () => {
        expect(editedCheckInProblem({ allowed: false, atAbs: 540, nowAbs: 600 })).toMatch(/doesn’t allow/);
        expect(editedCheckInProblem({ allowed: true, atAbs: 610, nowAbs: 600 })).toMatch(/earlier/);
        expect(editedCheckInProblem({ allowed: true, atAbs: 540, nowAbs: 600 })).toBeNull();
    });
    it('an edited check-out: after the check-in and any break start, the shift day to today, not later than now', () => {
        const base = { allowed: true, shiftDay: WED, date: WED, today: '2026-12-10', inAbs: 570, breakStarts: [780], nowAbs: 1440 + 600 };
        expect(editedCheckOutProblem({ ...base, atAbs: 1110 })).toBeNull();
        expect(editedCheckOutProblem({ ...base, atAbs: 560 })).toMatch(/after the check-in/);
        expect(editedCheckOutProblem({ ...base, atAbs: 700 })).toMatch(/last break/);
        expect(editedCheckOutProblem({ ...base, atAbs: 1440 + 700 })).toMatch(/later than now/);
        expect(editedCheckOutProblem({ ...base, date: '2026-12-08', atAbs: 1110 })).toMatch(/shift day to today/);
    });
    it('forgotten check-out: pre-filled with the shift end on the day it ends; editing off or too old records now', () => {
        expect(forgottenCheckOut({ shiftDay: WED, shift: NIGHT, editOut: true, inWindow: true }).prefill).toEqual({ date: '2026-12-10', time: '06:00' });
        expect(forgottenCheckOut({ shiftDay: WED, shift: DAY, editOut: false, inWindow: true }).note).toMatch(/raise a dispute/);
        expect(forgottenCheckOut({ shiftDay: WED, shift: DAY, editOut: true, inWindow: false }).note).toMatch(/contact HR/);
    });
});

describe('auto check-out and jobs', () => {
    it('at the set time, the first time it comes round after the shift ends', () => {
        expect(autoCheckOutAbs(DAY, '23:59', 570)).toBe(1439);
        expect(autoCheckOutAbs(NIGHT, '23:59', 1320)).toBe(1440 + 1439); // 11:59 PM the next day
        expect(absToClock(2879)).toEqual({ time: '23:59', days: 1 });
    });
    it('due only once that time has passed', () => {
        const base = { date: WED, shift: DAY, at: '23:59', inAbs: 570, open: true };
        expect(autoCheckOutDue({ ...base, today: WED, nowMinutes: 1430 })).toBeNull();
        expect(autoCheckOutDue({ ...base, today: '2026-12-10', nowMinutes: 0 })).toBe(1439);
        expect(autoCheckOutDue({ ...base, open: false, today: '2026-12-10', nowMinutes: 0 })).toBeNull();
    });
    it('the missing check-out reminder: 1 hour after the shift ends, once, not on days off', () => {
        const base = { date: WED, today: WED, shift: DAY, open: true, offDay: false, reminded: false };
        expect(reminderDue({ ...base, nowMinutes: 19 * 60 + 29 })).toBe(false);
        expect(reminderDue({ ...base, nowMinutes: 19 * 60 + 30 })).toBe(true);
        expect(reminderDue({ ...base, nowMinutes: 20 * 60, reminded: true })).toBe(false);
        expect(reminderDue({ ...base, nowMinutes: 20 * 60, offDay: true })).toBe(false);
    });
});

describe('disputes', () => {
    it('inside the window, not on full-day leave; weekly offs allowed', () => {
        const base = { today: '2026-12-10', windowDays: 30, fullDayLeave: false, employed: true };
        expect(disputeProblem({ ...base, date: '2026-12-12' })).toMatch(/hasn’t happened/);
        expect(disputeProblem({ ...base, date: '2026-11-01' })).toMatch(/last 30 days/);
        expect(disputeProblem({ ...base, date: WED, fullDayLeave: true })).toBe('On leave. No dispute needed.');
        expect(disputeProblem({ ...base, date: '2026-12-05' })).toBeNull(); // a Saturday
        expect(disputeProblem({ ...base, date: '2026-01-01', windowDays: 0 })).toBeNull();
    });
    it('the size of the change decides the extra approval; a missed time always counts', () => {
        const from = { checkIn: '10:00', checkOut: '18:30', outDays: 0 };
        expect(disputeChangeMinutes(from, { checkIn: '09:30', checkOut: '18:30', outDays: 0 })).toBe(30);
        expect(disputeChangeMinutes({ ...from, checkOut: null }, { checkIn: '09:30', checkOut: '18:30', outDays: 0 })).toBe(Infinity);
        expect(extraApplies({ on: true, when: 'over', threshold: 60 }, 30)).toBe(false);
        expect(extraApplies({ on: true, when: 'over', threshold: 60 }, Infinity)).toBe(true);
        expect(extraApplies({ on: true, when: 'always', threshold: 60 }, 0)).toBe(true);
    });
    it('the day details panel says why a dispute can’t be raised, in order', () => {
        const T = '2026-12-10';
        const d = { date: '2026-12-08', status: 'late', open: false, locked: false };
        expect(dayDisputeBlock(d, T)).toBeNull();
        expect(dayDisputeBlock({ ...d, status: 'on-leave' }, T)).toBe('On leave. No dispute needed.');
        expect(dayDisputeBlock({ ...d, status: 'on-leave', halfLeave: 'FIRST' }, T)).toBeNull();
        expect(dayDisputeBlock({ ...d, date: '2026-12-11' }, T)).toMatch(/hasn’t happened/);
        expect(dayDisputeBlock({ ...d, open: true }, T)).toMatch(/still checked in/);
        expect(dayDisputeBlock({ ...d, date: T }, T)).toMatch(/Today isn’t over/);
        expect(dayDisputeBlock({ ...d, disputeBlock: 'You can only dispute the last 30 days.' }, T)).toMatch(/last 30 days/);
        expect(dayDisputeBlock({ ...d, locked: true }, T)).toMatch(/processed/);
    });
    it('a deduction note says what a dispute gives back', () => {
        expect(deductionIfDisputed({ days: 0.5, from: 'ANNUAL', fromLabel: 'Annual leave', state: 'deducted' })).toBe('If a dispute fixes the record, 0.5 day goes back to Annual leave.');
        expect(deductionIfDisputed({ days: 1, from: 'LOP', fromLabel: 'Loss of pay', state: 'deducted' })).toMatch(/loss of pay is removed/);
        expect(deductionIfDisputed({ days: 1, from: 'LOP', fromLabel: 'Loss of pay', state: 'reversed', reversedOn: '2026-12-09' })).toMatch(/Given back on 2026-12-09/);
    });
});

describe('check-in and check-out locations', () => {
    const name = (id: string) => ({ OFFICE: 'Office', HOME: 'WFH', CLIENT: 'Client site' })[id] ?? id;
    const trail = [
        { at: '09:30', location: 'OFFICE' },
        { at: '14:00', location: 'CLIENT', client: 'Acme Retail' },
    ];
    it('check-in = the first timeline entry (Office when nothing was recorded); none before check-in', () => {
        expect(checkInLocationOf({ checkIn: '09:30', locations: trail })).toEqual({ location: 'OFFICE' });
        expect(checkInLocationOf({ checkIn: '09:30' })).toEqual({ location: 'OFFICE' });
        expect(checkInLocationOf({ checkIn: null, locations: trail })).toBeNull();
    });
    it('check-out = the saved one, else (old records) the last timeline entry; none while checked in', () => {
        expect(checkOutLocationOf({ checkIn: '09:30', checkOut: '18:30', outLocation: { location: 'HOME' }, locations: trail })).toEqual({ location: 'HOME' });
        expect(checkOutLocationOf({ checkIn: '09:30', checkOut: '18:30', locations: trail })).toEqual({ location: 'CLIENT', client: 'Acme Retail' });
        expect(checkOutLocationOf({ checkIn: '09:30', checkOut: null, locations: trail })).toBeNull();
    });
    it('reads "Office" / "Client site · Acme Retail"', () => {
        expect(placeText({ location: 'OFFICE' }, name)).toBe('Office');
        expect(placeText({ location: 'CLIENT', client: 'Acme Retail' }, name)).toBe('Client site · Acme Retail');
        expect(placeText(null, name)).toBe('');
    });
});

describe('location at check-out', () => {
    const trail = [{ at: '09:30', location: 'OFFICE' }];
    it('keeps the timeline when the current location is kept (or none is sent)', () => {
        expect(checkOutLocationChange(trail, { location: 'OFFICE' }, '18:30')).toEqual({ trail, from: null, to: null });
        expect(checkOutLocationChange(trail, null, '18:30').from).toBeNull();
    });
    it('adds a different location at the check-out time and reports the change', () => {
        const r = checkOutLocationChange(trail, { location: 'HOME' }, '18:30');
        expect(r.trail).toEqual([...trail, { location: 'HOME', at: '18:30' }]);
        expect(r.from?.location).toBe('OFFICE');
        expect(r.to?.location).toBe('HOME');
        expect(checkOutLocationChange([{ at: '09:30', location: 'CLIENT', client: 'A' }], { location: 'CLIENT', client: 'B' }, '18:30').to).toEqual({ location: 'CLIENT', client: 'B' });
    });
});

describe('monthly summary', () => {
    it('payable days = days employed − loss of pay', () => {
        const days = [
            { date: '2026-12-01', status: 'present' as const, employed: true, working: true },
            { date: '2026-12-02', status: 'late' as const, employed: true, working: true, earlyMinutes: 30 },
            { date: '2026-12-03', status: 'absent' as const, employed: true, working: true },
            { date: '2026-12-04', status: 'missing-check-out' as const, employed: true, working: true },
            { date: '2026-12-05', status: 'weekly-off' as const, employed: true, working: false },
            { date: '2026-12-06', status: 'none' as const, employed: false, working: false },
        ];
        expect(monthSummary(days, { leave: 0.5, lop: 1 }, 0)).toMatchObject({
            workingDays: 4,
            present: 2,
            late: 1,
            leftEarly: 1,
            missingCheckOut: 1,
            absent: 1,
            leaveDeducted: 0.5,
            lopDays: 1,
            payableDays: 4,
        });
    });
});
