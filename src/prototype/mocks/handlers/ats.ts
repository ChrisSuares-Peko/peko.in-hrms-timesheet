// PROTOTYPE-SETUP: ESS Service 1 — Attendance & Timesheet endpoints. Contract: docs/api/attendance-timesheet.md.
// Stateful (store/atsStore.ts + atsEss.ts + atsTeam.ts), persisted per data mode, so ESS - Employee,
// ESS - Manager and Payroll see the same data. ESS and manager endpoints answer as the requesting persona
// (requester.ts); Payroll level-2 endpoints act as the role in `?role=HR|FINANCE`.
import type { AdminRequestType, Level2Role, QueueScope } from '@src/domains/attendanceTimesheet/types';
import { RuleError } from '@src/prototype/rules/attendance';

import { findEmployee } from '../data/employees';
import type { DataMode } from '../envelope';
import { fail } from '../errors';
import { essRequester } from '../requester';
import { MockContext, MockRoute, route } from '../router';
import {
    adminApproverPeople,
    adminEmailCopyPeople,
    adminBulkApprove,
    adminCounts,
    adminDecide,
    adminDepartments,
    adminLeaveCalendar,
    adminLeaveOverview,
    adminMonthSummary,
    adminPeople,
    adminRemind,
    adminRequests,
    adminTimesheetOverview,
    adminProjectHours,
    adminWeekGrid,
} from '../store/atsAdmin';
import { attendanceExport } from '../store/atsAttendanceExport';
import { importAttendanceUpload, reviewAttendanceUpload } from '../store/atsAttendanceImport';
import { runAttendanceJobs } from '../store/atsAttendanceJobs';
import {
    addEntry,
    attendanceMonthOf,
    cancelCorrection,
    resubmitCorrection,
    editCorrection,
    resubmitOvertime,
    cancelOvertime,
    checkIn,
    checkOut,
    checkOutPrevious,
    importTimesheet,
    timesheetExportOf,
    previewImport,
    setWorkingFrom,
    correctionsView,
    createCorrection,
    endBreak,
    startBreak,
    updateBreakDescription,
    updateTodayBreaks,
    createOvertime,
    deleteEntry,
    editEntry,
    overtimeViewOf,
    overviewOf,
    submitWeek,
    timesheetMonthOf,
    timesheetNoticesOf,
    timesheetPeriodsOf,
    approvalLinesOf,
    reimbursementRulesOf,
} from '../store/atsEss';
import { homeOf } from '../store/atsHome';
import {
    addLeaveType,
    addPublicHoliday,
    importPublicHolidays,
    adminEmployeeLeaveTypes,
    adminLeaveBalances,
    adminLeaveEntries,
    adminLeaveViewOf,
    adjustLeaveBalance,
    importOpeningBalances,
    openingBalanceContext,
    adminOffToday,
    compOffCalendar,
    compOffCheck,
    createCompOff,
    createLeaveRequest,
    createLopRequest,
    hrAddLeave,
    hrCancelLeave,
    leaveSettingsView,
    leaveViewOf,
    markActive,
    removeLeaveType,
    removePublicHoliday,
    updatePublicHoliday,
    requestLeaveCancellation,
    leaveCancelCheck,
    requestLeaveChange,
    withdrawLeaveChange,
    resubmitLeaveChange,
    resubmitCompOff,
    resubmitLeaveCancellation,
    resubmitLeaveRequest,
    setEmployeeLife,
    setLeaveTypeActive,
    updateLeaveConfig,
    updateLeaveType,
    withdrawCompOff,
    withdrawLeaveCancellation,
    withdrawLeaveRequest,
} from '../store/atsLeave';
import { leaveEmailLog } from '../store/atsLeaveEmail';
import { memberSummaryOf } from '../store/atsMemberSummary';
import { adminAttendanceDay, adminAttendanceExport, adminAttendanceMonth, adminAttendancePeople, adminDayRecord } from '../store/atsPayrollAttendance';
import { createProfileRequest, myProfileOf, withdrawProfileRequest } from '../store/atsProfile';
import { changeProject, createNonProj, createProject, createSub, deleteNonProj, deleteProject, deleteSub, projectsView } from '../store/atsProjects';
import { currentMonth, getSettings, overtimeContext, resetTodayCheckIn, settingsLogOf, today, weekView } from '../store/atsStore';
import {
    RequestType,
    approveWeek,
    bulkApprove,
    assertCanReview,
    autoRunSubmissionDay,
    decideRequest,
    level2Counts,
    level2Requests,
    payrollMonthStatus,
    payrollMonths,
    payrollDemoOf,
    processPayrollMonth,
    undoPayrollMonth,
    runSubmissionDay,
    sendBackWeek,
    teamApprovalCounts,
    teamMonthSummary,
    teamRequests,
    teamReimbursements,
    teamAttendance,
    teamLeave,
    teamToday,
    teamWeekGrid,
    payrollApproveWeek,
    payrollSendBackWeek,
    payrollTimesheetQueue,
    payrollMonthView,
    payrollWeekView,
    timesheetQueue,
    timesheetStatusView,
    updateSettings,
    teamOf,
} from '../store/atsTeam';
import { autoRunTimesheetReminders, runTimesheetReminders } from '../store/atsTimesheetReminders';
import { approveMany, askForUpdate, nudgeApprover, peopleReport, remindLate, reviewBoard, reviewQueue, teamProjectHours, type TsViewer } from '../store/atsTimesheetReview';
import { addCompanyShift, addEmployeeShift, removeShiftChange, workScheduleView } from '../store/atsWorkSchedule';

const A = ':type/:uid/payroll/ats';
/** PROTOTYPE-SETUP (Timesheet update, 18 Dec): the Payroll routes act as Admin / HR. */
const HR_VIEWER: TsViewer = { kind: 'HR' };

