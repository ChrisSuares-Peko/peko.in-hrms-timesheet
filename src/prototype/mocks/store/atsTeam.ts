// PROTOTYPE-SETUP: ESS Service 1 — ESS - Manager "My team" (team today, timesheets, approvals), Payroll's
// level-2 queues (HR / Finance), the timesheet-status page, payroll months (process + blockers), the
// submission-day run and settings. Rules: src/prototype/rules/attendance.ts.
import type {
    ApprovalCounts,
    ApproverRole,
    AtsSettings,
    AttendanceCorrection,
    GridMarker,
    Level2Approver,
    Level2Role,
    OvertimeRequest,
    PayrollMonthStatus,
    ProfileUpdateRequest,
    QueueScope,
    RequestItem,
    SubmissionRunResult,
    TeamMonthSummary,
    TeamTodayView,
    LeavePolicy,
    LeaveRequest,
    LeaveCancellation,
    LeaveChange,
    CompOffRequest,
    TeamWeekGrid,
    TimesheetApprovalItem,
    TimesheetFilingSettings,
    TimesheetStatus,
    TimesheetStatusView,
    TimesheetWeek,
    Weekday,
    TeamAttendanceView,
    TeamLeaveView,
    ApprovalStatus,
    TeamClaimBucket,
    TeamReimbursementsView,
    ApprovalTrail,
    Level1Approver,
    LeaveEndorsement,
    ReimbursementRules,
} from '@src/domains/attendanceTimesheet/types';
import {
    RuleError,
    WEEKDAYS,
    addMonths,
    awaiting,
    decide,
    diffEntries,
    diffSummary,
    displayTime,
    displayTimeOn,
    formatDuration,
    PROJECT_CODE_RE,
    filingFieldsError,
    hasTimesheets,
    lockReasonFor,
    monthBounds,
    monthDates,
    monthLabel,
    normaliseProjectCode,
    payrollBlockers,
    profileChangeSummary,
    teamTodayCounts,
    trailLabel,
    weekDates,
    weekStartOf,
    reachedLevel2,
    isWeeklyOff,
    pendingStep,
    stepName,
    TEAM_NAME,
    approverPersonId,
    isApproverTeam,
} from '@src/prototype/rules/attendance';
import {
    applyAttendanceSwitch,
    deductionsFrom,
    extraApprovalFrom,
    locationsFrom,
    modeOf,
    rulesOf,
    sameRules,
    snapshotRules,
    switchesOf,
} from '@src/prototype/rules/attendanceSettings';
import { MATERNITY_CHILD_LABEL, daysText, eventDateLabel, eventInfoText, isMaternity, sandwichOf, shortDate, typeLabel } from '@src/prototype/rules/leave';
import { type ShortItem, activeProjectCodes, filingFieldsOf, sameTsRules, snapshotTsRules, tsExtrasOf, tsRulesFrom, tsRulesOf } from '@src/prototype/rules/timesheetEngine';
import { autoSubmitOn, isAutoSubmitDue, nextAfterApproval, periodEndOf, periodsDueForSubmission, submitPeriodPhrase } from '@src/prototype/rules/timesheetFiling';

