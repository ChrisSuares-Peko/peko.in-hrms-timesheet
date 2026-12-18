// PROTOTYPE-SETUP (Timesheet update, 18 Dec): the review screens' server side, one engine for both audiences —
//   manager (My team → Team timesheets): direct reports; approvals = what's waiting for them (Level 1, endorser, or a
//     named Level 2), even for someone outside the team;
//   Admin / HR (Payroll → Timesheet): everyone still employed; approvals = what's waiting with a team (Level 2 / HR).
// Each period gets tsCheck (rules/timesheetReview.ts): clean ones go to "Ready to approve", the rest to "Needs a look".
// Plus late weeks (Not submitted yet → Remind), weeks stuck 2+ days with a person (Admin / HR → Nudge), the week board,
// "Ask for update" on a week that isn't waiting (a note + history line, status unchanged) and the people report.
import type {
    TimesheetWeek,
    TsBoard,
    TsBoardRow,
    TsBulkResult,
    TsLateItem,
    TsPeopleReport,
    TsReviewItem,
    TsReviewQueue,
    TsStuckGroup,
} from '@src/domains/attendanceTimesheet/types';
import { RuleError, addDays, daysBetween, diffEntries, entryMins, hasTimesheets, isDerivedRow, monthDates, monthLabel, monthOf, requestState, stepName, weekDates, weekStartOf } from '@src/prototype/rules/attendance';
import { tsEditable } from '@src/prototype/rules/timesheetEngine';
import { nextAfterApproval, periodEndOf, periodLabel, submitPeriodPhrase } from '@src/prototype/rules/timesheetFiling';
import { codeNames } from '@src/prototype/rules/timesheetProjects';
import { type ReviewDayInput, TS_FLAG, boardNote, daysLate, nudgeText, outsideMinutes, remindText, stuckGroups, tsCheck } from '@src/prototype/rules/timesheetReview';