/** Rule breaks become HTTP errors (the interceptor shows the message as a toast). */
const run = <T>(mode: DataMode, fn: () => T): T => {
    try {
        autoRunSubmissionDay(mode);
        // PROTOTYPE-SETUP (Timesheet update, part 2): the timesheet reminders (every few minutes).
        autoRunTimesheetReminders(mode);
        // PROTOTYPE-SETUP (Attendance module): auto check-out, missing check-out reminders, deduction notices.
        runAttendanceJobs(mode);
        return fn();
    } catch (e) {
        if (e instanceof RuleError) throw fail(e.status, e.message);
        throw e;
    }
};

const MONTH = /^\d{4}-\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const monthParam = (q: MockContext['query']) => (MONTH.test(String(q.month ?? '')) ? String(q.month) : currentMonth());
const dateParam = (q: MockContext['query']) => (DATE.test(String(q.date ?? '')) ? String(q.date) : today());
const scopeParam = (q: MockContext['query']): QueueScope => (q.scope === 'all' ? 'all' : 'waiting');
const roleParam = (q: MockContext['query']): Level2Role => {
    if (q.role === 'HR' || q.role === 'FINANCE' || q.role === 'PAYROLL' || q.role === 'ADMIN') return q.role;
    throw fail(400, 'role must be HR, FINANCE, PAYROLL or ADMIN');
};
/** PROTOTYPE-SETUP (Final batch, Slice 1): leave and reimbursements go through the manager too. */
const typeParam = (p: MockContext['params']): RequestType => {
    const t = p.requestType;
    if (t === 'attendance' || t === 'overtime' || t === 'leave' || t === 'reimbursement') return t;
    throw fail(404, 'Unknown request type');
};
/** PROTOTYPE-SETUP (Payroll admin, Slice 1): the admin's request types. */
const adminTypeParam = (p: MockContext['params']): AdminRequestType => {
    const t = p.requestType;
    if (t === 'attendance' || t === 'overtime' || t === 'leave' || t === 'reimbursement' || t === 'profile') return t;
    throw fail(404, 'Unknown request type');
};
/** PROTOTYPE-SETUP (Overview, Slice 1): level 2 also handles profile updates (HR only). */
const level2TypeParam = (p: MockContext['params']): RequestType =>
    p.requestType === 'profile' ? 'profile' : typeParam(p);

const monthOrFail = (m: string | undefined) => {
    if (!MONTH.test(m ?? '')) throw fail(400, 'month must be YYYY-MM');
    return m!;
};

/** Default month: the earliest one whose payroll isn't processed (last month in the demo). */
const timesheetStatusOrDefault = (ctx: MockContext) =>
    timesheetStatusView(
        ctx.mode,
        MONTH.test(String(ctx.query.month ?? '')) ? String(ctx.query.month) : payrollMonths(ctx.mode).find(m => !m.processed)?.month ?? currentMonth()
    );

/** ESS: the persona making the request. */
const ess = (handler: (ctx: MockContext, me: ReturnType<typeof essRequester>) => unknown) => (ctx: MockContext) => {
    const me = essRequester();
    return run(ctx.mode, () => handler(ctx, me));
};

// PROTOTYPE-SETUP (Settings, Slice 1): or anyone something of theirs is routed to.
const member = (ctx: MockContext, manager: ReturnType<typeof essRequester>) =>
    assertCanReview(ctx.mode, manager, findEmployee(ctx.params.employeeId));

