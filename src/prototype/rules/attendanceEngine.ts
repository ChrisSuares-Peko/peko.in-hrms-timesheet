// PROTOTYPE-SETUP (Attendance module): the attendance engine, pure. Statuses are in ./attendance.ts (deriveDay);
// this module has everything around them:
//   shifts ........... effective-dated per employee (company default, then the employee's own changes); a change
//                      applies from its date and earlier days keep the shift they had
//   sessions ......... one per shift day (the date the shift starts); a night-shift check-in after midnight counts
//                      toward last night's shift; last night's open night shift is still the current session
//   deductions ....... events per day (late, early, half day, absent) → counted per month ("every N") → same-day rule
//                      (larger only / all) → leave in the set order (run out: loss of pay or a negative balance on the
//                      first type) or loss of pay; reversed automatically when a dispute or leave changes the day
//   edits ............ an edited check-in can only be earlier; an edited check-out is after the check-in and any break
//                      start, between the shift day and today, never later than now
//   auto check-out ... at the set time, the first time it comes round after the shift ends
//   disputes ......... the "how far back" window, not on full-day leave, the size of the change (extra approval)
//   jobs ............. auto check-out, the missing check-out reminder (1 hour after the shift ends, once), deduction
//                      notices (once)
//   summary .......... the month per employee for payroll (working days … payable days)
// Unit tests: ./__tests__/attendanceEngine.test.ts.
import type { AttDeductions, DayStatus, DeductAs, LeaveHalf, Weekday } from '@src/domains/attendanceTimesheet/types';

import { MINUTES_PER_DAY, addDays, daysBetween, displayTime, fromMinutes, monthOf, shiftSpan, toMinutes } from './attendance';

// ---- shifts -----------------------------------------------------------------------------------------------------

export interface Shift {
    start: string;
    end: string;
}

/** A work schedule from a date: the shift and the weekly offs. */
export interface ShiftEntry {
    from: string;
    shift: Shift;
    weeklyOff: Weekday[];
}

/** The entry in force on a date (the latest one starting on or before it); before the first one, the first one. */
export const shiftEntryOn = (hist: ShiftEntry[], date: string): ShiftEntry | null => {
    if (!hist.length) return null;
    const sorted = [...hist].sort((a, b) => a.from.localeCompare(b.from));
    let cur = sorted[0];
    sorted.forEach(h => {
        if (h.from <= date) cur = h;
    });
    return cur;
};

/**
 * The schedule on a date: the employee's own entry in force (once they have one, their own shift stays theirs),
 * else the company's; before any entry starts, the earliest one; with none at all, `fallback`.
 */
export const scheduleOn = (company: ShiftEntry[], own: ShiftEntry[], date: string, fallback: Omit<ShiftEntry, 'from'>): Omit<ShiftEntry, 'from'> & { from: string | null } => {
    const latest = (list: ShiftEntry[]) => [...list].filter(h => h.from <= date).sort((a, b) => a.from.localeCompare(b.from)).pop() ?? null;
    const e = latest(own) ?? latest(company) ?? shiftEntryOn(company, date) ?? shiftEntryOn(own, date);
    return e ? { from: e.from, shift: e.shift, weeklyOff: e.weeklyOff } : { from: null, ...fallback };
};

export const SHIFT_MESSAGES = {
    past: 'A shift change applies from today or a later date. Earlier days keep the shift they had.',
    time: 'Enter the shift start and end.',
    same: 'The shift can’t start and end at the same time.',
    weeklyOff: 'Pick at most six weekly offs.',
};

/** A new schedule entry: from today or later, a real shift (an end at or before the start ends the next day). */
export const shiftChangeProblem = (e: Partial<ShiftEntry>, today: string) => {
    if (!e.from || e.from < today) return SHIFT_MESSAGES.past;
    if (!e.shift || !/^\d\d:\d\d$/.test(e.shift.start ?? '') || !/^\d\d:\d\d$/.test(e.shift.end ?? '')) return SHIFT_MESSAGES.time;
    if (e.shift.start === e.shift.end) return SHIFT_MESSAGES.same;
    if ((e.weeklyOff ?? []).length > 6) return SHIFT_MESSAGES.weeklyOff;
    return null;
};

/** Adds an entry; an entry already starting that date is replaced. */
export const addShiftEntry = (hist: ShiftEntry[], e: ShiftEntry) => [...hist.filter(h => h.from !== e.from), e].sort((a, b) => a.from.localeCompare(b.from));