import { adminProjectHours } from './atsAdmin';
import { pushNote } from './atsInbox';
import { lifeOf } from './atsRequests';
import {
    atsOvertime,
    atsWeeks,
    employeesFor,
    entriesOn,
    getSettings,
    isProcessed,
    nowIso,
    periodDates,
    periodsBetween,
    personRef,
    saveWeek,
    timesheetDay,
    today,
    weekOf,
    weekRoute,
    weekWaitingWith,
} from './atsStore';
import { approveWeek, assertManages, combinedStatus, payrollApproveWeek, payrollSendBackWeek, payrollTimesheetQueue, sendBackWeek, teamOf, timesheetQueue } from './atsTeam';
import { dayChecks } from './atsTimesheetReminders';
import { actorOf } from '../data/ats-seed';
import { MockEmployee, findEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

/** Who is looking: a manager (their direct reports) or Admin / HR (everyone). */
export type TsViewer = { kind: 'MANAGER'; me: MockEmployee } | { kind: 'HR' };

export interface TsTarget {
    employeeId: number | string;
    weekStart: string;
}

const HR_NAME = 'Admin / HR';
const OPEN = ['DRAFT', 'SENT_BACK'];
const LATE_WEEKS = 5;
const STUCK_DAYS = 2;

const viewerName = (v: TsViewer) => (v.kind === 'MANAGER' ? v.me.fullName : HR_NAME);

/** Still employed today (people who have left aren't listed). */
const current = (mode: DataMode, e: MockEmployee) => {
    const life = lifeOf(mode, e);
    return !life.exitDate || life.exitDate >= today();
};

/** The people the viewer looks after: the manager's direct reports, or everyone. */
export const reviewPeople = (mode: DataMode, v: TsViewer) => (v.kind === 'MANAGER' ? teamOf(mode, v.me) : employeesFor(mode)).filter(e => current(mode, e));

const employee = (id: number | string) => {
    const e = findEmployee(id);
    if (!e) throw new RuleError('Employee not found.', 404);
    return e;
};

/** A manager may only act on their direct reports; Admin / HR on anyone. */
const assertInScope = (mode: DataMode, v: TsViewer, id: number | string) => {
    const e = employee(id);
    if (v.kind === 'MANAGER') assertManages(v.me, e);
    return e;
};

// ---- the check -------------------------------------------------------------------------------------------------

/** What tsCheck needs for each date (attendance, targets, overtime requests, time outside check-in / check-out). */
export const reviewDays = (mode: DataMode, e: MockEmployee, dates: string[]): ReviewDayInput[] => {
    const s = getSettings(mode);
    const t = today();
    const life = lifeOf(mode, e);
    const requested = new Set(
        s.overtimeOn ? atsOvertime.get(mode).filter(o => o.employeeId === e.id && requestState(o.trail) !== 'cancelled').map(o => o.date) : []
    );
    return dates.map(date => {
        const d = timesheetDay(mode, e, date, entriesOn(mode, e, date));
        const employed = date >= life.dateOfJoin && (!life.exitDate || date <= life.exitDate);
        const st = d.attendance.status;
        const a = d.attendance;
        return {
            date,
            logged: d.loggedMinutes,
            target: d.expectedMinutes,
            counts: employed && date <= t,
            past: date < t,
            future: date > t,
            leave: st === 'on-leave',
            off: st === 'weekly-off' || st === 'holiday',
            overtimeMinutes: s.overtimeOn ? a.overtimeMinutes : 0,
            overtimeRequested: requested.has(date),
            outsideMinutes: s.mode === 'both' && !a.open ? outsideMinutes(d.entries, a.checkIn, a.checkOut, a.outDays) : 0,
        };
    });
};

const STEP_LABEL: Partial<Record<TimesheetWeek['status'], string>> = { SUBMITTED: 'Level 1', WITH_ENDORSER: 'Endorsement', WITH_PAYROLL: 'Level 2' };

/** One period with its check (for a period waiting for someone). */
export const reviewItemOf = (mode: DataMode, e: MockEmployee, week: TimesheetWeek): TsReviewItem => {
    const end = periodEndOf(week);
    const check = tsCheck(reviewDays(mode, e, periodDates(week)), { change: week.editedAfter === 'APPROVED' && Boolean(week.baselineEntries) });
    const edited = Boolean(week.baselineEntries && week.editedAfter);
    const diff = edited ? diffEntries(week.baselineEntries ?? [], week.entries) : null;
    const touched = diff ? [...diff.added, ...diff.removed, ...diff.edited.map(x => x.after)].map(x => monthOf(x.date)) : [];
    const processed = touched.find(m => isProcessed(mode, m));
    const codes = [...new Set(week.entries.filter(x => !isDerivedRow(x.id) && x.projectCode).map(x => x.projectCode!))];
    return {
        employee: personRef(e),
        weekStart: week.weekStart,
        periodEnd: end,
        label: periodLabel(week.weekStart, end),
        status: week.status,
        loggedMinutes: check.logged,
        neededMinutes: check.needed,
        flags: check.flags,
        clean: check.clean,
        change: check.change,
        edited,
        cells: check.cells,
        codes,
        ...(processed ? { cannotApprove: 'Payroll is processed for part of this change, so it can’t be approved. Ask for an update instead.' } : {}),
        stepLabel: STEP_LABEL[week.status] ?? '',
        final: nextAfterApproval(week.status, weekRoute(mode, e, week)) === 'APPROVED',
    };
};

/** What's waiting for the viewer, each with its check (oldest first, the order "Approve and next" walks). */
export const waitingFor = (mode: DataMode, v: TsViewer): TsReviewItem[] => {
    const queue = v.kind === 'MANAGER' ? timesheetQueue(mode, v.me, 'waiting') : payrollTimesheetQueue(mode, 'waiting');
    return queue
        .map(it => {
            const e = findEmployee(it.employee.id);
            return e ? reviewItemOf(mode, e, weekOf(mode, e, it.weekStart)) : null;
        })
        .filter((x): x is TsReviewItem => Boolean(x))
        .filter(x => v.kind === 'HR' || current(mode, findEmployee(x.employee.id)!))
        .sort((a, b) => a.weekStart.localeCompare(b.weekStart) || a.employee.name.localeCompare(b.employee.name));
};

// ---- late and stuck --------------------------------------------------------------------------------------------

/**
 * Past weeks (the last five) with working days not sent (Draft / Sent back) whose period is over, inside the
 * how-far-back window; most days late first.
 */
export const lateFor = (mode: DataMode, people: MockEmployee[]): TsLateItem[] => {
    const s = getSettings(mode);
    if (!hasTimesheets(s.mode)) return [];
    const t = today();
    const thisWeek = weekStartOf(t);
    return people
        .flatMap(e => {
            const { working } = dayChecks(mode, e, t);
            return Array.from({ length: LATE_WEEKS }, (_, i) => addDays(thisWeek, -7 * (i + 1))).flatMap(ws => {
                const days = weekDates(ws).filter(d => {
                    if (d >= t || !working(d) || !tsEditable(d, t, s.tsWindow)) return false;
                    const w = weekOf(mode, e, d);
                    return OPEN.includes(w.status) && periodEndOf(w) < t;
                });
                if (!days.length) return [];
                const left = days.reduce((sum, d) => {
                    const day = timesheetDay(mode, e, d, entriesOn(mode, e, d));
                    return sum + Math.max(0, day.expectedMinutes - day.loggedMinutes);
                }, 0);
                const end = addDays(ws, 6);
                return [
                    {
                        employee: personRef(e),
                        weekStart: ws,
                        label: periodLabel(ws, end),
                        daysLate: daysLate(end, t),
                        leftMinutes: left,
                        sentBack: days.some(d => weekOf(mode, e, d).status === 'SENT_BACK'),
                    },
                ];
            });
        })
        .sort((a, b) => b.daysLate - a.daysLate || a.employee.name.localeCompare(b.employee.name));
};

/** Weeks waiting 2+ days with a person (a manager or endorser), grouped by that person, oldest first. */
export const stuckFor = (mode: DataMode, people: MockEmployee[], minDays = STUCK_DAYS): TsStuckGroup[] => {
    const ids = new Set(people.map(e => e.id));
    const t = today();
    const list = Object.values(atsWeeks.get(mode)).flatMap(w => {
        const e = findEmployee(w.employeeId);
        if (!e || !ids.has(e.id) || (w.status !== 'SUBMITTED' && w.status !== 'WITH_ENDORSER')) return [];
        const step = weekWaitingWith(mode, e, w);
        if (step?.role !== 'MANAGER' || !step.approverId) return [];
        const since = (w.sentAt ?? w.submittedAt ?? w.history.at(-1)?.at ?? t).slice(0, 10);
        const waited = daysBetween(since, t);
        return [{ approverId: step.approverId, waited, item: { employee: personRef(e), weekStart: w.weekStart, label: periodLabel(w.weekStart, periodEndOf(w)), waited } }];
    });
    return stuckGroups(list, minDays).map(g => ({
        approver: { id: g.approverId, name: findEmployee(g.approverId)?.fullName ?? 'Unknown' },
        items: g.items.map(x => x.item),
    }));
};

// ---- the queue and the board -----------------------------------------------------------------------------------

/** To approve (manager) / To sort out (Admin / HR). */
export const reviewQueue = (mode: DataMode, v: TsViewer): TsReviewQueue => {
    const s = getSettings(mode);
    const approvalOn = s.timesheetApproval.enabled;
    const people = reviewPeople(mode, v);
    const waiting = approvalOn ? waitingFor(mode, v) : [];
    return {
        approvalOn,
        ready: waiting.filter(x => x.clean),
        look: waiting.filter(x => !x.clean),
        late: lateFor(mode, people),
        ...(v.kind === 'HR' ? { stuck: approvalOn ? stuckFor(mode, people) : [] } : {}),
    };
};

/** Team timesheets (manager) / All timesheets (Admin / HR): one week, a row per person with the action that fits. */
export const reviewBoard = (mode: DataMode, v: TsViewer, date: string, opts: { department?: string; q?: string } = {}): TsBoard => {
    const s = getSettings(mode);
    const t = today();
    const ws = weekStartOf(date || addDays(t, -7));
    const days = weekDates(ws);
    const q = (opts.q ?? '').trim().toLowerCase();
    const people = reviewPeople(mode, v).filter(
        e => (!opts.department || opts.department === 'all' || e.department === opts.department) && (!q || e.fullName.toLowerCase().includes(q) || e.employeeId.toLowerCase().includes(q))
    );
    const waiting = s.timesheetApproval.enabled ? waitingFor(mode, v) : [];
    const late = lateFor(mode, people).filter(l => l.weekStart === ws);
    const rows: TsBoardRow[] = people.map(e => {
        const periods = periodsBetween(mode, e, ws, days[6]);
        const check = tsCheck(reviewDays(mode, e, days), { change: periods.some(w => w.editedAfter === 'APPROVED' && Boolean(w.baselineEntries)) });
        const item = waiting.find(x => x.employee.id === e.id && x.weekStart <= days[6] && x.periodEnd >= ws) ?? null;
        const lt = late.find(l => l.employee.id === e.id) ?? null;
        const step = periods.map(w => weekWaitingWith(mode, e, w)).find(Boolean) ?? null;
        const waitingWith = step ? stepName(step) : null;
        let action: TsBoardRow['action'] = null;
        if (item) action = 'review';
        else if (lt) action = 'remind';
        else if (ws < weekStartOf(t)) action = 'ask';
        return {
            employee: personRef(e),
            cells: check.cells,
            loggedMinutes: check.logged,
            neededMinutes: check.needed,
            status: combinedStatus(periods.map(w => w.status)),
            item,
            late: lt,
            waitingWith,
            note: boardNote({ waitingForYou: Boolean(item), check: item ?? check, late: lt ? { left: lt.leftMinutes, daysLate: lt.daysLate } : null, waitingWith }),
            action,
        };
    });
    return { weekStart: ws, days, label: periodLabel(ws, days[6]), approvalOn: s.timesheetApproval.enabled, rows };
};

// ---- actions ---------------------------------------------------------------------------------------------------

/** Approve n: each is a normal approval recorded with the viewer's name; what fails is listed with the reason. */
export const approveMany = (mode: DataMode, v: TsViewer, items: TsTarget[] | undefined): TsBulkResult => {
    if (!Array.isArray(items) || !items.length) throw new RuleError('Pick at least one timesheet.', 400);
    const result: TsBulkResult = { approved: 0, failed: [] };
    items.forEach(({ employeeId, weekStart }) => {
        try {
            const e = employee(employeeId);
            const item = reviewItemOf(mode, e, weekOf(mode, e, weekStart));
            if (item.cannotApprove) throw new RuleError(item.cannotApprove, 400);
            if (v.kind === 'MANAGER') approveWeek(mode, v.me, String(e.id), weekStart);
            else payrollApproveWeek(mode, String(e.id), weekStart);
            result.approved += 1;
        } catch (err) {
            if (!(err instanceof RuleError)) throw err;
            result.failed.push({ employeeId: Number(employeeId), weekStart, reason: err.message });
        }
    });
    return result;
};

/** Remind: a notice + email to each employee with a late week (only weeks that are still late). */
export const remindLate = (mode: DataMode, v: TsViewer, items: TsTarget[] | undefined) => {
    if (!Array.isArray(items) || !items.length) throw new RuleError('Pick at least one timesheet.', 400);
    let sent = 0;
    const failed: TsBulkResult['failed'] = [];
    items.forEach(({ employeeId, weekStart }) => {
        const e = assertInScope(mode, v, employeeId);
        const late = lateFor(mode, [e]).find(l => l.weekStart === weekStartOf(weekStart));
        if (!late) {
            failed.push({ employeeId: e.id, weekStart, reason: 'Nothing left to submit for that week.' });
            return;
        }
        const phrase = submitPeriodPhrase(late.weekStart, addDays(late.weekStart, 6), 'WEEKLY');
        pushNote(mode, { to: e.id, kind: 'timesheet', title: 'Please submit your timesheet', text: remindText(viewerName(v), phrase, late.leftMinutes), link: { to: 'timesheet', date: late.weekStart }, email: true });
        sent += 1;
    });
    return { sent, failed };
};

/**
 * Ask for update. Waiting for the viewer → send back (status Sent back, the employee notified). Any other week that has
 * started → a note to the employee and a history line; the status doesn't change.
 */
export const askForUpdate = (mode: DataMode, v: TsViewer, employeeId: number | string, weekStart: string, note: string | undefined) => {
    const text = note?.trim();
    if (!text) throw new RuleError('Add a short note so the employee knows what to change.', 400);
    const e = employee(employeeId);
    const week = weekOf(mode, e, weekStart);
    const step = weekWaitingWith(mode, e, week);
    const mine = v.kind === 'MANAGER' ? step?.role === 'MANAGER' && step.approverId === v.me.id : Boolean(step && step.role !== 'MANAGER');
    if (mine) {
        if (v.kind === 'MANAGER') sendBackWeek(mode, v.me, String(e.id), week.weekStart, text);
        else payrollSendBackWeek(mode, String(e.id), week.weekStart, text);
        return { sentBack: true };
    }
    assertInScope(mode, v, e.id);
    if (week.weekStart > today()) throw new RuleError('That week hasn’t started yet.', 400);
    const at = nowIso();
    const actor = v.kind === 'MANAGER' ? actorOf(v.me, 'MANAGER') : { id: null, name: HR_NAME, role: 'HR' as const };
    saveWeek(mode, { ...week, history: [...week.history, { at, actor, action: 'UPDATE_REQUESTED', detail: `Update requested: ${text}` }] });
    const phrase = submitPeriodPhrase(week.weekStart, periodEndOf(week), getSettings(mode).timesheetFiling.frequency);
    pushNote(mode, {
        to: e.id,
        kind: 'timesheet',
        title: 'Update requested on your timesheet',
        text: `${viewerName(v)} asked you to update your timesheet for ${phrase}: ${text}`,
        link: { to: 'timesheet', date: week.weekStart },
        email: true,
    });
    return { sentBack: false };
};

/** Nudge (Admin / HR): one notice + email to a person listing everything waiting with them for 2+ days. */
export const nudgeApprover = (mode: DataMode, approverId: number | string | undefined) => {
    const id = Number(approverId);
    const group = stuckFor(mode, reviewPeople(mode, { kind: 'HR' })).find(g => g.approver.id === id);
    if (!group) throw new RuleError('Nothing has been waiting with them for 2 days or more.', 400);
    pushNote(mode, {
        to: id,
        kind: 'timesheet',
        title: 'Timesheets waiting for you',
        text: nudgeText(HR_NAME, group.items.map(x => ({ name: x.employee.name, period: x.label }))),
        link: { to: 'team-approvals' },
        email: true,
    });
    return { sent: group.items.length };
};

// ---- reports ---------------------------------------------------------------------------------------------------

/** Reports → By person: the month up to today — logged, needed, short days (1h+), overtime, most time on, weeks approved. */
export const peopleReport = (mode: DataMode, v: TsViewer, month: string, department?: string): TsPeopleReport => {
    if (!/^\d{4}-\d{2}$/.test(month ?? '')) throw new RuleError('Pick a month.', 400);
    const s = getSettings(mode);
    const t = today();
    const thisWeek = weekStartOf(t);
    const dates = monthDates(month).filter(d => d <= t);
    const people = reviewPeople(mode, v).filter(e => !department || department === 'all' || e.department === department);
    const rows = people.map(e => {
        const days = reviewDays(mode, e, dates).filter(d => d.counts);
        const codes = new Map<string, number>();
        dates.forEach(d =>
            entriesOn(mode, e, d)
                .filter(x => !isDerivedRow(x.id) && x.projectCode)
                .forEach(x => codes.set(x.projectCode!, (codes.get(x.projectCode!) ?? 0) + entryMins(x)))
        );
        const top = [...codes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
        const weeks = [...new Set(dates.map(d => weekStartOf(d)))].filter(ws => ws < thisWeek);
        const approved = weeks.filter(ws => combinedStatus(periodsBetween(mode, e, ws, addDays(ws, 6)).map(w => w.status)) === 'APPROVED').length;
        return {
            employee: personRef(e),
            loggedMinutes: days.reduce((n, d) => n + d.logged, 0),
            neededMinutes: days.reduce((n, d) => n + d.target, 0),
            shortDays: days.filter(d => d.past && d.target && d.target - d.logged >= TS_FLAG).length,
            overtimeMinutes: days.reduce((n, d) => n + d.overtimeMinutes, 0),
            topCode: top ? { code: top, name: codeNames(s, top) } : null,
            weeksApproved: approved,
            weeks: weeks.length,
        };
    });
    return {
        month,
        monthLabel: monthLabel(month),
        approvalOn: s.timesheetApproval.enabled,
        totals: {
            loggedMinutes: rows.reduce((n, r) => n + r.loggedMinutes, 0),
            neededMinutes: rows.reduce((n, r) => n + r.neededMinutes, 0),
            overtimeMinutes: rows.reduce((n, r) => n + r.overtimeMinutes, 0),
            people: rows.length,
            withShortDays: rows.filter(r => r.shortDays).length,
        },
        rows,
    };
};

/** Reports → By project and sub code, limited to the viewer's people (Payroll's report with a people filter). */
export const teamProjectHours = (mode: DataMode, v: TsViewer, month: string, opts: { by?: string; approved?: boolean } = {}) =>
    adminProjectHours(mode, month, { ...opts, people: reviewPeople(mode, v) });