import { notifyDispute } from './atsDisputes';
import { attendanceMonthOf, autoSubmitNote, sendWeek, timesheetMonthOf } from './atsEss';
import { pushNote } from './atsInbox';
import { applyLeaveDecision, changeBalanceLine, leaveBalanceLine } from './atsLeave';
import { applyApprovedProfile, atsProfileRequests } from './atsProfile';
import { StoredClaim, atsCompOffs, atsLeaveCancels, atsLeaveChanges, atsLeaveRequests, atsReimbursements } from './atsRequests';
import {
    atsCorrections,
    atsOvertime,
    atsPayroll,
    atsSettings,
    atsWeeks,
    attendanceDay,
    currentMonth,
    dayLabel,
    employeesFor,
    firstUnprocessedMonth,
    getSettings,
    isDayLocked,
    isProcessed,
    lastMonth,
    loggedOn,
    managerRef,
    nowIso,
    overtimeContext,
    periodDates,
    periodsBetween,
    recordOf,
    personRef,
    regroupDrafts,
    storedPeriodsOf,
    saveRecord,
    saveWeek,
    editedAfterSending,
    entriesOn,
    nowMinutes,
    timesheetDay,
    weekView,
    today,
    weekOf,
    weeksSummary,
    publicHolidayOn,
    leaveTypeName,
    openSessionBefore,
    weekRoute,
    weekWaitingWith,
    emailCcOf,
    logSettingsChange,
    isCompanyOffDay,
    activeDayOf,
} from './atsStore';
import { actorOf } from '../data/ats-seed';
import { MockEmployee, findEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

// ---- team ---------------------------------------------------------------------------------------------

export const teamOf = (mode: DataMode, manager: MockEmployee) =>
    employeesFor(mode).filter(e => e.managerEmployeeId === manager.employeeId);

/**
 * PROTOTYPE-SETUP (Settings, Slice 1): a person can open someone's timesheet / attendance when they manage them, or when
 * something of theirs is routed to that person (a request or a timesheet period, at either level).
 */
export const assertCanReview = (mode: DataMode, me: MockEmployee, employee: MockEmployee | undefined) => {
    if (!employee) throw new RuleError('Employee not found.', 404);
    if (employee.managerEmployeeId === me.employeeId) return employee;
    const mine = (st: { role: string; approverId?: number } | null | undefined) => st?.role === 'MANAGER' && st.approverId === me.id;
    const routedWeek = Object.values(atsWeeks.get(mode)).some(w => w.employeeId === employee.id && (mine(w.route?.l1) || mine(w.route?.lx) || mine(w.route?.l2)));
    const routedRequest = (['attendance', 'overtime', 'leave', 'reimbursement'] as const).some(t =>
        allRequests(mode, t, 'MANAGER').some(r => r.employee.id === employee.id && r.trail.steps.some(mine))
    );
    const s = getSettings(mode);
    const named = [...Object.values(s.level1), ...Object.values(s.level2)].includes(`person:${me.id}`);
    if (routedWeek || routedRequest || named) return employee;
    return assertManages(me, employee);
};

export const assertManages = (manager: MockEmployee, employee: MockEmployee | undefined) => {
    if (!employee || employee.managerEmployeeId !== manager.employeeId) {
        throw new RuleError('You can only view and approve your direct reports.', 403);
    }
    return employee;
};

export const teamToday = (mode: DataMode, manager: MockEmployee): TeamTodayView => {
    const t = today();
    const rows = teamOf(mode, manager).map(e => {
        // PROTOTYPE-SETUP (Attendance module): someone still on last night's night shift shows that session.
        const session = activeDayOf(mode, e);
        const d = attendanceDay(mode, e, session);
        return {
            employee: personRef(e),
            email: e.email,
            ...(d.shiftText ? { shiftText: d.shiftText } : {}),
            ...(session !== t ? { sessionDate: session } : {}),
            lateMinutes: d.lateMinutes,
            ...(d.auto ? { auto: true } : {}),
            ...(d.inEdited ? { inEdited: d.inEdited } : {}),
            ...(d.outEdited ? { outEdited: d.outEdited } : {}),
            status: d.status,
            ...(d.label ? { label: d.label } : {}),
            checkIn: d.checkIn,
            checkOut: d.checkOut,
            minutesAtWork: d.minutesAtWork,
            loggedMinutesToday: loggedOn(mode, e, t),
            // PROTOTYPE-SETUP (My team, Slice 4): breaks, a next-day check-out, an earlier day still checked in.
            outDays: d.outDays,
            breaks: { count: d.breaks.length, minutes: d.breakMinutes, onBreak: d.onBreak },
            ...(() => {
                const open = openSessionBefore(mode, e, session);
                return open?.checkIn && !d.checkIn && open.date !== session ? { openFrom: { date: open.date, checkIn: open.checkIn } } : {};
            })(),
        };
    });
    return { date: t, counts: teamTodayCounts(rows.map(r => r.status)), rows };
};

const markerFor = (status: string, date: string, logged: number, expected: number): GridMarker | undefined => {
    if (status === 'on-leave') return 'leave';
    if (status === 'holiday') return 'holiday';
    if (status === 'weekly-off') return 'off';
    if (date < today() && expected > 0 && logged === 0) return 'nothing-logged';
    return undefined;
};

/**
 * PROTOTYPE-SETUP (Timesheet filing): one status for the filing periods a calendar week touches (daily filing: up to
 * seven) — the one that needs attention first: sent back, then draft, then submitted (with the manager, the endorser,
 * Payroll), else approved.
 */
export const combinedStatus = (statuses: TimesheetStatus[]): TimesheetStatus =>
    (['SENT_BACK', 'DRAFT', 'SUBMITTED', 'WITH_ENDORSER', 'WITH_PAYROLL'] as TimesheetStatus[]).find(x => statuses.includes(x)) ?? 'APPROVED';

export const teamWeekGrid = (mode: DataMode, manager: MockEmployee, weekStart: string): TeamWeekGrid => weekGridOf(mode, teamOf(mode, manager), weekStart);

/** PROTOTYPE-SETUP (Payroll admin, Slice 2): the week grid for any list of people (My team, or everyone for Payroll). */
export const weekGridOf = (mode: DataMode, people: MockEmployee[], weekStart: string): TeamWeekGrid => {
    const ws = weekStartOf(weekStart);
    const days = weekDates(ws);
    return {
        weekStart: ws,
        days,
        rows: people.map(e => {
            const periods = periodsBetween(mode, e, ws, days[6]);
            const cells = days.map(date => {
                const d = timesheetDay(mode, e, date, entriesOn(mode, e, date));
                const marker = markerFor(d.attendance.status, date, d.loggedMinutes, d.expectedMinutes);
                return { date, loggedMinutes: d.loggedMinutes, ...(marker ? { marker } : {}), extraMinutes: d.attendance.overtimeMinutes };
            });
            return {
                employee: personRef(e),
                days: cells,
                totalMinutes: cells.reduce((s, c) => s + c.loggedMinutes, 0),
                extraMinutes: cells.reduce((s, c) => s + c.extraMinutes, 0),
                status: combinedStatus(periods.map(w => w.status)),
                changePending: periods.some(editedAfterSending),
            };
        }),
    };
};

export const teamMonthSummary = (mode: DataMode, manager: MockEmployee, month: string): TeamMonthSummary => monthSummaryOf(mode, teamOf(mode, manager), month);

/** PROTOTYPE-SETUP (Payroll admin, Slice 2): the month summary for any list of people. */
export const monthSummaryOf = (mode: DataMode, people: MockEmployee[], month: string): TeamMonthSummary => {
    const t = today();
    return {
        month,
        monthLabel: monthLabel(month),
        rows: people.map(e => {
            const days = monthDates(month).map(date => timesheetDay(mode, e, date, entriesOn(mode, e, date)));
            return {
                employee: personRef(e),
                loggedMinutes: days.reduce((s, d) => s + d.loggedMinutes, 0),
                daysNothingLogged: days.filter(d => d.date < t && d.expectedMinutes > 0 && d.loggedMinutes === 0).length,
                extraMinutes: days.reduce((s, d) => s + d.attendance.overtimeMinutes, 0),
                weeks: weeksSummary(mode, e, month),
            };
        }),
    };
};

// ---- timesheet approvals (manager) -------------------------------------------------------------------

const weekItem = (mode: DataMode, e: MockEmployee, week: TimesheetWeek, viewer: 'MANAGER' | 'PAYROLL' = 'MANAGER', viewerId?: number): TimesheetApprovalItem => {
    // PROTOTYPE-SETUP (Settings, Slice 1): waiting for you = with you (a person) / with a team (Payroll).
    const ww = weekWaitingWith(mode, e, week);
    const forPerson = viewerId !== undefined ? ww?.role === 'MANAGER' && ww.approverId === viewerId : week.status === 'SUBMITTED';
    const days = periodDates(week).map(d => timesheetDay(mode, e, d, week.entries));
    const edited = week.baselineEntries && week.editedAfter ? diffEntries(week.baselineEntries, week.entries) : null;
    return {
        kind: 'TIMESHEET',
        id: week.id,
        weekId: week.id,
        weekStart: week.weekStart,
        periodEnd: periodEndOf(week),
        employee: personRef(e),
        at: week.decision?.at ?? week.submittedAt ?? '',
        status: week.status,
        loggedMinutes: days.reduce((s, d) => s + d.loggedMinutes, 0),
        expectedMinutes: days.reduce((s, d) => s + d.expectedMinutes, 0),
        ...(week.decision?.comment ? { reason: week.decision.comment } : {}),
        // PROTOTYPE-SETUP (Final batch, Slice 1): edited after it was sent / approved — "What changed".
        ...(edited ? { editedAfter: week.editedAfter, diffSummary: diffSummary(edited) } : {}),
        ...(week.managerDecision ? { approvedBy: week.managerDecision.by.name } : {}),
        ...(ww ? { waitingWith: stepName(ww), pendingLevel: ww.level } : {}),
        waitingForYou: viewer === 'MANAGER' ? Boolean(forPerson) : Boolean(ww && ww.role !== 'MANAGER'),
    };
};

/** The manager's timesheet queue: waiting = with the manager; all = everything that has been sent. */
export const timesheetQueue = (mode: DataMode, manager: MockEmployee, scope: QueueScope): TimesheetApprovalItem[] => {
    // PROTOTYPE-SETUP (Settings, Slice 1): waiting = with this person (level 1 or 2); all = the team's sent periods and any
    // routed to them.
    const team = teamOf(mode, manager);
    const ids = new Set(team.map(e => e.id));
    const routedToMe = (e: MockEmployee, w: TimesheetWeek) => {
        const r = weekRoute(mode, e, w);
        return [r.l1, r.lx, r.l2].some(st => st?.role === 'MANAGER' && st.approverId === manager.id);
    };
    return Object.values(atsWeeks.get(mode))
        .map(w => ({ w, e: findEmployee(w.employeeId)! }))
        .filter(({ e }) => Boolean(e))
        .map(({ w, e }) => ({ w, e, item: weekItem(mode, e, w, 'MANAGER', manager.id) }))
        .filter(({ w, e, item }) =>
            scope === 'waiting' ? item.waitingForYou : (ids.has(w.employeeId) || routedToMe(e, w)) && (w.status !== 'DRAFT' || Boolean(w.submittedAt))
        )
        .map(({ item }) => item)
        .sort((a, b) => Number(b.waitingForYou) - Number(a.waitingForYou) || b.at.localeCompare(a.at));
};

const NOT_WAITING = 'This timesheet is no longer waiting for your approval — refresh the list.';

/** PROTOTYPE-SETUP (Timesheet update, 18 Dec): a period sent back → the employee gets a notice and an email. */
const notifySentBack = (mode: DataMode, e: MockEmployee, week: TimesheetWeek, by: string, note: string) =>
    pushNote(mode, {
        to: e.id,
        kind: 'timesheet',
        title: 'Timesheet sent back',
        text: `${by} asked you to update your timesheet for ${submitPeriodPhrase(week.weekStart, periodEndOf(week), getSettings(mode).timesheetFiling.frequency)}: ${note}`,
        link: { to: 'timesheet', date: week.weekStart },
        email: true,
    });

/** PROTOTYPE-SETUP (Settings, Slice 1): a period waiting with this person (level 1 or level 2). */
const memberWeek = (mode: DataMode, manager: MockEmployee, employeeId: number | string, weekStart: string) => {
    const e = findEmployee(employeeId);
    if (!e) throw new RuleError('Employee not found.', 404);
    const week = weekOf(mode, e, weekStart);
    const ww = weekWaitingWith(mode, e, week);
    if (!(ww?.role === 'MANAGER' && ww.approverId === manager.id)) {
        assertManages(manager, e);
        throw new RuleError(NOT_WAITING);
    }
    return { e, week, level: ww.level };
};

/**
 * PROTOTYPE-SETUP (Final batch, Slice 1): the manager approves → on to Payroll (level 2), or approved when the company
 * has no level 2 for timesheets.
 */
export const approveWeek = (mode: DataMode, manager: MockEmployee, employeeId: string, weekStart: string, comment?: string) => {
    const { e, week, level } = memberWeek(mode, manager, employeeId, weekStart);
    const at = nowIso();
    const note = comment?.trim();
    const decision = { by: actorOf(manager, 'MANAGER'), at, ...(note ? { comment: note } : {}) };
    // PROTOTYPE-SETUP (Settings, Slice 1): level 1 → on to level 2 (as recorded), or approved; level 2 is final.
    // PROTOTYPE-SETUP (Timesheet update, part 2): Level 1 → the endorser (extra approval) first, when there is one.
    const route = weekRoute(mode, e, week);
    const next = nextAfterApproval(week.status, route);
    const to = { WITH_ENDORSER: route.lx, WITH_PAYROLL: route.l2 }[next as 'WITH_ENDORSER' | 'WITH_PAYROLL'] ?? null;
    const first = week.status === 'SUBMITTED' && level === 1;
    let what = 'Approved';
    if (week.status === 'WITH_ENDORSER') what = 'Endorsed';
    saveWeek(mode, {
        ...week,
        status: next,
        ...(first ? { managerDecision: decision } : {}),
        decision,
        ...(to ? { sentAt: at } : {}),
        ...(next === 'APPROVED' ? { approvedEntries: week.entries, baselineEntries: null, editedAfter: undefined } : {}),
        history: [...week.history, { at, actor: actorOf(manager, 'MANAGER'), action: 'APPROVED', detail: `${to ? `${what}, sent to ${stepName(to)}` : what}${note ? ` — ${note}` : ''}` }],
    });
    return weekItem(mode, e, weekOf(mode, e, week.weekStart), 'MANAGER', manager.id);
};

export const sendBackWeek = (mode: DataMode, manager: MockEmployee, employeeId: string, weekStart: string, comment?: string) => {
    const { e, week } = memberWeek(mode, manager, employeeId, weekStart);
    const note = comment?.trim();
    if (!note) throw new RuleError('Add a short note so the employee knows what to fix.', 400);
    const at = nowIso();
    saveWeek(mode, {
        ...week,
        status: 'SENT_BACK',
        sentBackBy: 'MANAGER',
        decision: { by: actorOf(manager, 'MANAGER'), at, comment: note },
        history: [...week.history, { at, actor: actorOf(manager, 'MANAGER'), action: 'SENT_BACK', detail: `Update requested: ${note}` }],
    });
    notifySentBack(mode, e, week, manager.fullName, note);
    return weekItem(mode, e, weekOf(mode, e, week.weekStart), 'MANAGER', manager.id);
};

// ---- timesheets at level 2: Payroll (PROTOTYPE-SETUP: Final batch, Slice 1) ------------------------------

const PAYROLL_ACTOR = { id: null, name: 'Admin / HR', role: 'HR' as const };

/** "Timesheets waiting for Payroll" (waiting) or every timesheet that has reached Payroll (all). */
export const payrollTimesheetQueue = (mode: DataMode, scope: QueueScope): TimesheetApprovalItem[] =>
    Object.values(atsWeeks.get(mode))
        .map(w => weekItem(mode, findEmployee(w.employeeId)!, w, 'PAYROLL'))
        .filter(it => (scope === 'waiting' ? it.waitingForYou : it.waitingForYou || it.status === 'WITH_PAYROLL' || Boolean(it.approvedBy) || it.status === 'APPROVED'))
        .sort((a, b) => Number(b.waitingForYou) - Number(a.waitingForYou) || b.at.localeCompare(a.at));

/** The period Payroll is reviewing (read-only; no manager check). */
export const payrollWeekView = (mode: DataMode, employeeId: string | number, date: string) => {
    const e = findEmployee(employeeId);
    if (!e) throw new RuleError('Employee not found.', 404);
    return weekView(mode, e, date, { readOnly: true, viewer: 'TEAM' });
};

/** PROTOTYPE-SETUP (Final batch, Slice 4): the month view for Payroll's review screen. */
export const payrollMonthView = (mode: DataMode, employeeId: string | number, month: string) => {
    const e = findEmployee(employeeId);
    if (!e) throw new RuleError('Employee not found.', 404);
    return timesheetMonthOf(mode, e, month);
};

const payrollWeek = (mode: DataMode, employeeId: string, weekStart: string) => {
    const e = findEmployee(employeeId);
    if (!e) throw new RuleError('Employee not found.', 404);
    const week = weekOf(mode, e, weekStart);
    // PROTOTYPE-SETUP (Settings, Slice 1): waiting with a team (level 1 or level 2) — not with a person.
    const ww = weekWaitingWith(mode, e, week);
    if (!ww || ww.role === 'MANAGER') throw new RuleError('This timesheet is no longer waiting for Payroll — refresh the list.');
    return { e, week, step: ww };
};

/** Payroll's final approval: the version approved becomes the baseline for any later edit. */
export const payrollApproveWeek = (mode: DataMode, employeeId: string, weekStart: string, comment?: string) => {
    const { e, week, step } = payrollWeek(mode, employeeId, weekStart);
    const at = nowIso();
    const note = comment?.trim();
    const actor = { ...PAYROLL_ACTOR, name: stepName(step) };
    const decision = { by: actor, at, ...(note ? { comment: note } : {}) };
    // PROTOTYPE-SETUP (Settings, Slice 1): a team at level 1 passes it on to level 2 (as recorded); level 2 is final.
    // PROTOTYPE-SETUP (Timesheet update, part 2): or to the endorser first (extra approval).
    const route = weekRoute(mode, e, week);
    const next = nextAfterApproval(week.status, route);
    const to = { WITH_ENDORSER: route.lx, WITH_PAYROLL: route.l2 }[next as 'WITH_ENDORSER' | 'WITH_PAYROLL'] ?? null;
    if (to) {
        saveWeek(mode, {
            ...week,
            status: next,
            managerDecision: decision,
            decision,
            sentAt: at,
            history: [...week.history, { at, actor, action: 'APPROVED', detail: `Approved, sent to ${stepName(to)}${note ? ` — ${note}` : ''}` }],
        });
        return weekItem(mode, e, weekOf(mode, e, week.weekStart), 'PAYROLL');
    }
    saveWeek(mode, {
        ...week,
        status: 'APPROVED',
        approvedEntries: week.entries,
        baselineEntries: null,
        editedAfter: undefined,
        ...(step.level === 1 ? { managerDecision: decision } : {}),
        decision,
        history: [...week.history, { at, actor, action: 'APPROVED', detail: `Approved by ${stepName(step)}${note ? ` — ${note}` : ''}` }],
    });
    return weekItem(mode, e, weekOf(mode, e, week.weekStart), 'PAYROLL');
};

export const payrollSendBackWeek = (mode: DataMode, employeeId: string, weekStart: string, comment?: string) => {
    const { e, week, step } = payrollWeek(mode, employeeId, weekStart);
    const note = comment?.trim();
    if (!note) throw new RuleError('Add a short note so the employee knows what to fix.', 400);
    const at = nowIso();
    const actor = { ...PAYROLL_ACTOR, name: stepName(step) };
    saveWeek(mode, {
        ...week,
        status: 'SENT_BACK',
        sentBackBy: 'PAYROLL',
        decision: { by: actor, at, comment: note },
        history: [...week.history, { at, actor, action: 'SENT_BACK', detail: `Update requested: ${note}` }],
    });
    notifySentBack(mode, e, week, actor.name, note);
    return weekItem(mode, e, weekOf(mode, e, week.weekStart), 'PAYROLL');
};

// ---- attendance & overtime requests (manager and level 2) ---------------------------------------------

/**
 * PROTOTYPE-SETUP (Overview, Slice 1): 'profile' = profile updates (HR only, never in a manager's queue).
 * PROTOTYPE-SETUP (Final batch, Slice 1): 'leave' (manager → HR) and 'reimbursement' (manager → Admin).
 */
export type RequestType = 'attendance' | 'overtime' | 'profile' | 'leave' | 'reimbursement';

const correctionItem = (mode: DataMode, c: AttendanceCorrection, viewer: ApproverRole): RequestItem | null => {
    const e = findEmployee(c.employeeId);
    if (!e) return null;
    const fmt = (v: string | null) => (v ? displayTime(v) : '—');
    const fmtOut = (v: string | null, days: number) => (v ? displayTimeOn(v, days) : 'not checked out');
    // PROTOTYPE-SETUP (HR rules, Slice 1): next-day check-outs read "5:00 AM (next day)".
    const changes = [
        c.requested.checkIn !== c.current.checkIn && `Check-in ${fmt(c.current.checkIn)} → ${fmt(c.requested.checkIn)}`,
        (c.requested.checkOut !== c.current.checkOut || c.requested.outDays !== c.current.outDays) &&
            `Check-out ${fmtOut(c.current.checkOut, c.current.outDays)} → ${fmtOut(c.requested.checkOut, c.requested.outDays)}`,
    ].filter(Boolean);
    const blocked = c.trail.status.startsWith('PENDING') && isDayLocked(mode, c.date) ? lockReasonFor(c.date) : undefined;
    return {
        type: 'attendance',
        id: c.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: `Attendance dispute · ${dayLabel(c.date)}`,
        detail: changes.join(' · ') || 'No time change',
        notes: c.reason,
        at: c.createdAt,
        trail: c.trail,
        statusLabel: trailLabel(c.trail),
        correction: { current: c.current, requested: c.requested },
        ...(blocked ? { blockedReason: blocked } : {}),
        waitingForYou: awaiting(c.trail) === viewer,
    };
};

const overtimeItem = (mode: DataMode, o: OvertimeRequest, viewer: ApproverRole): RequestItem | null => {
    const e = findEmployee(o.employeeId);
    if (!e) return null;
    return {
        type: 'overtime',
        id: o.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: `${o.kind === 'planned' ? 'Planned' : 'Worked'} overtime · ${formatDuration(o.minutes)} on ${dayLabel(o.date)}`,
        detail: o.description,
        at: o.createdAt,
        trail: o.trail,
        statusLabel: trailLabel(o.trail),
        overtimeContext: overtimeContext(mode, e, o.date),
        ...(o.trail.status.startsWith('PENDING') && isDayLocked(mode, o.date) ? { blockedReason: lockReasonFor(o.date) } : {}),
        waitingForYou: awaiting(o.trail) === viewer,
    };
};

const profileItem = (p: ProfileUpdateRequest, viewer: ApproverRole): RequestItem | null => {
    const e = findEmployee(p.employeeId);
    if (!e) return null;
    return {
        type: 'profile',
        id: p.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: 'Profile update · Personal details',
        detail: profileChangeSummary(p.changes),
        at: p.createdAt,
        trail: p.trail,
        statusLabel: trailLabel(p.trail),
        profile: { changes: p.changes },
        waitingForYou: awaiting(p.trail) === viewer,
    };
};

const halfText = (half: LeaveRequest['half'], multi: boolean) => (half ? ` (${half === 'FIRST' ? 'first' : 'second'} half${multi ? ' of each day' : ''})` : '');

const leaveStatusLabel = (l: LeaveRequest) => {
    if (l.withdrawn) return 'Withdrawn';
    return l.cancellation && l.trail.status === 'CANCELLED' ? 'Cancelled' : trailLabel(l.trail);
};

/** Per-event leave: "Up to 7 days per event · Date of birth or adoption: Tue 3 Nov"; Maternity adds the child
 *  (PROTOTYPE-SETUP: Leave settings rework — the approver checks it). */
const eventLineOf = (mode: DataMode, l: Pick<LeaveRequest, 'type' | 'eventDate' | 'child'>) => {
    const t = getSettings(mode).leavePolicy.types.find(x => x.id === l.type);
    if (!t || t.kind !== 'event') return null;
    const child = isMaternity(t) && l.child ? ` · ${MATERNITY_CHILD_LABEL[l.child]}` : '';
    return `${eventInfoText(t, l.child)}${l.eventDate ? ` · ${eventDateLabel(t)}: ${shortDate(l.eventDate)}` : ''}${child}`;
};

/** PROTOTYPE-SETUP (Leave module): a leave request; while it waits, the balance line ("Annual: 7 available now · 6.5 after this"). */
const leaveItem = (mode: DataMode, l: LeaveRequest, viewer: ApproverRole, cache?: Parameters<typeof leaveBalanceLine>[2]): RequestItem | null => {
    const e = findEmployee(l.employeeId);
    if (!e) return null;
    const when = `${l.end > l.start ? `${dayLabel(l.start)} – ${dayLabel(l.end)}` : dayLabel(l.start)}${halfText(l.half, l.end > l.start)}`;
    const balance = l.trail.status.startsWith('PENDING') ? leaveBalanceLine(mode, l, cache) : undefined;
    return {
        type: 'leave',
        leaveKind: 'leave',
        id: l.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: `${typeLabel(leaveTypeName(mode, l.type))} · ${when}`,
        detail: [
            `${daysText(l.days)} of leave${l.half ? ' (half days)' : ''}`,
            l.addedByHr ? 'Added by HR' : '',
            l.lossOfPayDays ? `${daysText(l.lossOfPayDays)} loss of pay` : '',
        ]
            .filter(Boolean)
            .join(' · '),
        leave: { start: l.start, end: l.end, half: l.half ?? null },
        ...(balance && !l.lop ? { leaveBalance: balance } : {}),
        // PROTOTYPE-SETUP (Leave policy settings): loss of pay and per-event leave have no balance line.
        ...(l.lop ? { unpaid: true } : {}),
        ...(eventLineOf(mode, l) ? { eventLine: eventLineOf(mode, l)! } : {}),
        ...(l.proof ? { document: l.proof.name } : {}),
        notes: l.reason,
        at: l.createdAt,
        trail: l.trail,
        statusLabel: leaveStatusLabel(l),
        waitingForYou: awaiting(l.trail) === viewer,
    };
};

/** PROTOTYPE-SETUP (Leave module): a request to cancel approved leave (same approvers as leave). */
const cancelItem = (mode: DataMode, c: LeaveCancellation, viewer: ApproverRole): RequestItem | null => {
    const e = findEmployee(c.employeeId);
    if (!e) return null;
    const original = atsLeaveRequests.get(mode).find(l => l.id === c.leaveId);
    const started = Boolean(original && original.start < c.from);
    return {
        type: 'leave',
        leaveKind: 'cancel',
        id: c.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: `Leave cancellation · ${typeLabel(leaveTypeName(mode, c.type))}, ${c.to > c.from ? `${dayLabel(c.from)} – ${dayLabel(c.to)}` : dayLabel(c.from)}`,
        detail: `${daysText(c.days)} back to the balance${started ? ` · the days before ${dayLabel(c.from)} stay as leave` : ''}`,
        notes: c.reason,
        at: c.createdAt,
        trail: c.trail,
        statusLabel: c.withdrawn ? 'Withdrawn' : trailLabel(c.trail),
        waitingForYou: awaiting(c.trail) === viewer,
    };
};

/**
 * PROTOTYPE-SETUP (Leave module): a request to change approved leave (same approvers as leave). The title is the new
 * leave, the detail says what it was; the original stays until this is approved. While it waits, the balance line.
 */
const changeItem = (mode: DataMode, c: LeaveChange, viewer: ApproverRole): RequestItem | null => {
    const e = findEmployee(c.employeeId);
    if (!e) return null;
    const range = (start: string, end: string, half: LeaveChange['half']) => `${end > start ? `${dayLabel(start)} – ${dayLabel(end)}` : dayLabel(start)}${halfText(half, end > start)}`;
    const balance = c.trail.status.startsWith('PENDING') ? changeBalanceLine(mode, c) : undefined;
    return {
        type: 'leave',
        leaveKind: 'change',
        id: c.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: `Leave change · ${typeLabel(leaveTypeName(mode, c.type))} · ${range(c.start, c.end, c.half)}`,
        detail: `${daysText(c.days)} of leave · was ${typeLabel(leaveTypeName(mode, c.was.type))}, ${range(c.was.start, c.was.end, c.was.half)} (${daysText(c.was.days)}) · the approved leave stays until this is approved`,
        leave: { start: c.start, end: c.end, half: c.half ?? null },
        ...(balance ? { leaveBalance: balance } : {}),
        ...(eventLineOf(mode, c) ? { eventLine: eventLineOf(mode, c)! } : {}),
        ...(c.proof ? { document: c.proof.name } : {}),
        notes: c.reason,
        at: c.createdAt,
        trail: c.trail,
        statusLabel: c.withdrawn ? 'Withdrawn' : trailLabel(c.trail),
        waitingForYou: awaiting(c.trail) === viewer,
    };
};

/** PROTOTYPE-SETUP (Leave module): comp off for a worked weekly off or public holiday (same approvers as leave). */
const compOffItem = (mode: DataMode, c: CompOffRequest, viewer: ApproverRole): RequestItem | null => {
    const e = findEmployee(c.employeeId);
    if (!e) return null;
    const day = publicHolidayOn(mode, c.date) ?? 'weekly off';
    return {
        type: 'leave',
        leaveKind: 'compoff',
        id: c.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: `Comp off · worked ${shortDate(c.date)} (${day})`,
        detail: `${formatDuration(c.workedMinutes)} worked → ${daysText(c.days)} of comp off`,
        notes: c.reason,
        at: c.createdAt,
        trail: c.trail,
        statusLabel: c.withdrawn ? 'Withdrawn' : trailLabel(c.trail),
        waitingForYou: awaiting(c.trail) === viewer,
    };
};

const claimItem = (c: StoredClaim, viewer: ApproverRole): RequestItem | null => {
    const e = findEmployee(c.employeeId);
    if (!e) return null;
    return {
        type: 'reimbursement',
        id: c.id,
        employee: personRef(e),
        manager: managerRef(e),
        title: `Reimbursement · ₹${c.totalPay.toLocaleString('en-IN')} · ${c.category}`,
        detail: `${c.expenseDetails} · ${dayLabel(c.expenseDate)}`,
        at: c.createdAt,
        trail: c.trail,
        statusLabel: trailLabel(c.trail),
        waitingForYou: awaiting(c.trail) === viewer,
    };
};

const itemsOf = (mode: DataMode, type: RequestType, viewer: ApproverRole) => {
    if (type === 'attendance') return atsCorrections.get(mode).map(c => correctionItem(mode, c, viewer));
    if (type === 'profile') return atsProfileRequests.get(mode).map(p => profileItem(p, viewer));
    if (type === 'leave') {
        // PROTOTYPE-SETUP (Leave module): leave, leave cancellations and comp off share the leave approvers and queues.
        const cache = new Map();
        return [
            ...atsLeaveRequests.get(mode).map(l => leaveItem(mode, l, viewer, cache)),
            ...atsLeaveCancels.get(mode).filter(c => !c.withdrawn).map(c => cancelItem(mode, c, viewer)),
            ...atsLeaveChanges.get(mode).filter(c => !c.withdrawn).map(c => changeItem(mode, c, viewer)),
            ...atsCompOffs.get(mode).filter(c => !c.withdrawn).map(c => compOffItem(mode, c, viewer)),
        ];
    }
    if (type === 'reimbursement') return atsReimbursements.get(mode).map(c => claimItem(c, viewer));
    return atsOvertime.get(mode).map(o => overtimeItem(mode, o, viewer));
};

export const allRequests = (mode: DataMode, type: RequestType, viewer: ApproverRole): RequestItem[] =>
    itemsOf(mode, type, viewer)
        .filter((x): x is RequestItem => x !== null)
        .map(x => {
            const p = pendingStep(x.trail);
            return p ? { ...x, pendingLevel: p.level } : x;
        });

const byWaitingThenNewest = (a: RequestItem, b: RequestItem) =>
    Number(b.waitingForYou) - Number(a.waitingForYou) || b.at.localeCompare(a.at);

/** PROTOTYPE-SETUP (Settings, Slice 1): is this request waiting with this person (at either level)? */
export const waitingWithPerson = (trail: ApprovalTrail, personId: number) => {
    const p = pendingStep(trail);
    return Boolean(p && p.role === 'MANAGER' && p.approverId === personId);
};

export const teamRequests = (mode: DataMode, manager: MockEmployee, type: RequestType, scope: QueueScope) => {
    // PROTOTYPE-SETUP (Settings, Slice 1): waiting = with this person (their reports' requests, or any routed to them at
    // level 1 or 2); all = their team's requests plus any routed to them.
    const ids = new Set(teamOf(mode, manager).map(e => e.id));
    const routedToMe = (r: RequestItem) => r.trail.steps.some(st => st.role === 'MANAGER' && st.approverId === manager.id);
    const list = allRequests(mode, type, 'MANAGER')
        .filter(r => r.trail.status !== 'CANCELLED')
        .map(r => ({ ...r, waitingForYou: waitingWithPerson(r.trail, manager.id) }))
        .filter(r => (scope === 'all' ? ids.has(r.employee.id) || routedToMe(r) : r.waitingForYou))
        .sort(byWaitingThenNewest);
    if (type !== 'leave') return list;
    // PROTOTYPE-SETUP (Leave & team, Slice 4): who else on the requester's team is off then, for the clash chip.
    const approved = atsLeaveRequests.get(mode).filter(l => l.trail.status === 'APPROVED' && !l.withdrawn);
    return list.map(r => {
        if (!r.leave) return r;
        const { start, end } = r.leave;
        const boss = findEmployee(r.employee.id)?.managerEmployeeId;
        const names = approved
            .filter(l => findEmployee(l.employeeId)?.managerEmployeeId === boss)
            .filter(l => l.employeeId !== r.employee.id && l.start <= end && l.end >= start)
            .map(l => findEmployee(l.employeeId)?.fullName.split(' ')[0] ?? '')
            .filter(Boolean);
        return { ...r, leave: { ...r.leave, alsoOff: [...new Set(names)] } };
    });
};

// ---- team reimbursements (PROTOTYPE-SETUP: Leave & team, Slice 4) ------------------------------------------

const LEVEL2_NAME: Record<string, string> = { PAYROLL: 'Admin / HR', HR: 'Admin / HR', ADMIN: 'Admin / HR', FINANCE: 'Admin / HR', NONE: 'Admin / HR', MANAGER: 'the reporting manager' };

const claimBucket = (status: ApprovalStatus): TeamClaimBucket | null => {
    // PROTOTYPE-SETUP (Settings, Slice 1): pending with someone else (another person, or a team).
    if (status.startsWith('PENDING')) return 'l2';
    if (status === 'UPDATE_REQUESTED') return 'upd';
    if (status === 'APPROVED') return 'ok';
    if (status === 'REJECTED') return 'no';
    return null;
};

/**
 * My team → Team reimbursements: the direct reports' claims for a month (by expense date; withdrawn ones left out) —
 * totals (claimed, waiting for the manager, with level 2, approved), each person's count and total, and the claims.
 */
export const teamReimbursements = (mode: DataMode, manager: MockEmployee, month: string): TeamReimbursementsView => {
    if (!/^\d{4}-\d{2}$/.test(month ?? '')) throw new RuleError('Pick a month.', 400);
    const team = teamOf(mode, manager);
    const ids = new Set(team.map(e => e.id));
    // PROTOTYPE-SETUP (Settings, Slice 2): the team's claims, plus any routed to this person.
    const routedToMe = (c: StoredClaim) => c.trail.steps.some(st => st.role === 'MANAGER' && st.approverId === manager.id);
    const claims = atsReimbursements
        .get(mode)
        .filter(c => (ids.has(c.employeeId) || routedToMe(c)) && !c.withdrawn && c.expenseDate.slice(0, 7) === month)
        .flatMap(c => {
            const mine = waitingWithPerson(c.trail, manager.id);
            const bucket = mine ? 'you' : claimBucket(c.trail.status);
            const base = claimItem(c, 'MANAGER');
            const item = base && { ...base, waitingForYou: mine };
            return bucket && item ? [{ item, amount: c.totalPay, date: c.expenseDate.slice(0, 10), bucket }] : [];
        })
        .sort((a, b) => Number(b.bucket === 'you') - Number(a.bucket === 'you') || b.date.localeCompare(a.date));
    const sum = (list: typeof claims) => ({ amount: list.reduce((n, c) => n + c.amount, 0), count: list.length });
    const of = (b: TeamClaimBucket) => claims.filter(c => c.bucket === b);
    return {
        month,
        level2Label: LEVEL2_NAME[getSettings(mode).level2.reimbursement] ?? 'Admin',
        totals: { claimed: sum(claims), waiting: sum(of('you')), withLevel2: sum(of('l2')), approved: sum(of('ok')) },
        byPerson: [...new Map(claims.map(c => [c.item.employee.id, c.item.employee])).values()]
            .map(employee => ({ employee, ...sum(claims.filter(c => c.item.employee.id === employee.id)) }))
            .sort((x, y) => x.employee.name.localeCompare(y.employee.name)),
        claims,
    };
};

/**
 * PROTOTYPE-SETUP (My team: overview entry points): what's waiting for a manager (the Approvals inbox's total) — the
 * sidebar badge, the Overview tile and notification. null for someone without direct reports.
 */
export const teamWaiting = (mode: DataMode, manager: MockEmployee): { waiting: number } | null => {
    const c = teamApprovalCounts(mode, manager);
    const waiting = c.timesheets + c.attendance + c.overtime + c.leave + c.reimbursement;
    // PROTOTYPE-SETUP (Settings, Slice 2): My team is for anyone with direct reports, anyone named as a level 1 / level
    // 2 approver in settings, or anyone with something waiting for them.
    if (!teamOf(mode, manager).length && !namedApprover(mode, manager) && !waiting) return null;
    return { waiting };
};

/** PROTOTYPE-SETUP (Settings, Slice 2): named as a level 1 / level 2 approver for any request type. */
export const namedApprover = (mode: DataMode, e: Pick<MockEmployee, 'id'>) => {
    const s = getSettings(mode);
    return [...Object.values(s.level1), ...Object.values(s.level2)].includes(`person:${e.id}`);
};

export const teamApprovalCounts = (mode: DataMode, manager: MockEmployee): ApprovalCounts => {
    const queue = timesheetQueue(mode, manager, 'waiting');
    return {
        timesheets: queue.length,
        attendance: teamRequests(mode, manager, 'attendance', 'waiting').length,
        overtime: teamRequests(mode, manager, 'overtime', 'waiting').length,
        leave: teamRequests(mode, manager, 'leave', 'waiting').length,
        reimbursement: teamRequests(mode, manager, 'reimbursement', 'waiting').length,
    };
};

/**
 * Level 2 (HR / Finance / Payroll / Admin): requests whose chain includes that role. PROTOTYPE-SETUP (My team, Slice 1):
 * only once level 1 has approved them (or was skipped) — Payroll never sees an item still with the manager.
 */
export const level2Requests = (mode: DataMode, role: Level2Role, type: RequestType, scope: QueueScope) =>
    allRequests(mode, type, role)
        .filter(r => r.trail.steps.some(s => s.role === role) && r.trail.status !== 'CANCELLED' && reachedLevel2(r.trail))
        .filter(r => scope === 'all' || r.waitingForYou)
        .sort(byWaitingThenNewest);

export const level2Counts = (mode: DataMode, role: Level2Role) => ({
    attendance: level2Requests(mode, role, 'attendance', 'waiting').length,
    overtime: level2Requests(mode, role, 'overtime', 'waiting').length,
    profile: level2Requests(mode, role, 'profile', 'waiting').length,
    leave: level2Requests(mode, role, 'leave', 'waiting').length,
    reimbursement: level2Requests(mode, role, 'reimbursement', 'waiting').length,
    // PROTOTYPE-SETUP (Final batch, Slices 1 and 4): timesheets at level 2 — with the role Settings routes them to.
    timesheets: getSettings(mode).level2.timesheet === role ? payrollTimesheetQueue(mode, 'waiting').length : 0,
});

/** Who decided, for the request's history: the manager by name, level 2 by team. */
const actorName = (actor: { role: 'MANAGER'; manager: MockEmployee } | { role: Level2Role }) =>
    actor.role === 'MANAGER' ? actor.manager.fullName : TEAM_NAME[actor.role];

/**
 * Approve / reject at the level the request is waiting for. A fully approved correction updates attendance.
 * PROTOTYPE-SETUP (My team, Slice 1): or ask for an update (UPDATE_REQUESTED, a comment required) — at either level it
 * goes straight back to the employee; when they resubmit it starts again at the manager.
 */
export const decideRequest = (
    mode: DataMode,
    type: RequestType,
    id: string,
    actor: { role: 'MANAGER'; manager: MockEmployee } | { role: Level2Role },
    decision: 'APPROVED' | 'REJECTED' | 'UPDATE_REQUESTED',
    comment?: string
): RequestItem => {
    const at = nowIso();
    if (type === 'leave') {
        // PROTOTYPE-SETUP (Final batch, Slice 1): manager → HR; approved leave updates attendance and the timesheet
        // straight away (they read the live requests).
        // PROTOTYPE-SETUP (Leave module): or a leave cancellation, or comp off. A final approval runs the effects (loss of
        // pay flagged when approved beyond the balance; a cancellation gives the days back; comp off becomes a credit).
        const by = actorName(actor);
        const who = actor.role === 'MANAGER' ? actor.manager.id : undefined;
        const l = atsLeaveRequests.get(mode).find(x => x.id === id);
        if (l) {
            const trail = decide(l.trail, actor.role, decision, comment, at, by, who);
            atsLeaveRequests.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
            if (trail.status === 'APPROVED') applyLeaveDecision(mode, 'leave', id);
            return leaveItem(mode, atsLeaveRequests.get(mode).find(x => x.id === id)!, actor.role)!;
        }
        const c = atsLeaveCancels.get(mode).find(x => x.id === id);
        if (c) {
            const trail = decide(c.trail, actor.role, decision, comment, at, by, who);
            atsLeaveCancels.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
            if (trail.status === 'APPROVED') applyLeaveDecision(mode, 'cancel', id);
            return cancelItem(mode, { ...c, trail }, actor.role)!;
        }
        const ch = atsLeaveChanges.get(mode).find(x => x.id === id);
        if (ch) {
            const trail = decide(ch.trail, actor.role, decision, comment, at, by, who);
            atsLeaveChanges.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
            if (trail.status === 'APPROVED') applyLeaveDecision(mode, 'change', id);
            return changeItem(mode, { ...ch, trail }, actor.role)!;
        }
        const co = atsCompOffs.get(mode).find(x => x.id === id);
        if (!co) throw new RuleError('Request not found.', 404);
        const trail = decide(co.trail, actor.role, decision, comment, at, by, who);
        atsCompOffs.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
        return compOffItem(mode, { ...co, trail }, actor.role)!;
    }
    if (type === 'reimbursement') {
        // PROTOTYPE-SETUP (Final batch, Slice 1): manager → Admin.
        const c = atsReimbursements.get(mode).find(x => x.id === id);
        if (!c) throw new RuleError('Request not found.', 404);
        const trail = decide(c.trail, actor.role, decision, comment, at, actorName(actor), actor.role === 'MANAGER' ? actor.manager.id : undefined);
        atsReimbursements.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
        return claimItem({ ...c, trail }, actor.role)!;
    }
    if (type === 'profile') {
        // PROTOTYPE-SETUP (Overview, Slice 1): HR decides; the profile changes only when HR approves.
        const p = atsProfileRequests.get(mode).find(x => x.id === id);
        if (!p) throw new RuleError('Request not found.', 404);
        const trail = decide(p.trail, actor.role, decision, comment, at, actorName(actor));
        atsProfileRequests.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
        if (trail.status === 'APPROVED') applyApprovedProfile(mode, p);
        return profileItem({ ...p, trail }, actor.role)!;
    }
    if (type === 'attendance') {
        const c = atsCorrections.get(mode).find(x => x.id === id);
        if (!c) throw new RuleError('Request not found.', 404);
        if (decision === 'APPROVED' && isDayLocked(mode, c.date)) throw new RuleError(`Can't approve: ${lockReasonFor(c.date)}`);
        const trail = decide(c.trail, actor.role, decision, comment, at, actorName(actor), actor.role === 'MANAGER' ? actor.manager.id : undefined);
        atsCorrections.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
        if (trail.status === 'APPROVED') {
            // Breaks are kept; the times (and the check-out day) come from the request. Any deduction the new times
            // take away is given back automatically (deductions are worked out from the record).
            const existing = recordOf(mode, findEmployee(c.employeeId)!, c.date);
            saveRecord(mode, {
                ...(existing ?? { breaks: [] }),
                employeeId: c.employeeId,
                date: c.date,
                checkIn: c.requested.checkIn,
                checkOut: c.requested.checkOut,
                outDays: c.requested.checkOut ? c.requested.outDays : 0,
                // PROTOTYPE-SETUP (Attendance module): an approved dispute isn't an edit or an automatic check-out.
                inEdited: null,
                outEdited: null,
                auto: false,
                source: 'correction',
                audit: [
                    ...(existing?.audit ?? []),
                    { at, by: actorName(actor), field: 'Dispute approved', before: `${c.current.checkIn ?? '—'}–${c.current.checkOut ?? '—'}`, after: `${c.requested.checkIn ?? '—'}–${c.requested.checkOut ?? '—'}`, why: c.reason },
                ],
            });
        }
        // PROTOTYPE-SETUP (Attendance module): the next approver, or the employee, is told.
        const after = { ...c, trail };
        if (trail.status === 'APPROVED') notifyDispute(mode, after, 'approved');
        else if (trail.status === 'REJECTED') notifyDispute(mode, after, 'rejected');
        else if (trail.status === 'UPDATE_REQUESTED') notifyDispute(mode, after, 'update');
        else notifyDispute(mode, after, 'waiting');
        return correctionItem(mode, after, actor.role)!;
    }
    const o = atsOvertime.get(mode).find(x => x.id === id);
    if (!o) throw new RuleError('Request not found.', 404);
    if (decision === 'APPROVED' && isDayLocked(mode, o.date)) throw new RuleError(`Can't approve: ${lockReasonFor(o.date)}`);
    const trail = decide(o.trail, actor.role, decision, comment, at, actorName(actor), actor.role === 'MANAGER' ? actor.manager.id : undefined);
    atsOvertime.update(mode, list => list.map(x => (x.id === id ? { ...x, trail, updatedAt: at } : x)));
    return overtimeItem(mode, { ...o, trail }, actor.role)!;
};

// ---- Team attendance and the Leave calendar (PROTOTYPE-SETUP: My team, Slice 4) -------------------------------

const offDaysOf = (mode: DataMode, dates: string[]) => {
    const settings = getSettings(mode);
    return dates.filter(d => isWeeklyOff(d, settings) || Boolean(publicHolidayOn(mode, d)));
};

/** Every direct report's month: each day's status (as the employee sees it), hours logged, and the late count. */
export const teamAttendance = (mode: DataMode, manager: MockEmployee, month: string): TeamAttendanceView => {
    const settings = getSettings(mode);
    const t = today();
    const dates = monthDates(month);
    return {
        month,
        today: t,
        dates,
        off: offDaysOf(mode, dates),
        shift: settings.shift,
        mode: settings.mode,
        rows: teamOf(mode, manager).map(e => {
            const days = attendanceMonthOf(mode, e, month).days.map(d => ({ ...d, loggedMinutes: loggedOn(mode, e, d.date) }));
            const upTo = days.filter(d => d.date <= t);
            return {
                employee: personRef(e),
                days,
                lateCount: upTo.filter(d => d.lateMinutes > 0 && d.status !== 'missing-check-out').length,
                earlyCount: upTo.filter(d => (d.earlyMinutes ?? 0) > 0).length,
                missingCount: upTo.filter(d => d.status === 'missing-check-out').length,
            };
        }),
    };
};

/** Approved and pending leave of the direct reports that touches the month. */
export const teamLeave = (mode: DataMode, manager: MockEmployee, month: string): TeamLeaveView => leaveCalendarOf(mode, teamOf(mode, manager), month);

/** PROTOTYPE-SETUP (Payroll admin, Slice 3): the leave calendar for any list of people (My team, or the company). */
export const leaveCalendarOf = (mode: DataMode, people: MockEmployee[], month: string): TeamLeaveView => {
    const dates = monthDates(month);
    const first = dates[0];
    const last = dates[dates.length - 1];
    return {
        month,
        today: today(),
        off: offDaysOf(mode, dates),
        rows: people.map(e => ({
            employee: personRef(e),
            leave: atsLeaveRequests
                .get(mode)
                .filter(l => l.employeeId === e.id && !l.withdrawn && l.start <= last && l.end >= first)
                .filter(l => l.trail.status === 'APPROVED' || l.trail.status.startsWith('PENDING'))
                .map(l => ({ id: l.id, type: l.type, typeName: leaveTypeName(mode, l.type), start: l.start, end: l.end, half: l.half, state: l.trail.status === 'APPROVED' ? ('approved' as const) : ('pending' as const) })),
        })),
    };
};

// ---- bulk approve (PROTOTYPE-SETUP: My team, Slice 1) ----------------------------------------------------

export type BulkItem = { kind: 'timesheet'; employeeId: number | string; weekStart: string } | { kind: RequestType; id: string };

/**
 * The manager approves several level-1 items at once (timesheets and requests). Each moves on exactly as a single
 * approval would (to level 2, or approved when there's none). One that can't be approved any more is skipped and
 * reported.
 */
export const bulkApprove = (mode: DataMode, manager: MockEmployee, body: { items?: BulkItem[] } | undefined) => {
    const items = Array.isArray(body?.items) ? body!.items : [];
    if (!items.length) throw new RuleError('Pick at least one item to approve.', 400);
    const failed: { item: BulkItem; reason: string }[] = [];
    let approved = 0;
    items.forEach(item => {
        try {
            if (item.kind === 'timesheet') approveWeek(mode, manager, String(item.employeeId), item.weekStart);
            else if (item.kind === 'profile') throw new RuleError('Profile updates go straight to HR.');
            else decideRequest(mode, item.kind, item.id, { role: 'MANAGER', manager }, 'APPROVED');
            approved += 1;
        } catch (e) {
            if (!(e instanceof RuleError)) throw e;
            failed.push({ item, reason: e.message });
        }
    });
    return { approved, failed };
};

// ---- payroll months & timesheet status ------------------------------------------------------------------

const blockersFor = (mode: DataMode, month: string) => {
    const settings = getSettings(mode);
    return payrollBlockers({
        month,
        approvalEnabled: settings.timesheetApproval.enabled && hasTimesheets(settings.mode),
        employees: employeesFor(mode),
        statusOf: (id, ws) => weekOf(mode, findEmployee(id)!, ws).status,
        periodsOf: e => weeksSummary(mode, e, month),
    }).map(b => ({ employee: personRef(b.employee), manager: managerRef(b.employee), weekStart: b.weekStart, periodEnd: b.periodEnd, status: b.status }));
};

export const payrollMonthStatus = (mode: DataMode, month: string): PayrollMonthStatus => {
    const settings = getSettings(mode);
    const processed = isProcessed(mode, month);
    const blockers = processed ? [] : blockersFor(mode, month);
    const processedAt = atsPayroll.get(mode).processed[month];
    return {
        month,
        monthLabel: monthLabel(month),
        processed,
        ...(processedAt ? { processedAt } : {}),
        canProcess: !processed && !blockers.length && month === firstUnprocessedMonth(mode),
        blockers,
        approvalEnabled: settings.timesheetApproval.enabled && hasTimesheets(settings.mode),
    };
};

export const payrollMonths = (mode: DataMode) =>
    [addMonths(currentMonth(), -2), lastMonth(), currentMonth()].map(m => payrollMonthStatus(mode, m));

export const processPayrollMonth = (mode: DataMode, month: string, opts: { force?: boolean } = {}) => {
    const status = payrollMonthStatus(mode, month);
    if (status.processed) throw new RuleError(`Payroll for ${status.monthLabel} has already been processed.`);
    const first = firstUnprocessedMonth(mode);
    if (month !== first) throw new RuleError(`Process ${monthLabel(first)} first.`);
    // PROTOTYPE-SETUP (Settings, Slice 6): the demo's "Process anyway" overrides unapproved timesheets.
    if (status.blockers.length && !opts.force) {
        const people = new Set(status.blockers.map(b => b.employee.name));
        throw new RuleError(
            `Payroll for ${status.monthLabel} can't be processed yet: ${status.blockers.length} timesheet${status.blockers.length === 1 ? '' : 's'} of ${people.size} employee${people.size === 1 ? '' : 's'} not approved.`
        );
    }
    atsPayroll.update(mode, p => ({ ...p, processed: { ...p.processed, [month]: nowIso() } }));
    return payrollMonthStatus(mode, month);
};

/**
 * PROTOTYPE-SETUP (Settings, Slice 6): the Demo controls' payroll — processed up to which month, last month (the one to
 * process), whether it's processed, and how many employees' timesheets are blocking it. Demo only (not the real UI).
 */
export const payrollDemoOf = (mode: DataMode) => {
    const target = lastMonth();
    const status = payrollMonthStatus(mode, target);
    let processedUpTo = addMonths(target, -1);
    if (status.processed) processedUpTo = target;
    if (isProcessed(mode, currentMonth())) processedUpTo = currentMonth();
    return {
        processedUpTo,
        processedUpToLabel: monthLabel(processedUpTo),
        month: target,
        monthLabel: status.monthLabel,
        processed: status.processed,
        blockingEmployees: new Set(status.blockers.map(b => b.employee.id)).size,
    };
};

/** PROTOTYPE-SETUP (Settings, Slice 6): demo — undo the most recent processed month (it's editable again). */
export const undoPayrollMonth = (mode: DataMode, month: string) => {
    if (!atsPayroll.get(mode).processed[month]) throw new RuleError(`${monthLabel(month)} isn't processed in this demo.`);
    atsPayroll.update(mode, p => {
        const processed = { ...p.processed };
        delete processed[month];
        return { ...p, processed };
    });
    return payrollDemoOf(mode);
};

export const timesheetStatusView = (mode: DataMode, month: string): TimesheetStatusView => {
    const settings = getSettings(mode);
    const approvalEnabled = settings.timesheetApproval.enabled && hasTimesheets(settings.mode);
    const { last } = monthBounds(month);
    const rows = employeesFor(mode)
        .filter(e => e.dateOfJoin <= last)
        .map(e => ({ employee: personRef(e), manager: managerRef(e), weeks: weeksSummary(mode, e, month) }));
    const weekCounts: TimesheetStatusView['weekCounts'] = { DRAFT: 0, SUBMITTED: 0, WITH_ENDORSER: 0, WITH_PAYROLL: 0, APPROVED: 0, SENT_BACK: 0, CHANGE_PENDING: 0 };
    rows.forEach(r =>
        r.weeks.forEach(w => {
            weekCounts[w.status] += 1;
            if (w.changePending) weekCounts.CHANGE_PENDING += 1;
        })
    );
    const notApproved = rows.filter(r => r.weeks.some(w => w.status !== 'APPROVED'));
    const status = payrollMonthStatus(mode, month);
    return {
        month,
        monthLabel: monthLabel(month),
        approvalEnabled,
        processed: status.processed,
        payrollBlocked: !status.processed && status.blockers.length > 0,
        employeesTotal: rows.length,
        employeesApproved: rows.length - notApproved.length,
        weekCounts,
        notApproved: notApproved.map(r => ({ ...r, weeks: r.weeks.filter(w => w.status !== 'APPROVED') })),
        availableMonths: [currentMonth(), lastMonth(), addMonths(currentMonth(), -2)].map(m => ({ month: m, label: monthLabel(m), processed: isProcessed(mode, m) })),
    };
};

// ---- submission day ---------------------------------------------------------------------------------------

/** PROTOTYPE-SETUP (Timesheet module): the first day to look at for a short item. */
const shortDateOf = (x: ShortItem) => (x.kind === 'day' ? x.date : (x.days[0]?.date ?? x.weekStart));

/**
 * PROTOTYPE-SETUP (Timesheet filing): the automatic submission for the company's frequency — every draft that is due
 * (periodsDueForSubmission) goes to the manager; the CEO's are auto-approved. It never shows or waits for a warning:
 * overlaps, gaps over 5 minutes and missing details it didn't stop for are noted in the period's history.
 */
export const runSubmissionDay = (mode: DataMode): SubmissionRunResult => {
    const settings = getSettings(mode);
    const result: SubmissionRunResult = { submissionWeekday: settings.timesheetApproval.submissionWeekday, submitted: [] };
    // PROTOTYPE-SETUP (Overview v4, Slice 5): no timesheets ('attendance' or 'none') → nothing to submit or block on.
    // PROTOTYPE-SETUP (Timesheet update): only with the Auto-submit switch on (approval on or off).
    if (!autoSubmitOn(settings) || !hasTimesheets(settings.mode)) return result;
    const t = today();
    const { frequency } = settings.timesheetFiling;
    // Weekly and monthly send the period running today too (as before); daily sends each day once it's due (today
    // too, once checked out or in timesheet-only mode).
    const latest = t;
    employeesFor(mode).forEach(e => {
        const stored = storedPeriodsOf(mode, e);
        const current = latest >= e.dateOfJoin ? weekOf(mode, e, latest) : null;
        const withCurrent = current && !stored.some(w => w.id === current.id) ? [...stored, current] : stored;
        periodsDueForSubmission(withCurrent, t, frequency)
            .filter(w => !periodDates(w).every(d => isDayLocked(mode, d)))
            .forEach(w => {
                // PROTOTYPE-SETUP (Timesheet module): a short period stays a draft; the employee is told once.
                const view = weekView(mode, e, w.weekStart);
                // PROTOTYPE-SETUP (Timesheet update): a day that isn't due yet (today, still checked in) waits.
                if (frequency === 'DAILY' && !view.days.some(d => d.due)) return;
                if (view.short.length) {
                    result.skipped = [...(result.skipped ?? []), { employeeId: e.id, name: e.fullName, weekStart: w.weekStart, periodEnd: periodEndOf(w) }];
                    if (!w.shortNoted) {
                        saveWeek(mode, { ...w, shortNoted: true });
                        pushNote(mode, {
                            to: e.id,
                            kind: 'timesheet',
                            title: 'Timesheet not submitted',
                            text: `Your timesheet for ${view.filing.period.label} has time that isn’t logged. Log it, then submit.`,
                            link: { to: 'timesheet', date: shortDateOf(view.short[0]) },
                        });
                    }
                    return;
                }
                const next = sendWeek(mode, w, e, true, autoSubmitNote(mode, e, w));
                result.submitted.push({ employeeId: e.id, name: e.fullName, weekStart: w.weekStart, periodEnd: periodEndOf(w), ...(next.status === 'APPROVED' ? { autoApproved: true } : {}) });
            });
    });
    atsPayroll.update(mode, p => ({ ...p, lastSubmissionRun: t }));
    return result;
};

/**
 * On a real auto-submit day, once its time has come (PROTOTYPE-SETUP: Final batch, Slice 1 — default Friday 11:00 PM),
 * run once per day the first time anything is read.
 */
export const autoRunSubmissionDay = (mode: DataMode) => {
    const t = today();
    if (atsPayroll.get(mode).lastSubmissionRun === t) return;
    if (!isAutoSubmitDue(t, nowMinutes(), getSettings(mode))) return;
    runSubmissionDay(mode);
};

// ---- settings ---------------------------------------------------------------------------------------------

// PROTOTYPE-SETUP (Overview v4, Slice 5): 'none' = neither attendance nor timesheet tracking.
const MODES = ['attendance', 'both', 'timesheet', 'none'] as const;
/**
 * PROTOTYPE-SETUP (Settings, Slice 1): a level-1 / level-2 value — a team, a specific person (an employee), the
 * reporting manager (either level, PROTOTYPE-SETUP: Approvers) or none (level 2 only). Anything else keeps the current value.
 */
const approverOk = (v: unknown, level: 1 | 2): boolean => {
    if (typeof v !== 'string') return false;
    if (isApproverTeam(v)) return true;
    if (v === 'MANAGER') return true; // PROTOTYPE-SETUP (Approvers): either level
    if (level === 2 && v === 'NONE') return true;
    const pid = approverPersonId(v);
    return pid !== null && Boolean(findEmployee(pid));
};

/** PROTOTYPE-SETUP (Leave policy settings): extra approval for longer leave — on/off, over N days (0–365), endorsed by
 *  the department head or a specific person who is an employee. Invalid values keep the current ones. */
const endorsementFrom = (b: Partial<LeaveEndorsement> | undefined, cur: LeaveEndorsement): LeaveEndorsement => {
    const days = Number(b?.overDays);
    const pid = approverPersonId(b?.endorser);
    const endorserOk = b?.endorser === 'DEPT_HEAD' || (pid !== null && Boolean(findEmployee(pid)));
    return {
        enabled: typeof b?.enabled === 'boolean' ? b.enabled : cur.enabled,
        overDays: Number.isFinite(days) && days >= 0 && days <= 365 ? Math.round(days) : cur.overDays,
        endorser: endorserOk ? (b!.endorser as LeaveEndorsement['endorser']) : cur.endorser,
    };
};

/** PROTOTYPE-SETUP (Settings, Slice 5): categories — a name, a monthly limit (0 = none) and whether a receipt is needed. */
const reimbursementsFrom = (b: Partial<ReimbursementRules> | undefined, cur: ReimbursementRules): ReimbursementRules => {
    let { categories } = cur;
    if (Array.isArray(b?.categories)) {
        const seen = new Set<string>();
        categories = b!.categories.flatMap(c => {
            const name = String(c?.name ?? '').trim().slice(0, 40);
            if (!name) throw new RuleError('Give every category a name.', 400);
            if (seen.has(name.toLowerCase())) throw new RuleError(`“${name}” is already a category.`, 400);
            seen.add(name.toLowerCase());
            return [{ name, monthlyLimit: int(c?.monthlyLimit, 0, 10000000, 0), receiptRequired: Boolean(c?.receiptRequired) }];
        });
        if (!categories.length) throw new RuleError('Keep at least one category.', 400);
    }
    return { categories, claimWindowDays: int(b?.claimWindowDays, 1, 365, cur.claimWindowDays) };
};
const HHMM = /^\d{2}:\d{2}$/;
const int = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fallback;
};