export const atsRoutes: MockRoute[] = [
    // ---- settings & demo ----------------------------------------------------------------------------------
    route('GET', `${A}/settings`, ctx => run(ctx.mode, () => getSettings(ctx.mode))),
    route('PUT', `${A}/settings`, ctx => run(ctx.mode, () => updateSettings(ctx.mode, ctx.body))),
    // PROTOTYPE-SETUP (Timesheet module): Payroll settings → Projects (codes go in the body / query: they can hold "/").
    route('GET', `${A}/settings/projects`, ctx => run(ctx.mode, () => projectsView(ctx.mode))),
    route('POST', `${A}/settings/projects`, ctx => run(ctx.mode, () => createProject(ctx.mode, ctx.body))),
    route('PUT', `${A}/settings/projects`, ctx => run(ctx.mode, () => changeProject(ctx.mode, ctx.body))),
    route('DELETE', `${A}/settings/projects`, ctx => run(ctx.mode, () => deleteProject(ctx.mode, String(ctx.query.code ?? '')))),
    route('POST', `${A}/settings/projects/subs`, ctx => run(ctx.mode, () => createSub(ctx.mode, ctx.body))),
    route('DELETE', `${A}/settings/projects/subs`, ctx => run(ctx.mode, () => deleteSub(ctx.mode, String(ctx.query.project ?? ''), String(ctx.query.code ?? '')))),
    route('POST', `${A}/settings/non-project-codes`, ctx => run(ctx.mode, () => createNonProj(ctx.mode, ctx.body))),
    route('DELETE', `${A}/settings/non-project-codes`, ctx => run(ctx.mode, () => deleteNonProj(ctx.mode, String(ctx.query.code ?? '')))),
    // PROTOTYPE-SETUP (Attendance module): work days and shifts (company and per employee), effective-dated.
    route('GET', `${A}/work-schedule`, ctx => run(ctx.mode, () => workScheduleView(ctx.mode))),
    route('POST', `${A}/work-schedule/company`, ctx => run(ctx.mode, () => addCompanyShift(ctx.mode, ctx.body))),
    route('POST', `${A}/work-schedule/employees/:id`, ctx => run(ctx.mode, () => addEmployeeShift(ctx.mode, ctx.params.id!, ctx.body))),
    route('POST', `${A}/work-schedule/remove`, ctx => run(ctx.mode, () => removeShiftChange(ctx.mode, ctx.body))),
    // PROTOTYPE-SETUP (Attendance module: settings): the change log, per settings tab (att · ts · ot).
    route('GET', `${A}/settings/log`, ctx => run(ctx.mode, () => settingsLogOf(ctx.mode, typeof ctx.query.tab === 'string' ? ctx.query.tab : undefined))),
    // PROTOTYPE-SETUP (Final batch, Slice 1): "Run auto-submit now".
    route('POST', `${A}/demo/simulate-submission-day`, ctx => run(ctx.mode, () => runSubmissionDay(ctx.mode))),
    route('POST', `${A}/demo/run-auto-submit`, ctx => run(ctx.mode, () => runSubmissionDay(ctx.mode))),
    // PROTOTYPE-SETUP (Timesheet update, part 2): "Run reminders now (demo)".
    route('POST', `${A}/demo/run-timesheet-reminders`, ctx => run(ctx.mode, () => runTimesheetReminders(ctx.mode))),
    route('PUT', `${A}/demo/employee-life`, ess((ctx, me) => setEmployeeLife(ctx.mode, me, ctx.body))),
    route('POST', `${A}/demo/reset-today-check-in`, ctx => run(ctx.mode, () => resetTodayCheckIn(ctx.mode))),

    // ---- ESS: overview, check-in / out, attendance ------------------------------------------------------
    route('GET', `${A}/overview`, ess((ctx, me) => overviewOf(ctx.mode, me))),
    // PROTOTYPE-SETUP (Overview, Slice 3): the Overview's table, notifications and shortcut summaries.
    route('GET', `${A}/home`, ess((ctx, me) => homeOf(ctx.mode, me))),
    // PROTOTYPE-SETUP (Attendance module): "Download my attendance" (daily records or monthly summary, a range).
    // PROTOTYPE-SETUP (Attendance module): My team → Team attendance → Download report (whole team / chosen people).
    route('GET', `${A}/team/attendance/export`, ess((ctx, me) => {
        const ids = String(ctx.query.emp ?? '').split(',').filter(Boolean).map(Number);
        const team = teamOf(ctx.mode, me).filter(x => !ids.length || ids.includes(x.id));
        return attendanceExport(ctx.mode, team, ctx.query.kind === 'summary' ? 'summary' : 'daily', String(ctx.query.from ?? ''), String(ctx.query.to ?? ''));
    })),
    // PROTOTYPE-SETUP (Attendance module): My team → Team attendance is Payroll's Monthly summary limited to the team.
    route('GET', `${A}/team/attendance/month`, ess((ctx, me) => adminAttendanceMonth(ctx.mode, monthParam(ctx.query), undefined, teamOf(ctx.mode, me).map(x => x.id)))),
    route('GET', `${A}/team/attendance/record/:employeeId/:date`, ess((ctx, me) => {
        if (!teamOf(ctx.mode, me).some(x => String(x.id) === ctx.params.employeeId)) throw new RuleError('Not in your team.', 403);
        return adminDayRecord(ctx.mode, ctx.params.employeeId!, ctx.params.date!);
    })),
    // PROTOTYPE-SETUP (Attendance module): Payroll → Attendance (daily log, monthly summary, a day's record, download).
    route('GET', `${A}/payroll/admin/attendance/day`, ctx => run(ctx.mode, () => adminAttendanceDay(ctx.mode, dateParam(ctx.query), ctx.query.dept ? String(ctx.query.dept) : undefined))),
    route('GET', `${A}/payroll/admin/attendance/month`, ctx => run(ctx.mode, () => adminAttendanceMonth(ctx.mode, monthParam(ctx.query), ctx.query.dept ? String(ctx.query.dept) : undefined))),
    route('GET', `${A}/payroll/admin/attendance/record/:employeeId/:date`, ctx => run(ctx.mode, () => adminDayRecord(ctx.mode, ctx.params.employeeId!, ctx.params.date!))),
    route('GET', `${A}/payroll/admin/attendance/people`, ctx => run(ctx.mode, () => adminAttendancePeople(ctx.mode))),
    route('GET', `${A}/payroll/admin/attendance/export`, ctx =>
        run(ctx.mode, () =>
            adminAttendanceExport(ctx.mode, {
                kind: ctx.query.kind === 'summary' ? 'summary' : 'daily',
                from: String(ctx.query.from ?? ''),
                to: String(ctx.query.to ?? ''),
                ...(ctx.query.dept ? { dept: String(ctx.query.dept) } : {}),
                ids: String(ctx.query.emp ?? '').split(',').filter(Boolean).map(Number),
            })
        )
    ),
    route('GET', `${A}/attendance/export`, ess((ctx, me) => attendanceExport(ctx.mode, [me], ctx.query.kind === 'summary' ? 'summary' : 'daily', String(ctx.query.from ?? ''), String(ctx.query.to ?? '')))),
    route('POST', `${A}/check-in`, ess((ctx, me) => checkIn(ctx.mode, me, ctx.body as Parameters<typeof checkIn>[2]))),
    route('POST', `${A}/check-out`, ess((ctx, me) => checkOut(ctx.mode, me, ctx.body as Parameters<typeof checkOut>[2]))),
    // PROTOTYPE-SETUP (HR rules, Slice 1): check out of an earlier day still open (now, with outDays), and breaks.
    route('POST', `${A}/check-out/previous`, ess((ctx, me) => checkOutPrevious(ctx.mode, me, ctx.body as Parameters<typeof checkOutPrevious>[2]))),
    // PROTOTYPE-SETUP (Final batch, Slice 2): Attendance only mode — where they're working from.
    route('PUT', `${A}/working-from`, ess((ctx, me) => setWorkingFrom(ctx.mode, me, ctx.body))),
    route('POST', `${A}/breaks/start`, ess((ctx, me) => startBreak(ctx.mode, me))),
    route('POST', `${A}/breaks/end`, ess((ctx, me) => endBreak(ctx.mode, me))),
    route('PUT', `${A}/breaks`, ess((ctx, me) => updateTodayBreaks(ctx.mode, me, ctx.body))),
    route('PUT', `${A}/attendance/:date/breaks/:index`, ess((ctx, me) => updateBreakDescription(ctx.mode, me, ctx.params.date!, Number(ctx.params.index), ctx.body))),
    route('GET', `${A}/attendance`, ess((ctx, me) => attendanceMonthOf(ctx.mode, me, monthParam(ctx.query), { overtimeAtMinimum: true }))),
    route('GET', `${A}/corrections`, ess((ctx, me) => correctionsView(ctx.mode, me))),
    route('POST', `${A}/corrections`, ess((ctx, me) => createCorrection(ctx.mode, me, ctx.body))),
    route('POST', `${A}/corrections/:id/cancel`, ess((ctx, me) => cancelCorrection(ctx.mode, me, ctx.params.id!))),
    // PROTOTYPE-SETUP (My team, Slice 1): update a request that was sent back and send it again (to the manager first).
    route('POST', `${A}/corrections/:id/resubmit`, ess((ctx, me) => resubmitCorrection(ctx.mode, me, ctx.params.id!, ctx.body))),
    // PROTOTYPE-SETUP (Attendance module): edit a dispute before final approval (replaced; starts again at Level 1).
    route('PUT', `${A}/corrections/:id`, ess((ctx, me) => editCorrection(ctx.mode, me, ctx.params.id!, ctx.body))),

    // ---- ESS: my profile (PROTOTYPE-SETUP: Overview, Slice 1) ---------------------------------------------
    route('GET', `${A}/profile`, ess((ctx, me) => myProfileOf(ctx.mode, me))),
    route('POST', `${A}/profile/update-request`, ess((ctx, me) => createProfileRequest(ctx.mode, me, ctx.body))),
    route('POST', `${A}/profile/update-request/:id/withdraw`, ess((ctx, me) => withdrawProfileRequest(ctx.mode, me, ctx.params.id!))),

    // ---- ESS: timesheet ---------------------------------------------------------------------------------
    // PROTOTYPE-SETUP (Overview v2, Slice 2): ?date= may be any day of the week (as documented) — use its Monday.
    route('GET', `${A}/timesheet/week`, ess((ctx, me) => weekView(ctx.mode, me, dateParam(ctx.query)))),
    // PROTOTYPE-SETUP (Timesheet filing): the filing periods covering a date range (the Timesheet tab's Day / Week / Month).
    route('GET', `${A}/timesheet/periods`, ess((ctx, me) => timesheetPeriodsOf(ctx.mode, me, String(ctx.query.from ?? ''), String(ctx.query.to ?? '')))),
    route('GET', `${A}/timesheet/month`, ess((ctx, me) => timesheetMonthOf(ctx.mode, me, monthParam(ctx.query)))),
    // PROTOTYPE-SETUP (HR rules, Slice 3): the Notices panel's "Needs your action", across all weeks.
    route('GET', `${A}/timesheet/notices`, ess((ctx, me) => timesheetNoticesOf(ctx.mode, me))),
    route('POST', `${A}/timesheet/entries`, ess((ctx, me) => addEntry(ctx.mode, me, ctx.body))),
    // PROTOTYPE-SETUP (Final batch, Slice 3): template upload — check a CSV, then import its ready rows as draft.
    route('POST', `${A}/timesheet/import/preview`, ess((ctx, me) => previewImport(ctx.mode, me, ctx.body))),
    route('POST', `${A}/timesheet/import`, ess((ctx, me) => importTimesheet(ctx.mode, me, ctx.body))),
    // PROTOTYPE-SETUP (Timesheet v6, Slice 4): "Download timesheet".
    route('GET', `${A}/timesheet/export`, ess((ctx, me) => timesheetExportOf(ctx.mode, me, String(ctx.query.from ?? ''), String(ctx.query.to ?? '')))),
    route('PUT', `${A}/timesheet/entries/:entryId`, ess((ctx, me) => editEntry(ctx.mode, me, ctx.params.entryId!, ctx.body))),
    route('DELETE', `${A}/timesheet/entries/:entryId`, ess((ctx, me) => deleteEntry(ctx.mode, me, ctx.params.entryId!))),
    route('POST', `${A}/timesheet/weeks/:weekStart/submit`, ess((ctx, me) => submitWeek(ctx.mode, me, ctx.params.weekStart!, ctx.body))),

    // ---- ESS: leave (PROTOTYPE-SETUP: Final batch, Slice 1) ----------------------------------------------
    route('GET', `${A}/leave`, ess((ctx, me) => leaveViewOf(ctx.mode, me))),
    // PROTOTYPE-SETUP (Settings, Slice 1): who a new request goes to, per type.
    route('GET', `${A}/approval-lines`, ess((ctx, me) => approvalLinesOf(ctx.mode, me))),
    // PROTOTYPE-SETUP (Settings, Slice 5): the claim form's categories, limits, receipts and window.
    route('GET', `${A}/reimbursement-rules`, ess((ctx, me) => reimbursementRulesOf(ctx.mode, me))),
    route('POST', `${A}/leave/requests`, ess((ctx, me) => createLeaveRequest(ctx.mode, me, ctx.body))),
    // PROTOTYPE-SETUP (Leave policy settings): loss of pay (unpaid leave) — a leave request with lop = true.
    route('POST', `${A}/leave/lop`, ess((ctx, me) => createLopRequest(ctx.mode, me, ctx.body))),
    route('POST', `${A}/leave/requests/:id/withdraw`, ess((ctx, me) => withdrawLeaveRequest(ctx.mode, me, ctx.params.id!))),
    route('POST', `${A}/leave/requests/:id/resubmit`, ess((ctx, me) => resubmitLeaveRequest(ctx.mode, me, ctx.params.id!, ctx.body))),
    // PROTOTYPE-SETUP (Leave module): cancel approved leave (a cancellation request), and comp off.
    // PROTOTYPE-SETUP (Leave module): "Cancel from" — what goes back, or why past days can't be cancelled (dry run).
    route('GET', `${A}/leave/requests/:id/cancel-check`, ess((ctx, me) => leaveCancelCheck(ctx.mode, me, ctx.params.id!, String(ctx.query.from ?? '')))),
    route('POST', `${A}/leave/requests/:id/cancel`, ess((ctx, me) => requestLeaveCancellation(ctx.mode, me, ctx.params.id!, ctx.body))),
    // PROTOTYPE-SETUP (Leave module): change approved leave (a change request; the original stays until approved).
    route('POST', `${A}/leave/requests/:id/change`, ess((ctx, me) => requestLeaveChange(ctx.mode, me, ctx.params.id!, ctx.body))),
    route('POST', `${A}/leave/changes/:id/withdraw`, ess((ctx, me) => withdrawLeaveChange(ctx.mode, me, ctx.params.id!))),
    route('POST', `${A}/leave/changes/:id/resubmit`, ess((ctx, me) => resubmitLeaveChange(ctx.mode, me, ctx.params.id!, ctx.body))),
    route('POST', `${A}/leave/cancellations/:id/withdraw`, ess((ctx, me) => withdrawLeaveCancellation(ctx.mode, me, ctx.params.id!))),
    route('POST', `${A}/leave/cancellations/:id/resubmit`, ess((ctx, me) => resubmitLeaveCancellation(ctx.mode, me, ctx.params.id!, ctx.body))),
    route('GET', `${A}/leave/comp-off/check`, ess((ctx, me) => compOffCheck(ctx.mode, me, String(ctx.query.date ?? '')))),
    // PROTOTYPE-SETUP (Comp off calendar): one month of pickable days.
    route('GET', `${A}/leave/comp-off/calendar`, ess((ctx, me) => compOffCalendar(ctx.mode, me, String(ctx.query.month ?? ''), ctx.query.exclude ? String(ctx.query.exclude) : undefined))),
    route('POST', `${A}/leave/comp-off`, ess((ctx, me) => createCompOff(ctx.mode, me, ctx.body))),
    route('POST', `${A}/leave/comp-off/:id/withdraw`, ess((ctx, me) => withdrawCompOff(ctx.mode, me, ctx.params.id!))),
    route('POST', `${A}/leave/comp-off/:id/resubmit`, ess((ctx, me) => resubmitCompOff(ctx.mode, me, ctx.params.id!, ctx.body))),

    // ---- ESS: overtime ------------------------------------------------------------------------------------
    route('GET', `${A}/overtime`, ess((ctx, me) => overtimeViewOf(ctx.mode, me, monthParam(ctx.query)))),
    route('GET', `${A}/overtime/context`, ess((ctx, me) => overtimeContext(ctx.mode, me, dateParam(ctx.query)))),
    route('POST', `${A}/overtime`, ess((ctx, me) => createOvertime(ctx.mode, me, ctx.body))),
    route('POST', `${A}/overtime/:id/cancel`, ess((ctx, me) => cancelOvertime(ctx.mode, me, ctx.params.id!))),
    route('POST', `${A}/overtime/:id/resubmit`, ess((ctx, me) => resubmitOvertime(ctx.mode, me, ctx.params.id!, ctx.body))),

    // ---- ESS - Manager: my team -------------------------------------------------------------------------
    route('GET', `${A}/team/today`, ess((ctx, me) => teamToday(ctx.mode, me))),
    route('GET', `${A}/team/timesheets/week`, ess((ctx, me) => teamWeekGrid(ctx.mode, me, dateParam(ctx.query)))),
    route('GET', `${A}/team/timesheets/month`, ess((ctx, me) => teamMonthSummary(ctx.mode, me, monthParam(ctx.query)))),
    // PROTOTYPE-SETUP (Timesheet update, 18 Dec): Team timesheets → To approve, the week board, reports, and actions.
    route('GET', `${A}/team/timesheets/review`, ess((ctx, me) => reviewQueue(ctx.mode, { kind: 'MANAGER', me }))),
    route('GET', `${A}/team/timesheets/board`, ess((ctx, me) => reviewBoard(ctx.mode, { kind: 'MANAGER', me }, String(ctx.query.date ?? '')))),
    route('POST', `${A}/team/timesheets/approve`, ess((ctx, me) => approveMany(ctx.mode, { kind: 'MANAGER', me }, ctx.body?.items))),
    route('POST', `${A}/team/timesheets/remind`, ess((ctx, me) => remindLate(ctx.mode, { kind: 'MANAGER', me }, ctx.body?.items))),
    route('POST', `${A}/team/timesheets/:employeeId/:weekStart/ask-update`, ess((ctx, me) => askForUpdate(ctx.mode, { kind: 'MANAGER', me }, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.note))),
    route('GET', `${A}/team/timesheets/reports/people`, ess((ctx, me) => peopleReport(ctx.mode, { kind: 'MANAGER', me }, monthParam(ctx.query)))),
    route('GET', `${A}/team/timesheets/reports/project-hours`, ess((ctx, me) =>
        teamProjectHours(ctx.mode, { kind: 'MANAGER', me }, monthParam(ctx.query), { by: String(ctx.query.by ?? 'project'), approved: String(ctx.query.approved ?? '') === 'true' })
    )),
    route('GET', `${A}/team/members/:employeeId/timesheet/week`, ess((ctx, me) => weekView(ctx.mode, member(ctx, me), dateParam(ctx.query), { readOnly: true, viewer: me.id }))),
    route('GET', `${A}/team/members/:employeeId/timesheet/month`, ess((ctx, me) => timesheetMonthOf(ctx.mode, member(ctx, me), monthParam(ctx.query)))),
    // PROTOTYPE-SETUP (Leave fixes): an approver's read-only "View" of a team member's leave request.
    route('GET', `${A}/team/members/:employeeId/leave`, ess((ctx, me) => leaveViewOf(ctx.mode, member(ctx, me)))),
    // PROTOTYPE-SETUP (Attendance module): the team member summary's holidays, overtime and reimbursements.
    route('GET', `${A}/team/members/:employeeId/summary`, ess((ctx, me) => memberSummaryOf(ctx.mode, member(ctx, me), me))),
    route('GET', `${A}/team/members/:employeeId/attendance`, ess((ctx, me) => attendanceMonthOf(ctx.mode, member(ctx, me), monthParam(ctx.query)))),
    // PROTOTYPE-SETUP (My team, Slice 4): Team attendance (month grid) and the Leave calendar.
    route('GET', `${A}/team/attendance`, ess((ctx, me) => teamAttendance(ctx.mode, me, monthParam(ctx.query)))),
    route('GET', `${A}/team/leave`, ess((ctx, me) => teamLeave(ctx.mode, me, monthParam(ctx.query)))),
    route('GET', `${A}/team/approvals/counts`, ess((ctx, me) => teamApprovalCounts(ctx.mode, me))),
    route('GET', `${A}/team/approvals/timesheets`, ess((ctx, me) => timesheetQueue(ctx.mode, me, scopeParam(ctx.query)))),
    route('POST', `${A}/team/approvals/timesheets/:employeeId/:weekStart/approve`, ess((ctx, me) => approveWeek(ctx.mode, me, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.comment))),
    route('POST', `${A}/team/approvals/timesheets/:employeeId/:weekStart/send-back`, ess((ctx, me) => sendBackWeek(ctx.mode, me, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.comment))),
    // PROTOTYPE-SETUP (My team, Slice 1): "Ask for update" (send-back stays as an alias) and bulk approve.
    route('POST', `${A}/team/approvals/timesheets/:employeeId/:weekStart/ask-for-update`, ess((ctx, me) => sendBackWeek(ctx.mode, me, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.comment))),
    route('POST', `${A}/team/approvals/bulk-approve`, ess((ctx, me) => bulkApprove(ctx.mode, me, ctx.body))),
    // PROTOTYPE-SETUP (Leave & team, Slice 4): My team → Team reimbursements.
    route('GET', `${A}/team/reimbursements`, ess((ctx, me) => teamReimbursements(ctx.mode, me, String(ctx.query.month ?? '')))),
    route('GET', `${A}/team/approvals/requests/:requestType`, ess((ctx, me) => teamRequests(ctx.mode, me, typeParam(ctx.params), scopeParam(ctx.query)))),
    route('POST', `${A}/team/approvals/requests/:requestType/:id/approve`, ess((ctx, me) => decideRequest(ctx.mode, typeParam(ctx.params), ctx.params.id!, { role: 'MANAGER', manager: me }, 'APPROVED', ctx.body?.comment))),
    route('POST', `${A}/team/approvals/requests/:requestType/:id/reject`, ess((ctx, me) => decideRequest(ctx.mode, typeParam(ctx.params), ctx.params.id!, { role: 'MANAGER', manager: me }, 'REJECTED', ctx.body?.comment))),
    route('POST', `${A}/team/approvals/requests/:requestType/:id/ask-for-update`, ess((ctx, me) => decideRequest(ctx.mode, typeParam(ctx.params), ctx.params.id!, { role: 'MANAGER', manager: me }, 'UPDATE_REQUESTED', ctx.body?.comment))),

    // ---- Payroll: level 2, timesheet status, payroll months ---------------------------------------------
    route('GET', `${A}/payroll/approvals/counts`, ctx => run(ctx.mode, () => level2Counts(ctx.mode, roleParam(ctx.query)))),
    route('GET', `${A}/payroll/approvals/:requestType`, ctx => run(ctx.mode, () => level2Requests(ctx.mode, roleParam(ctx.query), level2TypeParam(ctx.params), scopeParam(ctx.query)))),
    route('POST', `${A}/payroll/approvals/:requestType/:id/approve`, ctx => run(ctx.mode, () => decideRequest(ctx.mode, level2TypeParam(ctx.params), ctx.params.id!, { role: roleParam(ctx.query) }, 'APPROVED', ctx.body?.comment))),
    route('POST', `${A}/payroll/approvals/:requestType/:id/reject`, ctx => run(ctx.mode, () => decideRequest(ctx.mode, level2TypeParam(ctx.params), ctx.params.id!, { role: roleParam(ctx.query) }, 'REJECTED', ctx.body?.comment))),
    // PROTOTYPE-SETUP (My team, Slice 5): level 2 asks for an update — straight back to the employee.
    route('POST', `${A}/payroll/approvals/:requestType/:id/ask-for-update`, ctx => run(ctx.mode, () => decideRequest(ctx.mode, level2TypeParam(ctx.params), ctx.params.id!, { role: roleParam(ctx.query) }, 'UPDATE_REQUESTED', ctx.body?.comment))),
    route('GET', `${A}/payroll/timesheet-status`, ctx => run(ctx.mode, () => timesheetStatusOrDefault(ctx))),
    // PROTOTYPE-SETUP (Final batch, Slice 1): timesheets at level 2 — Payroll's final approval.
    route('GET', `${A}/payroll/timesheets`, ctx => run(ctx.mode, () => payrollTimesheetQueue(ctx.mode, scopeParam(ctx.query)))),
    route('GET', `${A}/payroll/timesheets/:employeeId/week`, ctx => run(ctx.mode, () => payrollWeekView(ctx.mode, ctx.params.employeeId!, dateParam(ctx.query)))),
    // PROTOTYPE-SETUP (Final batch, Slice 4): the same review screen as the manager's (its month view).
    route('GET', `${A}/payroll/timesheets/:employeeId/month`, ctx => run(ctx.mode, () => payrollMonthView(ctx.mode, ctx.params.employeeId!, monthParam(ctx.query)))),
    route('POST', `${A}/payroll/timesheets/:employeeId/:weekStart/approve`, ctx => run(ctx.mode, () => payrollApproveWeek(ctx.mode, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.comment))),
    route('POST', `${A}/payroll/timesheets/:employeeId/:weekStart/send-back`, ctx => run(ctx.mode, () => payrollSendBackWeek(ctx.mode, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.comment))),
    route('POST', `${A}/payroll/timesheets/:employeeId/:weekStart/ask-for-update`, ctx => run(ctx.mode, () => payrollSendBackWeek(ctx.mode, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.comment))),
    // PROTOTYPE-SETUP (Payroll admin, Slices 1–5): the admin side — one tab per service, all employees, level 2.
    route('GET', `${A}/payroll/admin/counts`, ctx => run(ctx.mode, () => adminCounts(ctx.mode))),
    route('GET', `${A}/payroll/admin/approver-people`, ctx => run(ctx.mode, () => adminApproverPeople(ctx.mode))),
    // PROTOTYPE-SETUP (Leave email copies): the people "Also email these people" can pick.
    route('GET', `${A}/payroll/admin/email-copy-people`, ctx => run(ctx.mode, () => adminEmailCopyPeople(ctx.mode))),
    route('GET', `${A}/payroll/admin/people`, ctx => run(ctx.mode, () => adminPeople(ctx.mode))),
    route('GET', `${A}/payroll/admin/departments`, ctx => run(ctx.mode, () => adminDepartments(ctx.mode))),
    route('GET', `${A}/payroll/admin/requests/:requestType`, ctx => run(ctx.mode, () => adminRequests(ctx.mode, adminTypeParam(ctx.params)))),
    route('POST', `${A}/payroll/admin/requests/:requestType/bulk-approve`, ctx => run(ctx.mode, () => adminBulkApprove(ctx.mode, adminTypeParam(ctx.params), ctx.body))),
    route('POST', `${A}/payroll/admin/requests/:requestType/:id/approve`, ctx => run(ctx.mode, () => adminDecide(ctx.mode, adminTypeParam(ctx.params), ctx.params.id!, 'APPROVED', ctx.body?.comment))),
    route('POST', `${A}/payroll/admin/requests/:requestType/:id/reject`, ctx => run(ctx.mode, () => adminDecide(ctx.mode, adminTypeParam(ctx.params), ctx.params.id!, 'REJECTED', ctx.body?.comment))),
    route('POST', `${A}/payroll/admin/requests/:requestType/:id/ask-for-update`, ctx => run(ctx.mode, () => adminDecide(ctx.mode, adminTypeParam(ctx.params), ctx.params.id!, 'UPDATE_REQUESTED', ctx.body?.comment))),
    route('POST', `${A}/payroll/admin/requests/:requestType/:id/remind`, ctx => run(ctx.mode, () => adminRemind(ctx.mode, adminTypeParam(ctx.params), ctx.params.id!))),
    route('GET', `${A}/payroll/admin/timesheet/overview`, ctx => run(ctx.mode, () => adminTimesheetOverview(ctx.mode, monthParam(ctx.query)))),
    // PROTOTYPE-SETUP (Timesheet update, part 2): Hours by project.
    route('GET', `${A}/payroll/admin/timesheet/project-hours`, ctx =>
        run(ctx.mode, () =>
            adminProjectHours(ctx.mode, monthParam(ctx.query), {
                by: String(ctx.query.by ?? 'project'),
                department: String(ctx.query.department ?? '') || undefined,
                approved: String(ctx.query.approved ?? '') === 'true',
            })
        )
    ),
    // PROTOTYPE-SETUP (Timesheet update, 18 Dec): To sort out, All timesheets, Reports → By person, and actions.
    route('GET', `${A}/payroll/admin/timesheet/review`, ctx => run(ctx.mode, () => reviewQueue(ctx.mode, HR_VIEWER))),
    route('GET', `${A}/payroll/admin/timesheet/board`, ctx =>
        run(ctx.mode, () => reviewBoard(ctx.mode, HR_VIEWER, String(ctx.query.date ?? ''), { department: String(ctx.query.department ?? '') || undefined, q: String(ctx.query.q ?? '') }))
    ),
    route('POST', `${A}/payroll/admin/timesheet/approve`, ctx => run(ctx.mode, () => approveMany(ctx.mode, HR_VIEWER, ctx.body?.items))),
    route('POST', `${A}/payroll/admin/timesheet/remind`, ctx => run(ctx.mode, () => remindLate(ctx.mode, HR_VIEWER, ctx.body?.items))),
    route('POST', `${A}/payroll/admin/timesheet/nudge`, ctx => run(ctx.mode, () => nudgeApprover(ctx.mode, ctx.body?.approverId))),
    route('POST', `${A}/payroll/admin/timesheet/:employeeId/:weekStart/ask-update`, ctx =>
        run(ctx.mode, () => askForUpdate(ctx.mode, HR_VIEWER, ctx.params.employeeId!, ctx.params.weekStart!, ctx.body?.note))
    ),
    route('GET', `${A}/payroll/admin/timesheet/reports/people`, ctx => run(ctx.mode, () => peopleReport(ctx.mode, HR_VIEWER, monthParam(ctx.query), String(ctx.query.department ?? '') || undefined))),
    route('GET', `${A}/payroll/admin/timesheet/week`, ctx => run(ctx.mode, () => adminWeekGrid(ctx.mode, dateParam(ctx.query), String(ctx.query.department ?? '') || undefined))),
    route('GET', `${A}/payroll/admin/timesheet/month`, ctx => run(ctx.mode, () => adminMonthSummary(ctx.mode, monthParam(ctx.query), String(ctx.query.department ?? '') || undefined))),
    route('GET', `${A}/payroll/admin/leave/calendar`, ctx => run(ctx.mode, () => adminLeaveCalendar(ctx.mode, monthParam(ctx.query)))),
    route('GET', `${A}/payroll/admin/leave/off-today`, ctx => run(ctx.mode, () => adminOffToday(ctx.mode))),
    // PROTOTYPE-SETUP (Leave module): Payroll → Leave (Overview, Leaves, Balances, Add leave, Cancel, Mark active).
    route('GET', `${A}/payroll/admin/leave/overview`, ctx => run(ctx.mode, () => adminLeaveOverview(ctx.mode))),
    route('GET', `${A}/payroll/admin/leave/leaves`, ctx => run(ctx.mode, () => adminLeaveEntries(ctx.mode))),
    route('POST', `${A}/payroll/admin/leave/leaves`, ctx => run(ctx.mode, () => hrAddLeave(ctx.mode, ctx.body))),
    route('POST', `${A}/payroll/admin/leave/leaves/:id/cancel`, ctx => run(ctx.mode, () => hrCancelLeave(ctx.mode, ctx.params.id!, ctx.body))),
    route('GET', `${A}/payroll/admin/leave/balances`, ctx => run(ctx.mode, () => adminLeaveBalances(ctx.mode))),
    route('POST', `${A}/payroll/admin/leave/employees/:employeeId/mark-active`, ctx => run(ctx.mode, () => markActive(ctx.mode, ctx.params.employeeId!))),
    route('GET', `${A}/payroll/admin/leave/employees/:employeeId/types`, ctx => run(ctx.mode, () => adminEmployeeLeaveTypes(ctx.mode, ctx.params.employeeId!))),
    // PROTOTYPE-SETUP (Leave fixes): Balances → Adjust balance and Import opening balances.
    // PROTOTYPE-SETUP (Leave email notifications): the send log (request, level, recipient, time, status).
    route('GET', `${A}/payroll/admin/leave/email-log`, ctx => run(ctx.mode, () => leaveEmailLog(ctx.mode))),
    // PROTOTYPE-SETUP (Bulk attendance upload): Payroll → Attendance, review then import.
    route('POST', `${A}/payroll/admin/attendance/upload/review`, ctx => run(ctx.mode, () => reviewAttendanceUpload(ctx.mode, ctx.body))),
    route('POST', `${A}/payroll/admin/attendance/upload`, ctx => run(ctx.mode, () => importAttendanceUpload(ctx.mode, ctx.body))),
    route('GET', `${A}/payroll/admin/leave/opening-balances`, ctx => run(ctx.mode, () => openingBalanceContext(ctx.mode))),
    route('POST', `${A}/payroll/admin/leave/opening-balances`, ctx => run(ctx.mode, () => importOpeningBalances(ctx.mode, ctx.body))),
    route('POST', `${A}/payroll/admin/leave/:employeeId/adjust`, ctx => run(ctx.mode, () => adjustLeaveBalance(ctx.mode, ctx.params.employeeId!, ctx.body))),
    route('GET', `${A}/payroll/admin/leave/:employeeId`, ctx => run(ctx.mode, () => adminLeaveViewOf(ctx.mode, ctx.params.employeeId!))),
    // PROTOTYPE-SETUP (Leave module): Payroll settings → Leave Policies.
    route('GET', `${A}/leave-settings`, ctx => run(ctx.mode, () => leaveSettingsView(ctx.mode))),
    route('PUT', `${A}/leave-settings/config`, ctx => run(ctx.mode, () => updateLeaveConfig(ctx.mode, ctx.body))),
    route('POST', `${A}/leave-settings/types`, ctx => run(ctx.mode, () => addLeaveType(ctx.mode, ctx.body))),
    route('PUT', `${A}/leave-settings/types/:id`, ctx => run(ctx.mode, () => updateLeaveType(ctx.mode, ctx.params.id!, ctx.body))),
    route('POST', `${A}/leave-settings/types/:id/active`, ctx => run(ctx.mode, () => setLeaveTypeActive(ctx.mode, ctx.params.id!, ctx.body))),
    route('DELETE', `${A}/leave-settings/types/:id`, ctx => run(ctx.mode, () => removeLeaveType(ctx.mode, ctx.params.id!))),
    route('POST', `${A}/leave-settings/holidays`, ctx => run(ctx.mode, () => addPublicHoliday(ctx.mode, ctx.body))),
    route('POST', `${A}/leave-settings/holidays/bulk`, ctx => run(ctx.mode, () => importPublicHolidays(ctx.mode, ctx.body))),
    route('PUT', `${A}/leave-settings/holidays/:date`, ctx => run(ctx.mode, () => updatePublicHoliday(ctx.mode, ctx.params.date!, ctx.body))),
    route('DELETE', `${A}/leave-settings/holidays/:date`, ctx => run(ctx.mode, () => removePublicHoliday(ctx.mode, ctx.params.date!))),
    route('GET', `${A}/payroll/months`, ctx => run(ctx.mode, () => payrollMonths(ctx.mode))),
    route('GET', `${A}/payroll/months/:month`, ctx => run(ctx.mode, () => payrollMonthStatus(ctx.mode, monthOrFail(ctx.params.month)))),
    route('POST', `${A}/payroll/months/:month/process`, ctx =>
        run(ctx.mode, () => processPayrollMonth(ctx.mode, monthOrFail(ctx.params.month), { force: ctx.query.force === '1' || ctx.body?.force === true }))
    ),
    // PROTOTYPE-SETUP (Settings, Slice 6): the Demo controls' payroll (demo only).
    route('GET', `${A}/payroll/demo`, ctx => run(ctx.mode, () => payrollDemoOf(ctx.mode))),
    route('POST', `${A}/payroll/months/:month/undo`, ctx => run(ctx.mode, () => undoPayrollMonth(ctx.mode, monthOrFail(ctx.params.month)))),
];
