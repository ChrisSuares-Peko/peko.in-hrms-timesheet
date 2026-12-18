// PROTOTYPE-SETUP (Timesheet update, 18 Dec): one review engine for managers (My team → Team timesheets) and Admin / HR
// (Payroll → Timesheet). What a reviewer should look at in a period, and which periods are late or stuck. Small
// differences are noise for a reviewer: a day is flagged short or over at 1h+, time outside check-in / check-out at
// 30m+. No flags = clean (one tap to approve). Spec: docs/timesheet/timesheet-module-spec.md §4 (tsCheck).
import type { TimesheetEntry } from '@src/domains/attendanceTimesheet/types';

import { checkOutMinutes, daysBetween, entryEndMinutes, entryStartMinutes, formatDuration, isDerivedRow, isTimed, toMinutes } from './attendance';
import { submitPeriodTitle } from './timesheetFiling';

/** A day is short or over at 1h+. */
export const TS_FLAG = 60;
/** Time logged outside check-in / check-out counts at 30m+. */
export const TS_OUT_FLAG = 30;

export type ReviewTone = 'red' | 'amber' | 'blue';
export type ReviewFlagKind = 'short' | 'over' | 'overtime' | 'outside' | 'change';

export interface ReviewFlag {
    /** The day it's about (none for "changed after approval"). */
    date?: string;
    kind: ReviewFlagKind;
    text: string;
    tone: ReviewTone;
}

/** What the check needs to know about one day of the period. */
export interface ReviewDayInput {
    date: string;
    /** Logged minutes (entries; breaks while lunch is included; leave rows). */
    logged: number;
    /** Minutes needed (0 on weekly offs). */
    target: number;
    /** Employed that day and not in the future: the day counts. */
    counts: boolean;
    /** Before today (a short day is only flagged once it's over). */
    past: boolean;
    future: boolean;
    leave: boolean;
    /** Weekly off or holiday. */
    off: boolean;
    /** Overtime the rules suggest for the day (0 = none) and whether a request exists for it. */
    overtimeMinutes: number;
    overtimeRequested: boolean;
    /** Minutes logged outside check-in / check-out (attendance + timesheet only; 0 otherwise). */
    outsideMinutes: number;
}

export type DayCellKind = 'ok' | 'over' | 'short' | 'leave' | 'off' | 'future' | 'none';

export interface DayCell {
    date: string;
    kind: DayCellKind;
    /** "7h 30m", "6h ▼", "9h 10m ▲", "Leave", "Off", "–" or "" (a future day with nothing). */
    text: string;
    logged: number;
    target: number;
}

export interface ReviewCheck {
    logged: number;
    needed: number;
    flags: ReviewFlag[];
    cells: DayCell[];
    clean: boolean;
    change: boolean;
}

const dayText = (date: string) => submitPeriodTitle(date, date, 'DAILY');

/** Minutes of timed entries before check-in or after check-out ("outside"). Hours-only entries have no times. */
export const outsideMinutes = (entries: Pick<TimesheetEntry, 'id' | 'start' | 'end' | 'startNext' | 'endNext'>[], checkIn: string | null, checkOut: string | null, outDays = 0) => {
    if (!checkIn || !checkOut) return 0;
    const from = toMinutes(checkIn);
    const to = checkOutMinutes(checkOut, outDays);
    return entries
        .filter(e => !isDerivedRow(e.id))
        .filter(isTimed)
        .reduce((sum, e) => {
            const s = entryStartMinutes(e);
            const end = entryEndMinutes(e);
            const before = Math.max(0, Math.min(end, from) - s);
            const after = Math.max(0, end - Math.max(s, to));
            return sum + before + after;
        }, 0);
};

/** One board cell: on target / 1h+ over ▲ / 1h+ short ▼ (past days only) / leave / off / a future day. */
export const dayCell = (d: ReviewDayInput): DayCell => {
    const base = { date: d.date, logged: d.logged, target: d.target };
    if (d.leave) return { ...base, kind: 'leave', text: 'Leave' };
    if (d.future) return { ...base, kind: 'future', text: d.logged ? formatDuration(d.logged) : '' };
    if (d.off && !d.logged) return { ...base, kind: 'off', text: 'Off' };
    if (!d.counts || (!d.target && !d.logged)) return { ...base, kind: 'none', text: '–' };
    if (d.target && d.target - d.logged >= TS_FLAG && d.past) return { ...base, kind: 'short', text: `${d.logged ? formatDuration(d.logged) : '0h'} ▼` };
    if (d.target && d.logged - d.target >= TS_FLAG) return { ...base, kind: 'over', text: `${formatDuration(d.logged)} ▲` };
    return { ...base, kind: 'ok', text: formatDuration(d.logged) };
};