const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;

/**
 * PROTOTYPE-SETUP (Final batch, Slice 1): the leave policy — invalid values keep the current ones. PROTOTYPE-SETUP
 * (Leave module): leave types are edited through their own endpoints (leave-settings/types); here only the year, cycle,
 * sandwich rule, comp off and late order are taken, with the same checks.
 */
const leavePolicyFrom = (b: Partial<LeavePolicy> | undefined, cur: LeavePolicy): LeavePolicy => {
    if (!b) return cur;
    const mmdd = /^(0[1-9]|1[0-2])-(0[1-9]|1\d|2[0-8])$/;
    const expiry = Number(b.compOff?.expiryDays);
    const ids = cur.types.map(t => t.id);
    return {
        ...cur,
        year: b.year === 'COMPANY' || b.year === 'JOINING' ? b.year : cur.year,
        cycleStart: mmdd.test(b.cycleStart ?? '') ? b.cycleStart! : cur.cycleStart,
        sandwich: b.sandwich === undefined ? cur.sandwich : sandwichOf(b.sandwich),
        compOff: {
            enabled: typeof b.compOff?.enabled === 'boolean' ? b.compOff.enabled : cur.compOff.enabled,
            expiryDays: Number.isFinite(expiry) && expiry >= 0 && expiry <= 365 ? Math.round(expiry) : cur.compOff.expiryDays,
        },
        lateOrder: Array.isArray(b.lateOrder) && b.lateOrder.some(x => ids.includes(x)) ? [...new Set(b.lateOrder.filter(x => ids.includes(x)))] : cur.lateOrder,
    };
};

