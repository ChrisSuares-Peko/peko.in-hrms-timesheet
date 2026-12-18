// PROTOTYPE-SETUP (Timesheet update, part 2): the timesheet reminder job (Payroll settings → Timesheet → Reminders).
// Runs every few minutes on read (like auto-submit) and from "Run reminders now (demo)". Each reminder is an in-app
// notice with an email; what was sent is remembered (atsReminders), so each goes once per step. Rules:
// src/prototype/rules/timesheetReminders.ts.
import { hasTimesheets } from '@src/prototype/rules/attendance';
import { autoSubmitOn, periodEndOf, periodLabel, submitPeriodPhrase } from '@src/prototype/rules/timesheetFiling';
import { type ReminderNotice, type ReminderPeriod, type WaitingTimesheet, approverReminders, dueReminder, lateReminders } from '@src/prototype/rules/timesheetReminders';

import { pushNote } from './atsInbox';
import { lifeOf } from './atsRequests';
import { atsWeeks, attendanceDay, employeesFor, getSettings, nowMinutes, periodDates, today, weekOf, weekWaitingWith } from './atsStore';
import { createCollection } from './persistentStore';
import { MockEmployee, findEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

/** Reminder keys sent, with the date they went. */
export const atsReminders = createCollection<Record<string, string>>('ats-ts-reminders', () => ({}));

const NOT_WORKING = ['weekly-off', 'holiday', 'on-leave', 'none'];
const OPEN = ['DRAFT', 'SENT_BACK'];

/** Days the employee works (employed, not off, not on full-day leave), and days still owed (worked, up to today, not submitted). */
export const dayChecks = (mode: DataMode, e: MockEmployee, t: string) => {
    const life = lifeOf(mode, e);
    const working = (d: string) => d >= life.dateOfJoin && (!life.exitDate || d <= life.exitDate) && !NOT_WORKING.includes(attendanceDay(mode, e, d).status);
    const owed = (d: string) => d <= t && working(d) && OPEN.includes(weekOf(mode, e, d).status);
    return { working, owed };
};

const periodOf = (mode: DataMode, e: MockEmployee, date: string): ReminderPeriod => {
    const w = weekOf(mode, e, date);
    const end = periodEndOf(w);
    return { start: w.weekStart, end, days: periodDates(w), phrase: submitPeriodPhrase(w.weekStart, end, getSettings(mode).timesheetFiling.frequency) };
};

/** Runs the reminders that are due now; returns how many notices went. */
export const runTimesheetReminders = (mode: DataMode): { sent: number } => {
    const s = getSettings(mode);
    if (!hasTimesheets(s.mode)) return { sent: 0 };
    const t = today();
    const log = atsReminders.get(mode);
    const sent = (key: string) => Boolean(log[key]);
    const notices: ReminderNotice[] = [];
    employeesFor(mode)
        .filter(e => lifeOf(mode, e).dateOfJoin <= t)
        .forEach(e => {
            const { working, owed } = dayChecks(mode, e, t);
            if (s.remDue) {
                const n = dueReminder({
                    employeeId: e.id,
                    today: t,
                    nowMinutes: nowMinutes(),
                    time: s.remDueTime,
                    period: periodOf(mode, e, t),
                    working,
                    owed,
                    autoAt: autoSubmitOn(s) ? s.timesheetApproval.submissionTime : null,
                    sent,
                });
                if (n) notices.push(n);
            }
            if (s.remLate) notices.push(...lateReminders({ employeeId: e.id, today: t, step: s.remLateDays, window: s.tsWindow, periodOf: d => periodOf(mode, e, d), owed, sent }));
        });
    if (s.timesheetApproval.enabled && s.remAppr) {
        const waiting: WaitingTimesheet[] = Object.values(atsWeeks.get(mode)).flatMap(w => {
            const e = findEmployee(w.employeeId);
            const step = e ? weekWaitingWith(mode, e, w) : null;
            if (!e || !step) return [];
            const since = w.sentAt ?? w.submittedAt ?? w.history.at(-1)?.at ?? t;
            const to = step.role === 'MANAGER' && step.approverId ? step.approverId : ('HR' as const);
            return [{ periodId: w.id, to, firstName: e.fullName.split(' ')[0], label: periodLabel(w.weekStart, periodEndOf(w)), since }];
        });
        notices.push(...approverReminders({ today: t, step: s.remApprDays, waiting, sent }));
    }
    notices.forEach(n => {
        let link: Parameters<typeof pushNote>[1]['link'] = null;
        if (n.date) link = { to: 'timesheet', date: n.date };
        else if (n.to !== 'HR') link = { to: 'team-approvals' };
        pushNote(mode, { to: n.to, kind: 'timesheet', title: n.title, text: n.text, link, email: true });
    });
    if (notices.length) atsReminders.update(mode, cur => ({ ...cur, ...Object.fromEntries(notices.flatMap(n => n.keys.map(k => [k, t]))) }));
    return { sent: notices.length };
};

const lastRun = new Map<DataMode, number>();
const EVERY_MS = 5 * 60 * 1000;

/** The server's "every few minutes" (on read in the prototype). */
export const autoRunTimesheetReminders = (mode: DataMode) => {
    const now = Date.now();
    if (now - (lastRun.get(mode) ?? 0) < EVERY_MS) return;
    lastRun.set(mode, now);
    runTimesheetReminders(mode);
};