// ---- sessions ---------------------------------------------------------------------------------------------------

/**
 * The shift day a new check-in at `time` belongs to. On a night shift, a check-in after midnight and before the shift
 * ends counts toward the shift that started the day before — unless there's already a session last night, or last
 * night was a day off or full-day leave.
 */
export const checkInShiftDay = (input: {
    today: string;
    time: string;
    yesterday: { shift: Shift; off: boolean; onLeave: boolean; hasRecord: boolean };
}): { date: string; inDays: number } => {
    const y = input.yesterday;
    const sp = shiftSpan(y.shift);
    if (!sp.night || y.off || y.onLeave || y.hasRecord) return { date: input.today, inDays: 0 };
    return toMinutes(input.time) < sp.end - MINUTES_PER_DAY ? { date: addDays(input.today, -1), inDays: 1 } : { date: input.today, inDays: 0 };
};

/** The day the punch card works on: last night's night shift while it's still open and nothing started today. */
export const activeSessionDay = (input: { today: string; yesterdayNight: boolean; yesterdayOpen: boolean; todayHasRecord: boolean }) =>
    input.yesterdayNight && input.yesterdayOpen && !input.todayHasRecord ? addDays(input.today, -1) : input.today;

/** A past session never checked out, other than the current one, is "Missing check-out". */
export const isMissingCheckOut = (input: { date: string; today: string; open: boolean; activeDay: string }) => input.open && input.date < input.today && input.date !== input.activeDay;

/** "This counts toward your shift that started Fri 4 Dec at 10:00 PM." */
export const nightCheckInNote = (shiftDayText: string, shiftStart: string) => `This counts toward your shift that started ${shiftDayText} at ${displayTime(shiftStart)}.`;

// ---- edits ------------------------------------------------------------------------------------------------------

export const EDIT_MESSAGES = {
    inOff: 'Your company doesn’t allow editing the check-in time.',
    outOff: 'Your company doesn’t allow editing the check-out time.',
    inLater: 'The check-in time can only be earlier than now.',
    outFuture: 'The check-out time can’t be later than now.',
    outBeforeIn: 'The check-out has to be after the check-in.',
    outBeforeBreak: 'The check-out has to be after your last break started.',
    outDate: 'Pick a date from the shift day to today.',
    window: (days: number) => `You can only change attendance from the last ${days} days. Contact HR for older days.`,
};

/** An edited check-in: only earlier than now (minutes from the shift day's start). */
export const editedCheckInProblem = (input: { allowed: boolean; atAbs: number; nowAbs: number }) => {
    if (!input.allowed) return EDIT_MESSAGES.inOff;
    if (input.atAbs > input.nowAbs) return EDIT_MESSAGES.inLater;
    return null;
};

/**
 * An edited check-out (minutes from the shift day's start): the date from the shift day to today; after the
 * check-in and after any break start; not later than now.
 */
export const editedCheckOutProblem = (input: { allowed: boolean; shiftDay: string; date: string; today: string; atAbs: number; inAbs: number; breakStarts: number[]; nowAbs: number }) => {
    if (!input.allowed) return EDIT_MESSAGES.outOff;
    if (input.date < input.shiftDay || input.date > input.today) return EDIT_MESSAGES.outDate;
    if (input.atAbs > input.nowAbs) return EDIT_MESSAGES.outFuture;
    if (input.atAbs <= input.inAbs) return EDIT_MESSAGES.outBeforeIn;
    if (input.breakStarts.some(b => input.atAbs <= b)) return EDIT_MESSAGES.outBeforeBreak;
    return null;
};