/** PROTOTYPE-SETUP (Timesheet filing): frequency, fields (a valid combination) and suggested project codes. */
const filingFrom = (b: Partial<TimesheetFilingSettings> | undefined, cur: TimesheetFilingSettings): TimesheetFilingSettings => {
    const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
    const f = b?.fields;
    const fields = {
        projectCode: flag(f?.projectCode, cur.fields.projectCode),
        startTime: flag(f?.startTime, cur.fields.startTime),
        endTime: flag(f?.endTime, cur.fields.endTime),
        duration: flag(f?.duration, cur.fields.duration),
    };
    const why = filingFieldsError(fields);
    if (why) throw new RuleError(why, 400);
    const codes = Array.isArray(b?.projectCodes)
        ? [...new Set(b!.projectCodes.map(normaliseProjectCode))].filter(c => PROJECT_CODE_RE.test(c)).slice(0, 50)
        : cur.projectCodes;
    return {
        frequency: FREQUENCIES.includes(b?.frequency as (typeof FREQUENCIES)[number]) ? b!.frequency! : cur.frequency,
        fields,
        projectCodes: codes,
    };
};

/**
 * PROTOTYPE-SETUP (Timesheet update): the two approval switches and auto-submit. An older caller that sends only the
 * single Timesheet approval switch sets both approval switches (and auto-submit, which used to run only with it on).
 */