/**
 * tsCheck: per counted day — overtime suggested and not requested (else 1h+ over the day); a past day 1h+ short; 30m+
 * logged outside check-in / check-out. A change after approval comes first. No flags = clean.
 */
export const tsCheck = (days: ReviewDayInput[], opts: { change?: boolean } = {}): ReviewCheck => {
    const flags: ReviewFlag[] = [];
    let logged = 0;
    let needed = 0;
    days.filter(d => d.counts).forEach(d => {
        logged += d.logged;
        needed += d.target;
        const label = dayText(d.date);
        if (d.overtimeMinutes > 0 && !d.overtimeRequested) {
            flags.push({ date: d.date, kind: 'overtime', text: `${label}: ${formatDuration(d.overtimeMinutes)} overtime, not requested yet`, tone: 'amber' });
        } else if (d.target && d.logged - d.target >= TS_FLAG) {
            flags.push({ date: d.date, kind: 'over', text: `${label}: ${formatDuration(d.logged - d.target)} over the day (${formatDuration(d.logged)} logged)`, tone: 'amber' });
        }
        if (d.target && d.target - d.logged >= TS_FLAG && d.past) flags.push({ date: d.date, kind: 'short', text: `${label}: ${formatDuration(d.target - d.logged)} short`, tone: 'red' });
        if (d.outsideMinutes >= TS_OUT_FLAG) flags.push({ date: d.date, kind: 'outside', text: `${label}: ${formatDuration(d.outsideMinutes)} logged outside check-in / check-out`, tone: 'blue' });
    });
    if (opts.change) flags.unshift({ kind: 'change', text: 'Changed after it was approved', tone: 'amber' });
    return { logged, needed, flags, cells: days.map(dayCell), clean: !flags.length, change: Boolean(opts.change) };
};

/** Whole days since the period ended (0 on the day after it ends is impossible: a late period ended before today). */
export const daysLate = (periodEnd: string, today: string) => Math.max(0, daysBetween(periodEnd, today));

/** "+1h 20m" / "−45m": logged against needed. */
export const differenceText = (logged: number, needed: number) => `${logged >= needed ? '+' : '−'}${formatDuration(Math.abs(logged - needed))}`;

export interface StuckInput<T> {
    /** Who it's waiting with (a person). */
    approverId: number;
    waited: number;
    item: T;
}

/** Waiting 2+ days (or minDays) with a person, grouped by that person; each group oldest first, groups by their oldest. */
export const stuckGroups = <T>(list: StuckInput<T>[], minDays = 2) => {
    const by = new Map<number, StuckInput<T>[]>();
    list.filter(x => x.waited >= minDays).forEach(x => by.set(x.approverId, [...(by.get(x.approverId) ?? []), x]));
    return [...by.entries()]
        .map(([approverId, items]) => ({ approverId, items: [...items].sort((a, b) => b.waited - a.waited) }))
        .sort((a, b) => b.items[0].waited - a.items[0].waited || a.approverId - b.approverId);
};

/** The reminder an employee gets for a late period. */
export const remindText = (by: string, period: string, left: number) =>
    `${by} asked you to submit your timesheet for ${period}${left ? ` (${formatDuration(left)} still to log)` : ''}.`;

/** The nudge an approver gets: one notice listing everything they're holding. */
export const nudgeText = (by: string, list: { name: string; period: string }[]) =>
    `${by} asked you to review ${list.length} timesheet${list.length === 1 ? '' : 's'}: ${list.map(x => `${x.name.split(' ')[0]} (${x.period})`).join(', ')}.`;

/** The board's status note: Clean, the first reason, "2h 30m to log · 5 days late", "With Priya Nair". */
export const boardNote = (row: { waitingForYou: boolean; check: Pick<ReviewCheck, 'clean' | 'flags'>; late?: { left: number; daysLate: number } | null; waitingWith?: string | null }) => {
    if (row.waitingForYou) return row.check.clean ? 'Clean' : row.check.flags[0].text.replace(/^[^:]*: /, '');
    if (row.late) return `${row.late.left ? `${formatDuration(row.late.left)} to log · ` : ''}${row.late.daysLate} day${row.late.daysLate === 1 ? '' : 's'} late`;
    if (row.waitingWith) return `With ${row.waitingWith}`;
    return null;
};
