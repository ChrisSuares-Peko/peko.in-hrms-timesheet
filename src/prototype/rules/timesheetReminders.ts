// PROTOTYPE-SETUP (Timesheet update, part 2): Payroll settings → Timesheet → Reminders (pure; the store's job sends
// them as in-app notices with an email). Each reminder has a key; the job remembers the keys it sent, so each goes
// once per step.
//   before the deadline .. on the last working day of the period, from the reminder time, if a day in it is still
//                          owed (worked, due and not submitted). Key due|employee|date
//   when late ............ N days after the period ends, and every N days after that, until it's submitted; only
//                          while the period is inside the how-far-back window. Key late|employee|start|step
//   approvers ............ a timesheet that has waited N days with the same approver, and every N days after; one
//                          notice per approver listing everything. Key appr|period|step (per timesheet)
import { displayTime } from './attendance';
import { tsEditable } from './timesheetEngine';

export type ReminderTo = number | 'HR';

export interface ReminderNotice {
    /** The keys this notice covers (one per timesheet for approvers). */
    keys: string[];
    to: ReminderTo;
    title: string;
    text: string;
    /** The date the employee's notice opens on. */
    date?: string;
}

const daysApart = (a: string, b: string) =>
    Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** A filing period: its dates and how it reads ("the week of 14–20 Dec"). */
export interface ReminderPeriod {
    start: string;
    end: string;
    days: string[];
    phrase: string;
}

/**
 * "Timesheet due today" — on the period's last working day (days off and leave don't count), once the reminder time
 * has come, while a day in it is still owed.
 */
export const dueReminder = (input: {
    employeeId: number;
    today: string;
    nowMinutes: number;
    time: string;
    period: ReminderPeriod;
    working: (date: string) => boolean;
    owed: (date: string) => boolean;
    /** The auto-submit time when auto-submit is on. */
    autoAt?: string | null;
    sent: (key: string) => boolean;
}): ReminderNotice | null => {
    const work = input.period.days.filter(input.working);
    if (!work.length || work[work.length - 1] !== input.today) return null;
    if (input.nowMinutes < toMinutes(input.time)) return null;
    if (!work.some(d => d <= input.today && input.owed(d))) return null;
    const key = `due|${input.employeeId}|${input.today}`;
    if (input.sent(key)) return null;
    return {
        keys: [key],
        to: input.employeeId,
        title: 'Timesheet due today',
        text: `Your timesheet for ${input.period.phrase} is due today${input.autoAt ? ` (auto-submit at ${displayTime(input.autoAt)})` : ''}. Log any missing time and submit it.`,
        date: input.today,
    };
};

/** How far back the late reminder looks for periods that ended (in days). */
export const LATE_LOOKBACK_DAYS = 45;

/**
 * "Timesheet not submitted" — for each period that ended `step`, 2 × `step`, … days ago and still has an owed day,
 * once per step; skipped once the whole period is older than the how-far-back window.
 */
export const lateReminders = (input: {
    employeeId: number;
    today: string;
    step: number;
    window: number;
    periodOf: (date: string) => ReminderPeriod;
    owed: (date: string) => boolean;
    sent: (key: string) => boolean;
}): ReminderNotice[] => {
    const step = Math.max(1, input.step);
    const seen = new Set<string>();
    // The periods that ended exactly i days ago (i = step … lookback), each once.
    const ended = Array.from({ length: Math.max(0, LATE_LOOKBACK_DAYS - step + 1) }, (_, k) => step + k).flatMap(i => {
        const end = addDaysIso(input.today, -i);
        const p = input.periodOf(end);
        if (p.end !== end || seen.has(p.start)) return [];
        seen.add(p.start);
        return [{ i, p }];
    });
    return ended
        .filter(({ p }) => tsEditable(p.start, input.today, input.window) || tsEditable(p.end, input.today, input.window))
        .filter(({ p }) => p.days.some(d => input.owed(d)))
        .map(({ i, p }) => ({ i, p, key: `late|${input.employeeId}|${p.start}|${Math.floor(i / step)}` }))
        .filter(({ key }) => !input.sent(key))
        .map(({ i, p, key }) => ({
            keys: [key],
            to: input.employeeId,
            title: 'Timesheet not submitted',
            text: `Your timesheet for ${p.phrase} still isn’t submitted (${i} days late). Submit it so it can be approved for payroll.`,
            date: p.days.find(d => input.owed(d)) ?? p.start,
        }));
};

/** A timesheet waiting for approval: who it's with, since when, and how it's listed ("Ananya (7–13 Dec 2026"). */
export interface WaitingTimesheet {
    periodId: string;
    to: ReminderTo;
    firstName: string;
    label: string;
    since: string;
}

/**
 * "Timesheets waiting for you" — one notice per approver for the timesheets that have waited `step`+ days with them,
 * each timesheet once per step.
 */
export const approverReminders = (input: { today: string; step: number; waiting: WaitingTimesheet[]; sent: (key: string) => boolean }): ReminderNotice[] => {
    const step = Math.max(1, input.step);
    const by = new Map<ReminderTo, { keys: string[]; lines: string[] }>();
    input.waiting.forEach(w => {
        const waited = daysApart(w.since.slice(0, 10), input.today);
        if (waited < step) return;
        const key = `appr|${w.periodId}|${Math.floor(waited / step)}`;
        if (input.sent(key)) return;
        const g = by.get(w.to) ?? { keys: [], lines: [] };
        g.keys.push(key);
        g.lines.push(`${w.firstName} (${w.label}, ${waited} days)`);
        by.set(w.to, g);
    });
    return [...by.entries()].map(([to, g]) => ({
        keys: g.keys,
        to,
        title: 'Timesheets waiting for you',
        text: `${g.lines.length} timesheet${g.lines.length === 1 ? ' has' : 's have'} waited ${step}+ days for your approval: ${g.lines.join(', ')}.`,
    }));
};

const addDaysIso = (iso: string, n: number) => {
    const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n));
    return d.toISOString().slice(0, 10);
};