const approvalSwitchesFrom = (b: Partial<AtsSettings>, cur: AtsSettings) => {
    const old = b.tsApprSubmit === undefined && b.tsApprChange === undefined && typeof b.timesheetApproval?.enabled === 'boolean' ? b.timesheetApproval.enabled : undefined;
    const pickBool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
    return {
        tsApprSubmit: pickBool(old ?? b.tsApprSubmit, cur.tsApprSubmit),
        tsApprChange: pickBool(old ?? b.tsApprChange, cur.tsApprChange),
        tsAuto: pickBool(b.tsAuto ?? (old !== undefined && b.tsAuto === undefined && old !== cur.timesheetApproval.enabled ? old : undefined), cur.tsAuto),
    };
};

/** PROTOTYPE-SETUP (Timesheet module): a body from an older caller — the entry fields, none of the new settings. */
const legacyFields = (b: Partial<AtsSettings>) => Boolean(b.timesheetFiling?.fields) && b.tsEntry === undefined && b.projectsOn === undefined;

/**
 * PROTOTYPE-SETUP (Timesheet module): the timesheet settings from a request body (invalid values keep the current
 * ones). Projects and non-project codes have their own endpoints (settings/projects), so they're kept here. An older
 * body with only the entry fields maps them: start + end → start and end times, else hours only; project code → on.
 */