/** Minutes from the shift day's start → { time, outDays }. */
export const absToClock = (abs: number) => ({ time: fromMinutes(((abs % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY), days: Math.floor(abs / MINUTES_PER_DAY) });

/** "{Name} marked their check-in for {date} as 9:00 AM, but checked in at 10:00 AM." */
export const editedTimeText = (name: string, what: 'check-in' | 'check-out', dateText: string, set: string, recorded: string) =>
    `${name} marked their ${what} for ${dateText} as ${displayTime(set)}, but ${what === 'check-in' ? 'checked in' : 'checked out'} at ${displayTime(recorded)}.`;

/** "Edited · checked in at 10:40 AM" under an edited time. */
export const editedNote = (what: 'in' | 'out', recorded: string | null | undefined) => (recorded ? `Edited · ${what === 'in' ? 'checked in' : 'checked out'} at ${displayTime(recorded)}` : '');

/**
 * Forgotten check-out (an earlier shift): with editing on, the time is pre-filled with the shift end on the day it
 * ends; with editing off it records now and the employee raises a dispute; older than the window: records now, and
 * the day can't be disputed.
 */
export const forgottenCheckOut = (input: { shiftDay: string; shift: Shift; editOut: boolean; inWindow: boolean }) => {
    const sp = shiftSpan(input.shift);
    if (!input.inWindow) return { prefill: null, note: 'This shift is older than your company lets you change. We’ll record now as your check-out; contact HR to correct it.' };
    if (!input.editOut) return { prefill: null, note: 'We’ll record now as your check-out. If you left earlier, raise a dispute for that day.' };
    return { prefill: { date: addDays(input.shiftDay, Math.floor(sp.end / MINUTES_PER_DAY)), time: input.shift.end }, note: 'Set the time you left. It’s shown next to the recorded time.' };
};

// ---- auto check-out ---------------------------------------------------------------------------------------------

/**
 * When an open session is checked out automatically: the set time, the first time it comes round after the shift
 * ends (and after the check-in). Minutes from the shift day's start. A 10 PM – 6 AM shift with 11:59 PM → 11:59 PM the
 * next day (2879).
 */
export const autoCheckOutAbs = (shift: Shift, at: string, inAbs: number) => {
    const { end } = shiftSpan(shift);
    let t = toMinutes(at);
    while (t < end || t <= inAbs) t += MINUTES_PER_DAY;
    return t;
};

// ---- disputes ---------------------------------------------------------------------------------------------------

/** Inside the "how far back" window (0 = no limit). */
export const withinWindow = (date: string, today: string, days: number) => days <= 0 || daysBetween(date, today) <= days;

export const DISPUTE_MESSAGES = {
    window: (days: number) => `You can only dispute the last ${days} days. Contact HR for older days.`,
    leave: 'On leave. No dispute needed.',
    future: 'You can’t dispute a day that hasn’t happened yet.',
    open: 'There’s already an open dispute for this day. Edit it instead.',
    reason: 'Add a reason for the dispute.',
    times: 'Enter the check-in and check-out.',
    order: 'The check-out has to be after the check-in.',
    notEmployed: 'You weren’t employed on that day.',
};

/** Whether a day can be disputed (weekly offs and holidays can: people can work on them). */
export const disputeProblem = (input: { date: string; today: string; windowDays: number; fullDayLeave: boolean; employed: boolean }) => {
    if (input.date > input.today) return DISPUTE_MESSAGES.future;
    if (!input.employed) return DISPUTE_MESSAGES.notEmployed;
    if (input.fullDayLeave) return DISPUTE_MESSAGES.leave;
    if (!withinWindow(input.date, input.today, input.windowDays)) return DISPUTE_MESSAGES.window(input.windowDays);
    return null;
};

type Times = { checkIn: string | null; checkOut: string | null; outDays: number };

/**
 * PROTOTYPE-SETUP (Attendance module: ESS → Attendance → day details panel and My attendance's "Raise a dispute"): why
 * a dispute can't be raised for the day, in this order — on leave, future day, still checked in, today, outside the
 * "how far back" window (the server's disputeBlock), payroll processed. Null = it can.
 */
export const DAY_DISPUTE_BLOCK = {
    leave: DISPUTE_MESSAGES.leave,
    future: DISPUTE_MESSAGES.future,
    open: 'You’re still checked in for this day. Check out first.',
    today: 'Today isn’t over yet. You can raise a dispute for it from tomorrow.',
    locked: 'Payroll for this month is processed.',
};
export const dayDisputeBlock = (
    d: { date: string; status: string; halfLeave?: unknown; open: boolean; locked: boolean; lockReason?: string; disputeBlock?: string },
    today: string
) => {
    if (d.status === 'on-leave' && !d.halfLeave) return DAY_DISPUTE_BLOCK.leave;
    if (d.date > today) return DAY_DISPUTE_BLOCK.future;
    if (d.open) return DAY_DISPUTE_BLOCK.open;
    if (d.date === today) return DAY_DISPUTE_BLOCK.today;
    if (d.disputeBlock) return d.disputeBlock;
    if (d.locked) return d.lockReason || DAY_DISPUTE_BLOCK.locked;
    return null;
};

/** The amber note's second line: what happens to a deduction if a dispute fixes the day. */
export const deductionIfDisputed = (x: { days: number; from: string; fromLabel: string; state: 'deducted' | 'pending' | 'reversed'; reversedOn?: string }) => {
    if (x.state === 'reversed') return `Given back${x.reversedOn ? ` on ${x.reversedOn}` : ''} after the dispute was approved.`;
    const back = x.from === 'LOP' ? `the ${x.days} day loss of pay is removed` : `${x.days} day goes back to ${x.fromLabel}`;
    return `If a dispute fixes the record, ${back}.`;
};

/**
 * PROTOTYPE-SETUP (Attendance module: check-out popup → Working from): the location picked at check-out. The current
 * one (the last entry of the day's timeline) is the default; a different one is added to the timeline at the check-out
 * time and reported as a change ("Location at check-out: changed from Office to WFH").
 */
export const checkOutLocationChange = <S extends { at: string; location: string; client?: string }>(trail: S[], picked: Omit<S, 'at'> | null | undefined, at: string) => {
    const last = trail[trail.length - 1];
    if (!picked || (last && last.location === picked.location && (last.client ?? '') === (picked.client ?? ''))) return { trail, from: null, to: null };
    return { trail: [...trail, { ...picked, at } as S], from: last ?? null, to: picked };
};

type Place = { location: string; client?: string };

/** The check-in location: the first entry of the day's timeline (null before check-in). */
export const checkInLocationOf = (rec: { checkIn: string | null; locations?: (Place & { at: string })[] }): Place | null => {
    if (!rec.checkIn) return null;
    const first = rec.locations?.[0];
    return first ? { location: first.location, ...(first.client ? { client: first.client } : {}) } : { location: 'OFFICE' };
};

/**
 * The check-out location: the one saved at check-out (outLocation), or — for records from before it was saved — the
 * last entry of the day's timeline. Null until checked out.
 */
export const checkOutLocationOf = (rec: { checkIn: string | null; checkOut: string | null; outLocation?: Place | null; locations?: (Place & { at: string })[] }): Place | null => {
    if (!rec.checkOut) return null;
    if (rec.outLocation) return { location: rec.outLocation.location, ...(rec.outLocation.client ? { client: rec.outLocation.client } : {}) };
    const last = rec.locations?.[rec.locations.length - 1];
    if (last) return { location: last.location, ...(last.client ? { client: last.client } : {}) };
    return rec.checkIn ? { location: 'OFFICE' } : null;
};

/** "Office" / "Client site · Acme Retail" (names from the company's work locations). */
export const placeText = (p: Place | null | undefined, nameOf: (id: string) => string) => (p ? `${nameOf(p.location)}${p.client ? ` · ${p.client}` : ''}` : '');

/** How much a dispute moves the times, in minutes (a missing check-in or check-out on either side = Infinity). */
export const disputeChangeMinutes = (from: Times, to: Times) => {
    if (!from.checkIn || !from.checkOut || !to.checkIn || !to.checkOut) return Infinity;
    const out = (t: Times) => toMinutes(t.checkOut!) + t.outDays * MINUTES_PER_DAY;
    return Math.abs(toMinutes(to.checkIn) - toMinutes(from.checkIn)) + Math.abs(out(to) - out(from));
};

/** Does the extra approval apply? Every request, or only bigger ones (over the threshold). */
export const extraApplies = (x: { on: boolean; when: 'always' | 'over'; threshold: number }, size: number) => x.on && (x.when === 'always' || size > x.threshold);

// ---- deductions -------------------------------------------------------------------------------------------------

export type AttEventKind = 'late' | 'early' | 'half' | 'absent';

export const ATT_EVENT_LABEL: Record<AttEventKind, string> = { late: 'Late check-in', early: 'Early check-out', half: 'Half day', absent: 'Absent' };

/** A day that can carry a deduction. */
export interface AttEvent {
    date: string;
    kind: AttEventKind;
    /** Late by / left early by / worked (half day) / 0 (absent). */
    minutes: number;
    /** A dispute for the day is waiting (still deducted until it's approved). */
    pending?: boolean;
}

/** The events on one day, from its status (only days attendance tracked; never before tracking started). */
export const eventsOfDay = (d: { date: string; status: DayStatus; lateMinutes: number; earlyMinutes?: number; minutesAtWork: number; pending?: boolean }): AttEvent[] => {
    const out: AttEvent[] = [];
    const p = d.pending ? { pending: true } : {};
    if (d.lateMinutes > 0 && (d.status === 'late' || d.status === 'missing-check-out')) out.push({ date: d.date, kind: 'late', minutes: d.lateMinutes, ...p });
    if ((d.earlyMinutes ?? 0) > 0 && d.status !== 'half-day') out.push({ date: d.date, kind: 'early', minutes: d.earlyMinutes!, ...p });
    if (d.status === 'half-day') out.push({ date: d.date, kind: 'half', minutes: d.minutesAtWork, ...p });
    if (d.status === 'absent') out.push({ date: d.date, kind: 'absent', minutes: 0, ...p });
    return out;
};

/** An event that deducts: how much, how it's taken, its count in the month ("4th this month"). */
export interface AttMark extends AttEvent {
    days: number;
    as: DeductAs;
    nth: number;
    every: number;
    /** The leave types it comes from, in order (the rules on that day). */
    order: string[];
    runOut: AttDeductions['runOut'];
}

/**
 * Which events deduct: each kind is counted per calendar month and every Nth one deducts (late and early; half day
 * and absent: each one). Then the same-day rule: only the larger one on a day, or all of them. The rules are the ones
 * in force on each day (`rulesOn`).
 */
export const deductionMarks = (events: AttEvent[], rulesOn: (date: string) => { attDeductions: AttDeductions; lateOrder: string[] }): AttMark[] => {
    const count: Record<string, number> = {};
    const hits: AttMark[] = [];
    [...events]
        .sort((a, b) => a.date.localeCompare(b.date))
        .forEach(e => {
            const r = rulesOn(e.date);
            const rule = r.attDeductions[e.kind];
            if (!rule.on || !(rule.days > 0)) return;
            const every = e.kind === 'late' || e.kind === 'early' ? Math.max(1, rule.every) : 1;
            const key = `${e.kind}|${monthOf(e.date)}`;
            count[key] = (count[key] ?? 0) + 1;
            if (count[key] % every === 0) hits.push({ ...e, days: rule.days, as: rule.as, nth: count[key], every, order: r.lateOrder, runOut: r.attDeductions.runOut });
        });
    const best: Record<string, AttMark> = {};
    hits.forEach(h => {
        if (!best[h.date] || h.days > best[h.date].days) best[h.date] = h;
    });
    return hits.filter(h => rulesOn(h.date).attDeductions.sameDay !== 'larger' || best[h.date] === h);
};

/** One deduction after allocation: where the days came from. */
export interface AttAllocated extends AttMark {
    /** A leave type id, or 'LOP'. */
    from: string;
    /** It took the first type below zero (run out = negative balance). */
    negative?: boolean;
}

/**
 * Takes each mark, in date order: loss of pay marks are loss of pay; leave marks come off the first type in the order
 * with enough left (after earlier deductions). When none has enough: loss of pay, or (run out = negative balance)
 * the first type goes below zero, up to `room` days below.
 */
export const allocateAttDeductions = (marks: AttMark[], leftOf: (type: string) => number, room = Infinity) => {
    const used: Record<string, number> = {};
    let lossOfPay = 0;
    const out: AttAllocated[] = [...marks]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(m => {
            if (m.as === 'lop') {
                lossOfPay += m.days;
                return { ...m, from: 'LOP' };
            }
            const from = m.order.find(t => leftOf(t) - (used[t] ?? 0) >= m.days - 1e-9);
            if (from) {
                used[from] = (used[from] ?? 0) + m.days;
                return { ...m, from };
            }
            const first = m.order[0];
            if (m.runOut === 'negative' && first && leftOf(first) - (used[first] ?? 0) - m.days >= -room - 1e-9) {
                used[first] = (used[first] ?? 0) + m.days;
                return { ...m, from: first, negative: true };
            }
            lossOfPay += m.days;
            return { ...m, from: 'LOP' };
        });
    return { deductions: out, byType: used, lossOfPay };
};

/** "Late by 20m · 4th this month" / "Left 35m early" / "Worked 3h 10m" / "No check-in". */
export const deductionReason = (m: Pick<AttMark, 'kind' | 'minutes' | 'nth' | 'every'>, dur: (mins: number) => string) => {
    let why = `Late by ${dur(m.minutes)}`;
    if (m.kind === 'early') why = `Left ${dur(m.minutes)} early`;
    if (m.kind === 'half') why = `Worked ${dur(m.minutes)}`;
    if (m.kind === 'absent') why = 'No check-in';
    const n = m.nth;
    const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return m.every > 1 ? `${why} · ${n}${suffix} this month` : why;
};

/** "Late check-in on Mon 7 Dec · −0.5 day. Late by 20m. Deducted from Annual leave. If the record is wrong, raise a dispute." */
export const deductionNotice = (input: { kind: AttEventKind; dateText: string; days: number; reason: string; fromLabel: string | null }) => ({
    title: `${ATT_EVENT_LABEL[input.kind]} on ${input.dateText} · −${input.days} day`,
    text: `${input.reason}. ${input.fromLabel ? `Deducted from ${input.fromLabel}.` : 'Taken as loss of pay.'} If the record is wrong, raise a dispute.`,
});

// ---- jobs -------------------------------------------------------------------------------------------------------

/** The missing check-out reminder is due 1 hour after the shift ends (once per shift; not on days off). */
export const reminderDue = (input: { date: string; today: string; nowMinutes: number; shift: Shift; open: boolean; offDay: boolean; reminded: boolean }) =>
    input.open && !input.offDay && !input.reminded && daysBetween(input.date, input.today) * MINUTES_PER_DAY + input.nowMinutes >= shiftSpan(input.shift).end + 60;

/** An open session to check out automatically now (auto check-out on): the minutes it's checked out at, or null. */
export const autoCheckOutDue = (input: { date: string; today: string; nowMinutes: number; shift: Shift; at: string; inAbs: number; open: boolean }) => {
    if (!input.open) return null;
    const at = autoCheckOutAbs(input.shift, input.at, input.inAbs);
    return daysBetween(input.date, input.today) * MINUTES_PER_DAY + input.nowMinutes >= at ? at : null;
};

/** Notification texts. */
export const ATT_NOTES = {
    reminder: (dayText: string, endText: string, nextDay: boolean) => ({
        title: 'You haven’t checked out',
        text: `Your shift on ${dayText} ended at ${endText}${nextDay ? ' (next day)' : ''}. Check out in Peko. If you left earlier, set the time you left when you check out.`,
    }),
    auto: (dayText: string, timeText: string, onText: string) => ({
        title: 'Checked out automatically',
        text: `You didn’t check out of your ${dayText} shift, so you were checked out at ${timeText} on ${onText}. If that’s not when you left, raise a dispute.`,
    }),
};

// ---- monthly summary --------------------------------------------------------------------------------------------

export interface SummaryDay {
    date: string;
    status: DayStatus;
    employed: boolean;
    /** A working day for the employee (not a weekly off or holiday). */
    working: boolean;
    auto?: boolean;
    halfLeave?: LeaveHalf | null;
    earlyMinutes?: number;
}

/**
 * The month for payroll. Payable days = days employed in the month − loss-of-pay days (unpaid leave + attendance
 * deductions taken as loss of pay). Leave deducted = days taken from leave by the attendance rules.
 */
export const monthSummary = (days: SummaryDay[], deducted: { leave: number; lop: number }, unpaidLeave = 0) => {
    const emp = days.filter(d => d.employed);
    const is = (...s: DayStatus[]) => emp.filter(d => s.includes(d.status)).length;
    return {
        workingDays: emp.filter(d => d.working).length,
        present: is('present', 'late', 'left-early'),
        late: is('late'),
        leftEarly: emp.filter(d => d.status === 'left-early' || (d.status === 'late' && (d.earlyMinutes ?? 0) > 0)).length,
        missingCheckOut: is('missing-check-out'),
        autoCheckOuts: emp.filter(d => d.auto).length,
        halfDays: is('half-day'),
        absent: is('absent'),
        onLeave: is('on-leave'),
        holidays: emp.filter(d => d.status === 'holiday').length,
        workedOffDays: is('worked-off-day'),
        leaveDeducted: deducted.leave,
        lopDays: deducted.lop + unpaidLeave,
        payableDays: Math.max(0, emp.length - deducted.lop - unpaidLeave),
    };
};

/** Minutes → { time, days } helper for display: "6:00 AM (next day)". */
export const clockText = (abs: number) => {
    const c = absToClock(abs);
    return `${displayTime(c.time)}${c.days === 1 ? ' (next day)' : ''}`;
};