const timesheetFrom = (b: Partial<AtsSettings>, cur: AtsSettings) => {
    const f = b.timesheetFiling?.fields;
    const legacy = legacyFields(b) && f ? { tsEntry: f.startTime && f.endTime ? ('time' as const) : ('hours' as const), projectsOn: f.projectCode } : {};
    const rules = tsRulesFrom({ ...b, ...legacy, breakMinutes: b.breakMinutes }, tsRulesOf(cur));
    return {
        tsEntry: rules.tsEntry,
        tsOverlap: rules.tsOverlap,
        tsRule: rules.tsRule,
        tsHrsFrom: rules.tsHrsFrom,
        tsFixedMin: rules.tsFixedMin,
        tsWeekMode: rules.tsWeekMode,
        tsWeekMin: rules.tsWeekMin,
        tsDayMinOn: rules.tsDayMinOn,
        tsDayMinMin: rules.tsDayMinMin,
        lunchIncl: rules.lunchIncl,
        breakMinutes: rules.breakMinutes,
        tsHist: cur.tsHist,
        ...approvalSwitchesFrom(b, cur),
        // PROTOTYPE-SETUP (Timesheet update, part 2): how far back, reminders and the payroll cycle's week start.
        ...tsExtrasOf(b, tsExtrasOf(cur)),
        projectsOn: typeof (legacy.projectsOn ?? b.projectsOn) === 'boolean' ? Boolean(legacy.projectsOn ?? b.projectsOn) : cur.projectsOn,
        projReq: b.projReq === 'required' || b.projReq === 'optional' ? b.projReq : cur.projReq,
        subOn: typeof b.subOn === 'boolean' ? b.subOn : cur.subOn,
        breaksOn: typeof b.breaksOn === 'boolean' ? b.breaksOn : cur.breaksOn,
        projects: cur.projects,
        nonProj: cur.nonProj,
    };
};

export const updateSettings = (mode: DataMode, body: Partial<AtsSettings> | undefined): AtsSettings => {
    const cur = getSettings(mode);
    const b = body ?? {};
    const start = HHMM.test(b.shift?.start ?? '') ? b.shift!.start : cur.shift.start;
    const end = HHMM.test(b.shift?.end ?? '') ? b.shift!.end : cur.shift.end;
    if (end <= start) throw new RuleError('Shift end must be after the start.', 400);
    const weekday = (v: unknown, fallback: Weekday) => (WEEKDAYS.includes(v as Weekday) ? (v as Weekday) : fallback);
    const l2 = (k: 'attendance' | 'overtime' | 'leave' | 'reimbursement' | 'timesheet') =>
        approverOk(b.level2?.[k], 2) ? (b.level2![k] as Level2Approver) : cur.level2[k];
    const l1 = (k: 'attendance' | 'overtime' | 'leave' | 'reimbursement' | 'timesheet') =>
        approverOk(b.level1?.[k], 1) ? (b.level1![k] as Level1Approver) : cur.level1[k];
    // PROTOTYPE-SETUP (Attendance module: settings): the Attendance switch turns off from the next day (attOffFrom) and
    // on from today; the Timesheet switch applies straight away; `mode` is derived from the two. A request that only
    // sends `mode` (older callers) sets both switches straight away.
    const t = today();
    const legacyMode = MODES.includes(b.mode as (typeof MODES)[number]) && b.mode !== cur.mode && b.attendanceOn === undefined && b.timesheetOn === undefined;
    let attSwitch: Pick<AtsSettings, 'attendanceOn' | 'attOffFrom' | 'attOffRanges'> = { attendanceOn: cur.attendanceOn, attOffFrom: cur.attOffFrom, attOffRanges: cur.attOffRanges };
    if (legacyMode) attSwitch = { attendanceOn: switchesOf(b.mode!).attendanceOn, attOffFrom: null, attOffRanges: cur.attOffRanges };
    else if (typeof b.attendanceOn === 'boolean') attSwitch = applyAttendanceSwitch(cur, b.attendanceOn, t);
    const wantTimesheet = typeof b.timesheetOn === 'boolean' ? b.timesheetOn : cur.timesheetOn;
    const timesheetOn = legacyMode ? switchesOf(b.mode!).timesheetOn : wantTimesheet;
    // Deductions: the table, or (older callers) the late deduction in days.
    let attDeductions = b.attDeductions ? deductionsFrom(b.attDeductions, cur.attDeductions) : cur.attDeductions;
    if (!b.attDeductions && b.lateDeductionDays !== undefined && Number(b.lateDeductionDays) !== cur.lateDeductionDays) {
        const days = Number(b.lateDeductionDays);
        if (Number.isFinite(days) && days >= 0 && days <= 5)
            attDeductions = { ...cur.attDeductions, late: days > 0 ? { ...cur.attDeductions.late, on: true, days: Math.round(days * 4) / 4 } : { ...cur.attDeductions.late, on: false } };
    }
    const isPerson = (id: number) => employeesFor(mode).some(e => e.id === id);
    const xa = (k: 'attendance' | 'timesheet' | 'overtime') => extraApprovalFrom(k, b.extraApproval?.[k], cur.extraApproval[k], isPerson);
    const cc = (k: 'attendance' | 'timesheet' | 'overtime') => (b.emailCc?.[k] === undefined ? cur.emailCc[k] : emailCcOf({ ...cur.emailCc[k], ...b.emailCc[k] }));
    const autoAt = HHMM.test(b.autoOut?.at ?? '') ? b.autoOut!.at : cur.autoOut.at;
    const next: AtsSettings = {
        ...attSwitch,
        timesheetOn,
        mode: modeOf(attSwitch.attendanceOn, timesheetOn),
        overtimeOn: typeof b.overtimeOn === 'boolean' ? b.overtimeOn : cur.overtimeOn,
        attDeductions,
        ruleHist: cur.ruleHist,
        punchEdit: {
            in: typeof b.punchEdit?.in === 'boolean' ? b.punchEdit.in : cur.punchEdit.in,
            out: typeof b.punchEdit?.out === 'boolean' ? b.punchEdit.out : cur.punchEdit.out,
        },
        autoOut: { on: typeof b.autoOut?.on === 'boolean' ? b.autoOut.on : cur.autoOut.on, at: autoAt },
        attWindowDays: int(b.attWindowDays, 0, 3650, cur.attWindowDays),
        locations: b.locations === undefined ? cur.locations : locationsFrom(b.locations, cur.locations),
        extraApproval: { attendance: xa('attendance'), timesheet: xa('timesheet'), overtime: xa('overtime') },
        emailCc: { attendance: cc('attendance'), timesheet: cc('timesheet'), overtime: cc('overtime') },
        shift: { start, end },
        graceMinutes: int(b.graceMinutes, 0, 120, cur.graceMinutes),
        halfDayThresholdMinutes: int(b.halfDayThresholdMinutes, 60, 600, cur.halfDayThresholdMinutes),
        overtimeMinimumMinutes: int(b.overtimeMinimumMinutes, 0, 600, cur.overtimeMinimumMinutes),
        weeklyOff: Array.isArray(b.weeklyOff) ? b.weeklyOff.filter(d => WEEKDAYS.includes(d)) : cur.weeklyOff,
        timesheetApproval: {
            enabled: cur.timesheetApproval.enabled,
            submissionWeekday: weekday(b.timesheetApproval?.submissionWeekday, cur.timesheetApproval.submissionWeekday),
            submissionTime: HHMM.test(b.timesheetApproval?.submissionTime ?? '') ? b.timesheetApproval!.submissionTime : cur.timesheetApproval.submissionTime,
        },
        level2: { attendance: l2('attendance'), overtime: l2('overtime'), leave: l2('leave'), reimbursement: l2('reimbursement'), timesheet: l2('timesheet') },
        level1: { attendance: l1('attendance'), overtime: l1('overtime'), leave: l1('leave'), reimbursement: l1('reimbursement'), timesheet: l1('timesheet') },
        leaveRules: { halfDay: typeof b.leaveRules?.halfDay === 'boolean' ? b.leaveRules.halfDay : cur.leaveRules.halfDay },
        reimbursements: reimbursementsFrom(b.reimbursements, cur.reimbursements),
        leaveEndorsement: endorsementFrom(b.leaveEndorsement, cur.leaveEndorsement),
        // PROTOTYPE-SETUP (Leave email copies): "Also email these people".
        leaveEmailCc: b.leaveEmailCc === undefined ? cur.leaveEmailCc : emailCcOf({ ...cur.leaveEmailCc, ...b.leaveEmailCc }),
        // PROTOTYPE-SETUP (Final batch, Slice 1): leave deducted per late check-in (0 = off), and the leave policy.
        // Kept in step with the late deduction for the readers that still use it.
        lateDeductionDays: attDeductions.late.on ? attDeductions.late.days : 0,
        leavePolicy: leavePolicyFrom(b.leavePolicy, cur.leavePolicy),
        timesheetFiling: filingFrom(b.timesheetFiling, cur.timesheetFiling),
        // PROTOTYPE-SETUP (Timesheet module): the dated rules, project codes and the shared Breaks switch.
        ...timesheetFrom(b, cur),
        // PROTOTYPE-SETUP (Payroll settings → ESS): Payslips and My pay in ESS.
        essShow: {
            payslips: typeof b.essShow?.payslips === 'boolean' ? b.essShow.payslips : cur.essShow.payslips,
            mypay: typeof b.essShow?.mypay === 'boolean' ? b.essShow.mypay : cur.essShow.mypay,
        },
        updatedAt: nowIso(),
    };
    // PROTOTYPE-SETUP (Attendance module: settings): rule changes apply from the next working day; the rules before
    // the change stay for every earlier day.
    if (!sameRules(rulesOf(cur), rulesOf(next))) next.ruleHist = snapshotRules(cur.ruleHist, rulesOf(cur), t, d => isCompanyOffDay(mode, d));
    // PROTOTYPE-SETUP (Timesheet module): timesheet rule changes apply from next week; this week keeps the rules it had.
    // An older caller that sends only the entry fields sets them straight away (as before).
    if (!legacyFields(b) && !sameTsRules(tsRulesOf(cur), tsRulesOf(next))) next.tsHist = snapshotTsRules(cur.tsHist, tsRulesOf(cur), t);
    next.timesheetFiling = { ...next.timesheetFiling, fields: filingFieldsOf(next), projectCodes: activeProjectCodes(next.projects) };
    // PROTOTYPE-SETUP (Timesheet update): "approval on" = either approval switch.
    next.timesheetApproval = { ...next.timesheetApproval, enabled: next.tsApprSubmit || next.tsApprChange };
    atsSettings.set(mode, next);
    logSettingsChange(mode, cur, next, 'Admin / HR');
    // PROTOTYPE-SETUP (Timesheet filing): drafts move to the new periods; submitted ones keep their dates.
    // PROTOTYPE-SETUP (Timesheet update, part 2): a new week start (the payroll cycle) regroups drafts the same way.
    if (next.timesheetFiling.frequency !== cur.timesheetFiling.frequency || next.weekStart !== cur.weekStart) regroupDrafts(mode);
    return next;
};

