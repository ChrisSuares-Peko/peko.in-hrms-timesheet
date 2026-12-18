// PROTOTYPE-SETUP: ESS Service 1 — Attendance & Timesheet API client. Contract: docs/api/attendance-timesheet.md.
// Same conventions as the Payroll API modules: `${userType}/${userId}/payroll/ats/...`, SuccessGenericResponse,
// `false` on error. Rule errors (overlap, locked day, approved week, ...) come back as 4xx: ApiClient's
// interceptor shows the server message as a toast, so callers only need to check for `false`.
import { SuccessGenericResponse } from '@customtypes/general';
import { setWeekStart } from '@src/prototype/rules/attendance';
import type { AttendanceImportRow } from '@src/prototype/rules/attendanceImport';
import type { SubmissionAcknowledgement } from '@src/prototype/rules/timesheetFiling';
import type { ImportPreview } from '@src/prototype/rules/timesheetImport';
import { ApiClient } from '@src/services/config';

import type {
    AdminCounts,
    AdminLeaveBalances,
    AdminLeaveEntry,
    AdminLeaveOverview,
    AdminOffToday,
    CompOffCalendar,
    CompOffCheck,
    HrAddLeaveInput,
    LeaveSettingsView,
    LeaveTypeConfig,
    LeaveTypeInput,
    LeavePolicy,
    LeaveBalance,
    LeaveCalendarInfo,
    AdminRequestRow,
    AdminRequestType,
    AdminTimesheetOverview,
    ProjectHoursReport,
    TsBoard,
    TsBulkResult,
    TsPeopleReport,
    TsReviewQueue,
    PersonRef,
    ReimbursementRules,
    ApprovalCounts,
    AtsOverview,
    AtsSettings,
    SettingsLogEntry,
    AdminAttendanceDay,
    AdminAttendanceMonth,
    AdminDayRecord,
    MemberSummaryView,
    AttendanceExport,
    AttendanceExportKind,
    ShiftEntryInput,
    WorkScheduleView,
    AttendanceCorrection,
    AttendanceBreak,
    AttendanceMonthView,
    CorrectionInput,
    EssHomeView,
    LeaveCancelCheck,
    LeaveRequestInput,
    LeaveHalf,
    LeaveView,
    MyProfileView,
    OvertimeContext,
    OvertimeInput,
    OvertimeRequest,
    OvertimeView,
    PayrollMonthStatus,
    PersonalDetails,
    QueueScope,
    RequestItem,
    SubmissionRunResult,
    TeamMonthSummary,
    TeamTodayView,
    TeamWeekGrid,
    TimesheetApprovalItem,
    TimesheetEntryInput,
    TimesheetMonthView,
    TimesheetNotices,
    TimesheetWeekView,
    TeamAttendanceView,
    TeamReimbursementsView,
    TeamLeaveView,
    WorkLocation,
    TimesheetFilingSettings,
    ProjectsView,
} from './types';

export interface AtsScope {
    userType: string;
    userId: number;
}

/** PROTOTYPE-SETUP (Final batch, Slice 1): leave (→ HR) and reimbursements (→ Admin) go to the manager first too. */
export type AtsRequestType = 'attendance' | 'overtime' | 'leave' | 'reimbursement';

export type CorrectionWithStatus = AttendanceCorrection & { statusLabel: string };

type Method = 'get' | 'post' | 'put' | 'delete';

const base = ({ userType, userId }: AtsScope) => `${userType}/${userId}/payroll/ats`;

const call = async <T>(
    scope: AtsScope,
    method: Method,
    path: string,
    options: { body?: unknown; params?: Record<string, unknown> } = {}
): Promise<T | false> => {
    try {
        const url = `${base(scope)}/${path}`;
        const config = options.params ? { params: options.params } : undefined;
        let res: SuccessGenericResponse<T>;
        if (method === 'get') res = await ApiClient.get(url, config);
        else if (method === 'delete') res = await ApiClient.delete(url, config);
        else if (method === 'put') res = await ApiClient.put(url, options.body ?? {}, config);
        else res = await ApiClient.post(url, options.body ?? {}, config);
        return res.data;
    } catch {
        return false;
    }
};

// ---- settings & demo ----------------------------------------------------------------------------------

/** PROTOTYPE-SETUP (Timesheet update, part 2): the screens' weeks start where the company's (payroll cycle's) do. */
const applyWeekStart = <T extends { weekStart?: unknown; weekStartDay?: number }>(v: T | false | undefined) => {
    const day = typeof v === 'object' && v ? (v.weekStartDay ?? (typeof v.weekStart === 'number' ? v.weekStart : undefined)) : undefined;
    if (typeof day === 'number') setWeekStart(day);
    return v;
};
export const getAtsSettings = (s: AtsScope) => call<AtsSettings>(s, 'get', 'settings').then(applyWeekStart);
export const updateAtsSettings = (
    s: AtsScope,
    body: Omit<Partial<AtsSettings>, 'leavePolicy' | 'timesheetFiling'> & { leavePolicy?: Partial<LeavePolicy>; timesheetFiling?: Partial<TimesheetFilingSettings> }
) =>
    call<AtsSettings>(s, 'put', 'settings', { body });
/** PROTOTYPE-SETUP (Timesheet module): Payroll settings → Projects (each change saves straight away). */
export const getProjects = (s: AtsScope) => call<ProjectsView>(s, 'get', 'settings/projects');
export const addProjectCode = (s: AtsScope, body: { code: string; name: string }) => call<ProjectsView>(s, 'post', 'settings/projects', { body });
export const changeProjectCode = (s: AtsScope, body: { code: string; name?: string; archived?: boolean }) => call<ProjectsView>(s, 'put', 'settings/projects', { body });
export const removeProjectCode = (s: AtsScope, code: string) => call<ProjectsView>(s, 'delete', 'settings/projects', { params: { code } });
export const addSubProject = (s: AtsScope, body: { project: string; code: string; name: string }) => call<ProjectsView>(s, 'post', 'settings/projects/subs', { body });
export const removeSubProject = (s: AtsScope, project: string, code: string) => call<ProjectsView>(s, 'delete', 'settings/projects/subs', { params: { project, code } });
export const addNonProjectCode = (s: AtsScope, body: { code: string; name: string }) => call<ProjectsView>(s, 'post', 'settings/non-project-codes', { body });
export const removeNonProjectCode = (s: AtsScope, code: string) => call<ProjectsView>(s, 'delete', 'settings/non-project-codes', { params: { code } });
/** PROTOTYPE-SETUP (Attendance module): work days and shifts (company and per employee), effective-dated. */
export const getWorkSchedule = (s: AtsScope) => call<WorkScheduleView>(s, 'get', 'work-schedule');
export const addCompanyShift = (s: AtsScope, body: ShiftEntryInput) => call<WorkScheduleView>(s, 'post', 'work-schedule/company', { body });
export const addEmployeeShift = (s: AtsScope, employeeId: number, body: ShiftEntryInput) => call<WorkScheduleView>(s, 'post', `work-schedule/employees/${employeeId}`, { body });
export const removeShiftChange = (s: AtsScope, body: { employeeId?: number | null; from: string }) => call<WorkScheduleView>(s, 'post', 'work-schedule/remove', { body });
/** PROTOTYPE-SETUP (Attendance module: settings): the settings change log for one tab, newest first. */
export const getSettingsLog = (s: AtsScope, tab: SettingsLogEntry['tab']) => call<SettingsLogEntry[]>(s, 'get', 'settings/log', { params: { tab } });
/** Demo control: every open week goes to the manager now, as if today were the submission day. */
/** PROTOTYPE-SETUP (Final batch, Slice 1): "Run auto-submit now" (demo). */
export const runAutoSubmitNow = (s: AtsScope) => call<SubmissionRunResult>(s, 'post', 'demo/run-auto-submit');
/** PROTOTYPE-SETUP (Timesheet update, part 2): "Run reminders now (demo)" — how many reminders went. */
export const runTimesheetRemindersNow = (s: AtsScope) => call<{ sent: number }>(s, 'post', 'demo/run-timesheet-reminders');
/** PROTOTYPE-SETUP (Final batch, Slice 1): the persona's joining and leaving dates, for the leave demo. */
export const setEmployeeLife = (s: AtsScope, body: { dateOfJoin?: string | null; exitDate?: string | null; status?: 'PROBATION' | 'ACTIVE' }) =>
    call<LeaveView>(s, 'put', 'demo/employee-life', { body });
export const simulateSubmissionDay = (s: AtsScope) =>
    call<SubmissionRunResult>(s, 'post', 'demo/simulate-submission-day');
/** PROTOTYPE-SETUP (Overview, Slice 1) — demo control: clear today's check-in for both ESS personas. */
export const resetTodayCheckIn = (s: AtsScope) => call<{ cleared: number }>(s, 'post', 'demo/reset-today-check-in');

// ---- ESS: my profile (PROTOTYPE-SETUP: Overview, Slice 1) ------------------------------------------------

export const getMyProfile = (s: AtsScope) => call<MyProfileView>(s, 'get', 'profile');
/** PROTOTYPE-SETUP (Overview, Slice 3): the Overview's status table, notifications and shortcut summaries. */
export const getEssHome = (s: AtsScope) => call<EssHomeView>(s, 'get', 'home');
/** Send the changed personal details to HR; the profile changes when HR approves. */
export const sendProfileUpdate = (s: AtsScope, body: Partial<PersonalDetails>) =>
    call<MyProfileView>(s, 'post', 'profile/update-request', { body });
export const withdrawProfileUpdate = (s: AtsScope, id: string) =>
    call<MyProfileView>(s, 'post', `profile/update-request/${id}/withdraw`);

// ---- ESS ------------------------------------------------------------------------------------------------

export const getOverview = (s: AtsScope) => call<AtsOverview>(s, 'get', 'overview');
/** PROTOTYPE-SETUP (Attendance module): Payroll → Attendance. */
export const getAdminAttendanceDay = (s: AtsScope, date: string, dept?: string) => call<AdminAttendanceDay>(s, 'get', 'payroll/admin/attendance/day', { params: { date, ...(dept ? { dept } : {}) } });
export const getAdminAttendanceMonth = (s: AtsScope, month: string, dept?: string) => call<AdminAttendanceMonth>(s, 'get', 'payroll/admin/attendance/month', { params: { month, ...(dept ? { dept } : {}) } });
export const getAdminDayRecord = (s: AtsScope, employeeId: number, date: string) => call<AdminDayRecord>(s, 'get', `payroll/admin/attendance/record/${employeeId}/${date}`);
export const getAdminAttendancePeople = (s: AtsScope) => call<PersonRef[]>(s, 'get', 'payroll/admin/attendance/people');
export const getAdminAttendanceExport = (s: AtsScope, params: { kind: AttendanceExportKind; from: string; to: string; employees?: number[] }) =>
    call<AttendanceExport>(s, 'get', 'payroll/admin/attendance/export', { params: { kind: params.kind, from: params.from, to: params.to, emp: (params.employees ?? []).join(',') } });
/** PROTOTYPE-SETUP (Attendance module): My team → Team attendance — Payroll's Monthly summary for the team. */
export const getTeamAttendanceMonth = (s: AtsScope, month: string) => call<AdminAttendanceMonth>(s, 'get', 'team/attendance/month', { params: { month } });
export const getTeamDayRecord = (s: AtsScope, employeeId: number, date: string) => call<AdminDayRecord>(s, 'get', `team/attendance/record/${employeeId}/${date}`);
/** PROTOTYPE-SETUP (Attendance module): My team → Team attendance → Download attendance report. */
export const getTeamAttendanceExport = (s: AtsScope, params: { kind: AttendanceExportKind; from: string; to: string; employees?: number[] }) =>
    call<AttendanceExport>(s, 'get', 'team/attendance/export', { params: { kind: params.kind, from: params.from, to: params.to, emp: (params.employees ?? []).join(',') } });
/** PROTOTYPE-SETUP (Attendance module): "Download my attendance". */
export const getMyAttendanceExport = (s: AtsScope, params: { kind: AttendanceExportKind; from: string; to: string }) => call<AttendanceExport>(s, 'get', 'attendance/export', { params });
/** PROTOTYPE-SETUP (Attendance module): `at` = an edited time (when HR allows it), `location` / `client` = working from. */
export const checkIn = (s: AtsScope, body?: { at?: string; location?: string; client?: string }) => call<AtsOverview>(s, 'post', 'check-in', { body: body ?? {} });
/** `at` + `date` = the time and date they left (when HR allows editing the check-out). */
export const checkOut = (s: AtsScope, body?: { at?: string; date?: string; location?: string; client?: string }) => call<AtsOverview>(s, 'post', 'check-out', { body: body ?? {} });

export const getAttendanceMonth = (s: AtsScope, month: string) =>
    call<AttendanceMonthView>(s, 'get', 'attendance', { params: { month } });
export const getCorrections = (s: AtsScope) => call<CorrectionWithStatus[]>(s, 'get', 'corrections');
export const createCorrection = (s: AtsScope, body: CorrectionInput) =>
    call<AttendanceCorrection>(s, 'post', 'corrections', { body });
export const cancelCorrection = (s: AtsScope, id: string) =>
    call<CorrectionWithStatus[]>(s, 'post', `corrections/${id}/cancel`);
/** PROTOTYPE-SETUP (My team, Slice 2): update a request that was sent back and send it again (to the manager first). */
/** PROTOTYPE-SETUP (Attendance module): edit a dispute before final approval — replaced by a new one at Level 1. */
export const editCorrection = (s: AtsScope, id: string, body: { checkIn: string | null; checkOut: string | null; outDays: number; reason: string }) =>
    call<AttendanceCorrection>(s, 'put', `corrections/${id}`, { body });
export const resubmitCorrection = (s: AtsScope, id: string, body: { checkIn: string | null; checkOut: string | null; outDays: number; reason: string }) =>
    call<CorrectionWithStatus[]>(s, 'post', `corrections/${id}/resubmit`, { body });
// PROTOTYPE-SETUP (HR rules, Slice 1): no automatic check-out — check out of an earlier day still open; breaks.
export const checkOutPrevious = (s: AtsScope, body?: { at?: string; date?: string; location?: string; client?: string }) => call<AtsOverview>(s, 'post', 'check-out/previous', { body: body ?? {} });
/** PROTOTYPE-SETUP (Final batch, Slice 2): Attendance only mode — "Working from". */
export const setWorkingFrom = (s: AtsScope, body: { location: WorkLocation; client?: string }) => call<AtsOverview>(s, 'put', 'working-from', { body });
export const startBreak = (s: AtsScope) => call<AtsOverview>(s, 'post', 'breaks/start');
export const endBreak = (s: AtsScope) => call<AtsOverview>(s, 'post', 'breaks/end');
/** Today's breaks, edited directly (past breaks change through a correction). */
export const updateTodayBreaks = (s: AtsScope, breaks: AttendanceBreak[]) => call<AtsOverview>(s, 'put', 'breaks', { body: { breaks } });
/** A break's description, from the timesheet. Answers with that day's week. */
export const updateBreakDescription = (s: AtsScope, date: string, index: number, description: string) =>
    call<TimesheetWeekView>(s, 'put', `attendance/${date}/breaks/${index}`, { body: { description } });

/** PROTOTYPE-SETUP (HR rules, Slice 3): the Timesheet tab's "Needs your action", across all weeks. */
export const getTimesheetNotices = (s: AtsScope) => call<TimesheetNotices>(s, 'get', 'timesheet/notices');

/** The filing period containing `date` (a day, a week or a month — the company's frequency). */
export const getTimesheetWeek = (s: AtsScope, date: string) =>
    call<TimesheetWeekView>(s, 'get', 'timesheet/week', { params: { date } }).then(applyWeekStart);
/** PROTOTYPE-SETUP (Timesheet filing): every filing period overlapping from → to (at most two months). */
export const getTimesheetPeriods = (s: AtsScope, from: string, to: string) =>
    call<TimesheetWeekView[]>(s, 'get', 'timesheet/periods', { params: { from, to } });
export const getTimesheetMonth = (s: AtsScope, month: string) =>
    call<TimesheetMonthView>(s, 'get', 'timesheet/month', { params: { month } });
export const addEntry = (s: AtsScope, body: TimesheetEntryInput) =>
    call<TimesheetWeekView>(s, 'post', 'timesheet/entries', { body });
/** PROTOTYPE-SETUP (Final batch, Slice 3): template upload — check the file, then import its ready rows. */
export const previewTimesheetImport = (s: AtsScope, csv: string) => call<ImportPreview>(s, 'post', 'timesheet/import/preview', { body: { csv } });
export const importTimesheet = (s: AtsScope, csv: string) => call<{ imported: number }>(s, 'post', 'timesheet/import', { body: { csv } });
/** PROTOTYPE-SETUP (Timesheet v6, Slice 4): "Download timesheet" — the rows (header first) from → to, at most a year. */
export const getTimesheetExport = (s: AtsScope, from: string, to: string) =>
    call<{ rows: string[][]; entries: number; loggedMinutes: number }>(s, 'get', 'timesheet/export', { params: { from, to } });
export const editEntry = (s: AtsScope, entryId: string, body: TimesheetEntryInput) =>
    call<TimesheetWeekView>(s, 'put', `timesheet/entries/${entryId}`, { body });
export const deleteEntry = (s: AtsScope, entryId: string) =>
    call<TimesheetWeekView>(s, 'delete', `timesheet/entries/${entryId}`);
/**
 * Submit (or resubmit) the period starting `weekStart`. PROTOTYPE-SETUP (Timesheet filing): `acknowledged` = the
 * warnings the employee chose to continue past (overlaps, gaps over 5 minutes) — recorded in the period's history.
 */
export const submitWeek = (s: AtsScope, weekStart: string, acknowledged?: SubmissionAcknowledgement) =>
    call<TimesheetWeekView>(s, 'post', `timesheet/weeks/${weekStart}/submit`, { body: { acknowledged: acknowledged ?? {} } });

export const getOvertime = (s: AtsScope, month?: string) =>
    call<OvertimeView>(s, 'get', 'overtime', month ? { params: { month } } : {});
export const getOvertimeContext = (s: AtsScope, date: string) =>
    call<OvertimeContext>(s, 'get', 'overtime/context', { params: { date } });
export const createOvertime = (s: AtsScope, body: OvertimeInput) =>
    call<OvertimeRequest>(s, 'post', 'overtime', { body });
export const cancelOvertime = (s: AtsScope, id: string) => call<OvertimeView>(s, 'post', `overtime/${id}/cancel`);
export const resubmitOvertime = (s: AtsScope, id: string, body: { date: string; minutes: number; description: string }) =>
    call<OvertimeView>(s, 'post', `overtime/${id}/resubmit`, { body });

// ---- ESS - Manager: my team ---------------------------------------------------------------------------

export const getTeamToday = (s: AtsScope) => call<TeamTodayView>(s, 'get', 'team/today');
export const getTeamWeek = (s: AtsScope, date: string) =>
    call<TeamWeekGrid>(s, 'get', 'team/timesheets/week', { params: { date } });
export const getTeamMonth = (s: AtsScope, month: string) =>
    call<TeamMonthSummary>(s, 'get', 'team/timesheets/month', { params: { month } });
export const getMemberWeek = (s: AtsScope, employeeId: number, date: string) =>
    call<TimesheetWeekView>(s, 'get', `team/members/${employeeId}/timesheet/week`, { params: { date } });
export const getMemberMonth = (s: AtsScope, employeeId: number, month: string) =>
    call<TimesheetMonthView>(s, 'get', `team/members/${employeeId}/timesheet/month`, { params: { month } });
/** PROTOTYPE-SETUP (Attendance module): the team member summary's holidays, overtime and reimbursements. */
export const getMemberSummary = (s: AtsScope, employeeId: number) => call<MemberSummaryView>(s, 'get', `team/members/${employeeId}/summary`);
export const getMemberAttendance = (s: AtsScope, employeeId: number, month: string) =>
    call<AttendanceMonthView>(s, 'get', `team/members/${employeeId}/attendance`, { params: { month } });

/** "update" → the ask-for-update endpoint (PROTOTYPE-SETUP: My team). */
const decisionPath = (d: 'approve' | 'reject' | 'update') => (d === 'update' ? 'ask-for-update' : d);

/** PROTOTYPE-SETUP (My team, Slice 4): Team attendance (month grid) and the Leave calendar. */
export const getTeamAttendance = (s: AtsScope, month: string) => call<TeamAttendanceView>(s, 'get', 'team/attendance', { params: { month } });
export const getTeamLeave = (s: AtsScope, month: string) => call<TeamLeaveView>(s, 'get', 'team/leave', { params: { month } });
/** PROTOTYPE-SETUP (Leave & team, Slice 4): My team → Team reimbursements (one month). */
export const getTeamReimbursements = (s: AtsScope, month: string) => call<TeamReimbursementsView>(s, 'get', 'team/reimbursements', { params: { month } });

export const getTeamApprovalCounts = (s: AtsScope) => call<ApprovalCounts>(s, 'get', 'team/approvals/counts');
export const getTimesheetQueue = (s: AtsScope, scope: QueueScope) =>
    call<TimesheetApprovalItem[]>(s, 'get', 'team/approvals/timesheets', { params: { scope } });
export const approveWeek = (s: AtsScope, employeeId: number, weekStart: string, comment?: string) =>
    call<TimesheetApprovalItem>(s, 'post', `team/approvals/timesheets/${employeeId}/${weekStart}/approve`, { body: { comment } });
export const sendBackWeek = (s: AtsScope, employeeId: number, weekStart: string, comment: string) =>
    call<TimesheetApprovalItem>(s, 'post', `team/approvals/timesheets/${employeeId}/${weekStart}/send-back`, { body: { comment } });
export const getTeamRequests = (s: AtsScope, type: AtsRequestType, scope: QueueScope) =>
    call<RequestItem[]>(s, 'get', `team/approvals/requests/${type}`, { params: { scope } });
export const decideTeamRequest = (
    s: AtsScope,
    type: AtsRequestType,
    id: string,
    decision: 'approve' | 'reject' | 'update',
    comment?: string
) => call<RequestItem>(s, 'post', `team/approvals/requests/${type}/${id}/${decisionPath(decision)}`, { body: { comment } });

/** PROTOTYPE-SETUP (My team, Slice 3): approve several level-1 items at once. */
export const bulkApproveTeam = (
    s: AtsScope,
    items: ({ kind: 'timesheet'; employeeId: number; weekStart: string } | { kind: AtsRequestType; id: string })[]
) => call<{ approved: number; failed: { reason: string }[] }>(s, 'post', 'team/approvals/bulk-approve', { body: { items } });
export const askForUpdateWeek = (s: AtsScope, employeeId: number, weekStart: string, comment: string) =>
    call<TimesheetApprovalItem>(s, 'post', `team/approvals/timesheets/${employeeId}/${weekStart}/ask-for-update`, { body: { comment } });

// ---- Payroll ----------------------------------------------------------------------------------------------

// PROTOTYPE-SETUP (Payroll admin, Slice 6): the Level 2 approvals and Timesheet status calls are gone — the admin
// side uses payroll/admin/* (below).
export const getPayrollMonths = (s: AtsScope) => call<PayrollMonthStatus[]>(s, 'get', 'payroll/months');
export const getPayrollMonth = (s: AtsScope, month: string) =>
    call<PayrollMonthStatus>(s, 'get', `payroll/months/${month}`);
export const processPayrollMonth = (s: AtsScope, month: string) =>
    call<PayrollMonthStatus>(s, 'post', `payroll/months/${month}/process`);
/** PROTOTYPE-SETUP (Settings, Slice 6): the Demo controls' payroll (demo only). */
export const getPayrollDemo = (s: AtsScope) =>
    call<{ processedUpTo: string; processedUpToLabel: string; month: string; monthLabel: string; processed: boolean; blockingEmployees: number }>(s, 'get', 'payroll/demo');
export const processPayrollDemo = (s: AtsScope, month: string, force: boolean) =>
    call<PayrollMonthStatus>(s, 'post', `payroll/months/${month}/process`, { body: { force } });
export const undoPayrollDemo = (s: AtsScope, month: string) => call<unknown>(s, 'post', `payroll/months/${month}/undo`);

// ---- leave (PROTOTYPE-SETUP: Final batch, Slice 1) ---------------------------------------------------------

/** The Leave page: leave year, balances and ledger, late deductions, probation / exit notes, requests. */
export const getLeaveView = (s: AtsScope) => call<LeaveView>(s, 'get', 'leave');
/** PROTOTYPE-SETUP (Settings, Slice 5): the claim form's rules and what's already claimed per category and month. */
export const getReimbursementRules = (s: AtsScope) =>
    call<ReimbursementRules & { today: string; usage: { category: string; month: string; amount: number }[] }>(s, 'get', 'reimbursement-rules');
/** PROTOTYPE-SETUP (Settings, Slice 1): "Approval: Arjun Mehta (manager), then Payroll team." per request type. */
export const getApprovalLines = (s: AtsScope) =>
    call<Record<'attendance' | 'overtime' | 'leave' | 'reimbursement' | 'timesheet', string>>(s, 'get', 'approval-lines');
export const applyForLeave = (s: AtsScope, body: LeaveRequestInput) => call<LeaveView>(s, 'post', 'leave/requests', { body });
/** PROTOTYPE-SETUP (Leave policy settings): request loss of pay (Full / Half days, From, To, Which half, Reason). */
export const requestLop = (s: AtsScope, body: Omit<LeaveRequestInput, 'type' | 'proof' | 'eventDate'>) => call<LeaveView>(s, 'post', 'leave/lop', { body });
export const withdrawLeave = (s: AtsScope, id: string) => call<LeaveView>(s, 'post', `leave/requests/${id}/withdraw`);
export const resubmitLeave = (s: AtsScope, id: string, body: { type?: string; start: string; end: string; half: LeaveHalf | null; reason: string; proof?: { name: string } | null }) =>
    call<LeaveView>(s, 'post', `leave/requests/${id}/resubmit`, { body });
/** PROTOTYPE-SETUP (Leave module): cancel approved leave (a cancellation request that goes to the leave approvers). */
export const cancelLeave = (s: AtsScope, id: string, reason: string, from?: string) =>
    call<LeaveView>(s, 'post', `leave/requests/${id}/cancel`, { body: { reason, ...(from ? { from } : {}) } });
/** PROTOTYPE-SETUP (Leave module): "Cancel from" a date — the days going back, or why past days can't be cancelled. */
export const checkLeaveCancel = (s: AtsScope, id: string, from: string) => call<LeaveCancelCheck>(s, 'get', `leave/requests/${id}/cancel-check`, { params: { from } });
/** PROTOTYPE-SETUP (Leave module): change approved leave — a change request; the original stays until it's approved. */
export const changeLeave = (s: AtsScope, id: string, body: LeaveRequestInput) => call<LeaveView>(s, 'post', `leave/requests/${id}/change`, { body });
export const withdrawLeaveChange = (s: AtsScope, id: string) => call<LeaveView>(s, 'post', `leave/changes/${id}/withdraw`);
export const resubmitLeaveChange = (s: AtsScope, id: string, body: LeaveRequestInput) => call<LeaveView>(s, 'post', `leave/changes/${id}/resubmit`, { body });
export const withdrawLeaveCancellation = (s: AtsScope, id: string) => call<LeaveView>(s, 'post', `leave/cancellations/${id}/withdraw`);
export const resubmitLeaveCancellation = (s: AtsScope, id: string, reason: string) =>
    call<LeaveView>(s, 'post', `leave/cancellations/${id}/resubmit`, { body: { reason } });
/** PROTOTYPE-SETUP (Leave module): comp off — what a worked day earns, the request, withdraw, update and resubmit. */
export const checkCompOff = (s: AtsScope, date: string) => call<CompOffCheck>(s, 'get', 'leave/comp-off/check', { params: { date } });
/** PROTOTYPE-SETUP (Comp off calendar): a month of days for the picker; `exclude` = the request being resubmitted. */
export const getCompOffCalendar = (s: AtsScope, month: string, exclude?: string) =>
    call<CompOffCalendar>(s, 'get', 'leave/comp-off/calendar', { params: exclude ? { month, exclude } : { month } });
export const requestCompOff = (s: AtsScope, body: { date: string; reason: string }) => call<LeaveView>(s, 'post', 'leave/comp-off', { body });
export const withdrawCompOff = (s: AtsScope, id: string) => call<LeaveView>(s, 'post', `leave/comp-off/${id}/withdraw`);
export const resubmitCompOff = (s: AtsScope, id: string, body: { date: string; reason: string }) => call<LeaveView>(s, 'post', `leave/comp-off/${id}/resubmit`, { body });

// ---- Payroll settings → Leave Policies (PROTOTYPE-SETUP: Leave module) -----------------------------------------

export const getLeaveSettings = (s: AtsScope) => call<LeaveSettingsView>(s, 'get', 'leave-settings');
export const updateLeaveConfig = (
    s: AtsScope,
    body: Partial<Pick<LeavePolicy, 'year' | 'cycleStart' | 'sandwich' | 'lateOrder' | 'creditDate' | 'creditDay' | 'creditTime' | 'rounding' | 'lop' | 'matOn' | 'negative'>> & {
        compOff?: Partial<LeavePolicy['compOff']>;
        halfDay?: boolean;
        lateDeductionDays?: number;
    }
) => call<LeaveSettingsView>(s, 'put', 'leave-settings/config', { body });
export const addLeaveType = (s: AtsScope, body: LeaveTypeInput) => call<LeaveSettingsView>(s, 'post', 'leave-settings/types', { body });
export const updateLeaveType = (s: AtsScope, id: string, body: Partial<LeaveTypeInput>) => call<LeaveSettingsView>(s, 'put', `leave-settings/types/${id}`, { body });
export const setLeaveTypeActive = (s: AtsScope, id: string, active: boolean) => call<LeaveSettingsView>(s, 'post', `leave-settings/types/${id}/active`, { body: { active } });
export const removeLeaveType = (s: AtsScope, id: string) => call<LeaveSettingsView>(s, 'delete', `leave-settings/types/${id}`);
export const addPublicHoliday = (s: AtsScope, body: { from: string; to: string; name: string }) => call<LeaveSettingsView>(s, 'post', 'leave-settings/holidays', { body });
/** PROTOTYPE-SETUP (Leave fixes): edit the holiday that starts on `start` (name, from, to). */
export const updatePublicHoliday = (s: AtsScope, start: string, body: { from: string; to: string; name: string }) =>
    call<LeaveSettingsView>(s, 'put', `leave-settings/holidays/${start}`, { body });
/** PROTOTYPE-SETUP (Leave settings rework): the bulk upload's Ready rows, one entry per date. */
export const importPublicHolidays = (s: AtsScope, holidays: { date: string; name: string }[]) =>
    call<LeaveSettingsView>(s, 'post', 'leave-settings/holidays/bulk', { body: { holidays } });
export const removePublicHoliday = (s: AtsScope, date: string) => call<LeaveSettingsView>(s, 'delete', `leave-settings/holidays/${date}`);

// ---- timesheets at Payroll (PROTOTYPE-SETUP: Final batch, Slice 1) ---------------------------------------------

export const getPayrollTimesheets = (s: AtsScope, scope: QueueScope) =>
    call<TimesheetApprovalItem[]>(s, 'get', 'payroll/timesheets', { params: { scope } });
export const getPayrollWeek = (s: AtsScope, employeeId: number, date: string) =>
    call<TimesheetWeekView>(s, 'get', `payroll/timesheets/${employeeId}/week`, { params: { date } });
export const getPayrollMonthView = (s: AtsScope, employeeId: number, month: string) =>
    call<TimesheetMonthView>(s, 'get', `payroll/timesheets/${employeeId}/month`, { params: { month } });
export const payrollApproveWeek = (s: AtsScope, employeeId: number, weekStart: string, comment?: string) =>
    call<TimesheetApprovalItem>(s, 'post', `payroll/timesheets/${employeeId}/${weekStart}/approve`, { body: { comment } });
export const payrollSendBackWeek = (s: AtsScope, employeeId: number, weekStart: string, comment: string) =>
    call<TimesheetApprovalItem>(s, 'post', `payroll/timesheets/${employeeId}/${weekStart}/send-back`, { body: { comment } });

// ---- Payroll admin (PROTOTYPE-SETUP: Payroll admin, Slices 1–5) ------------------------------------------------
// The admin (Payroll module) covers all employees and is level 2 for every service.

export const getAdminCounts = (s: AtsScope) => call<AdminCounts>(s, 'get', 'payroll/admin/counts');
/** PROTOTYPE-SETUP (Settings, Slice 3): every manager and the CEO (and anyone already named) — "a specific person". */
export const getApproverPeople = (s: AtsScope) => call<{ id: number; name: string; title: string }[]>(s, 'get', 'payroll/admin/approver-people');
/** PROTOTYPE-SETUP (Leave email copies): Managers and HR and Admin, for "Also email these people". */
export const getEmailCopyPeople = (s: AtsScope) =>
    call<{ managers: { id: number; name: string; title: string }[]; hrAdmin: { id: number; name: string; title: string }[] }>(s, 'get', 'payroll/admin/email-copy-people');
export const getAdminPeople = (s: AtsScope) => call<PersonRef[]>(s, 'get', 'payroll/admin/people');
export const getAdminDepartments = (s: AtsScope) => call<string[]>(s, 'get', 'payroll/admin/departments');
export const getAdminRequests = (s: AtsScope, type: AdminRequestType) => call<AdminRequestRow[]>(s, 'get', `payroll/admin/requests/${type}`);
export const decideAdminRequest = (s: AtsScope, type: AdminRequestType, id: string, decision: 'approve' | 'reject' | 'update', comment?: string) =>
    call<RequestItem>(s, 'post', `payroll/admin/requests/${type}/${id}/${decision === 'update' ? 'ask-for-update' : decision}`, { body: { comment } });
export const bulkApproveAdmin = (s: AtsScope, type: AdminRequestType, ids: string[]) =>
    call<{ approved: number; failed: { id: string; reason: string }[] }>(s, 'post', `payroll/admin/requests/${type}/bulk-approve`, { body: { ids } });
export const remindAdminRequest = (s: AtsScope, type: AdminRequestType, id: string) =>
    call<{ to: string; message: string }>(s, 'post', `payroll/admin/requests/${type}/${id}/remind`);
export const getAdminTimesheetOverview = (s: AtsScope, month: string) =>
    call<AdminTimesheetOverview>(s, 'get', 'payroll/admin/timesheet/overview', { params: { month } });
/** PROTOTYPE-SETUP (Timesheet update, part 2): Payroll → Timesheet → Hours by project. */
export const getProjectHours = (s: AtsScope, q: { month: string; by: 'project' | 'sub'; department?: string; approved?: boolean }) =>
    call<ProjectHoursReport>(s, 'get', 'payroll/admin/timesheet/project-hours', {
        params: { month: q.month, by: q.by, ...(q.department ? { department: q.department } : {}), ...(q.approved ? { approved: 'true' } : {}) },
    });
// ---- PROTOTYPE-SETUP (Timesheet update, 18 Dec): the review screens (My team → Team timesheets, Payroll → Timesheet) --

export type TsAudience = 'manager' | 'hr';
export type TsTarget = { employeeId: number; weekStart: string };

/** The same calls for both audiences: My team (`team/timesheets/…`) or Payroll (`payroll/admin/timesheet/…`). */
const tsBase = (a: TsAudience) => (a === 'manager' ? 'team/timesheets' : 'payroll/admin/timesheet');
export const getTsReviewQueue = (s: AtsScope, a: TsAudience) => call<TsReviewQueue>(s, 'get', `${tsBase(a)}/review`);
export const getTsBoard = (s: AtsScope, a: TsAudience, q: { date: string; department?: string; q?: string }) =>
    call<TsBoard>(s, 'get', `${tsBase(a)}/board`, { params: { date: q.date, ...(q.department ? { department: q.department } : {}), ...(q.q ? { q: q.q } : {}) } });
export const tsApproveMany = (s: AtsScope, a: TsAudience, items: TsTarget[]) => call<TsBulkResult>(s, 'post', `${tsBase(a)}/approve`, { body: { items } });
export const tsRemind = (s: AtsScope, a: TsAudience, items: TsTarget[]) =>
    call<{ sent: number; failed: TsBulkResult['failed'] }>(s, 'post', `${tsBase(a)}/remind`, { body: { items } });
export const tsAskUpdate = (s: AtsScope, a: TsAudience, employeeId: number, weekStart: string, note: string) =>
    call<{ sentBack: boolean }>(s, 'post', `${tsBase(a)}/${employeeId}/${weekStart}/ask-update`, { body: { note } });
export const tsNudge = (s: AtsScope, approverId: number) => call<{ sent: number }>(s, 'post', 'payroll/admin/timesheet/nudge', { body: { approverId } });
export const getTsPeopleReport = (s: AtsScope, a: TsAudience, month: string, department?: string) =>
    call<TsPeopleReport>(s, 'get', `${tsBase(a)}/reports/people`, { params: { month, ...(department ? { department } : {}) } });
export const getTeamProjectHours = (s: AtsScope, q: { month: string; by: 'project' | 'sub'; approved?: boolean }) =>
    call<ProjectHoursReport>(s, 'get', 'team/timesheets/reports/project-hours', { params: { month: q.month, by: q.by, ...(q.approved ? { approved: 'true' } : {}) } });

export const getAdminWeek = (s: AtsScope, date: string, department?: string) =>
    call<TeamWeekGrid>(s, 'get', 'payroll/admin/timesheet/week', { params: { date, ...(department ? { department } : {}) } });
export const getAdminMonth = (s: AtsScope, month: string, department?: string) =>
    call<TeamMonthSummary>(s, 'get', 'payroll/admin/timesheet/month', { params: { month, ...(department ? { department } : {}) } });
export const getAdminLeaveCalendar = (s: AtsScope, month: string) => call<TeamLeaveView>(s, 'get', 'payroll/admin/leave/calendar', { params: { month } });
export const getAdminOffToday = (s: AtsScope) => call<AdminOffToday[]>(s, 'get', 'payroll/admin/leave/off-today');
export const getAdminLeaveBalances = (s: AtsScope) => call<AdminLeaveBalances>(s, 'get', 'payroll/admin/leave/balances');
export const getAdminLeaveView = (s: AtsScope, employeeId: number) => call<LeaveView>(s, 'get', `payroll/admin/leave/${employeeId}`);
/** PROTOTYPE-SETUP (Bulk attendance upload): the review of the file's rows, and the import. */
export const reviewAttendanceUpload = (s: AtsScope, rows: string[][], replace: boolean) =>
    call<{ rows: AttendanceImportRow[] }>(s, 'post', 'payroll/admin/attendance/upload/review', { body: { rows, replace } });
export const importAttendanceUpload = (s: AtsScope, rows: { employeeId: string; date: string; checkIn: string; checkOut: string | null }[], replace: boolean, fileName?: string) =>
    call<{ imported: number; replaced: number; message: string }>(s, 'post', 'payroll/admin/attendance/upload', { body: { rows, replace, fileName } });
/** PROTOTYPE-SETUP (Leave fixes): Balances → Adjust balance (add / deduct days with a reason). */
export const adjustLeaveBalance = (s: AtsScope, employeeId: number, body: { type: string; direction: 'add' | 'deduct'; days: number; reason: string }) =>
    call<{ message: string }>(s, 'post', `payroll/admin/leave/${employeeId}/adjust`, { body });
/** Import opening balances: the review context (employees, yearly types, already imported) and the import. */
export const getOpeningBalanceContext = (s: AtsScope) =>
    call<{ employees: { id: number; employeeId: string; name: string; types: string[] }[]; types: { id: string; name: string }[]; imported: string[]; today: string }>(
        s,
        'get',
        'payroll/admin/leave/opening-balances'
    );
export const importOpeningBalances = (s: AtsScope, rows: { employeeId: string; type: string; days: number; asOf: string }[]) =>
    call<{ imported: number; skipped: number; message: string }>(s, 'post', 'payroll/admin/leave/opening-balances', { body: { rows } });
/** PROTOTYPE-SETUP (Leave fixes): a team member's leave, for an approver's read-only View. */
export const getTeamMemberLeaveView = (s: AtsScope, employeeId: number) => call<LeaveView>(s, 'get', `team/members/${employeeId}/leave`);
/** PROTOTYPE-SETUP (Leave module): Payroll → Leave — Overview, Leaves (approved), Add leave, Cancel, Mark active. */
export const getAdminLeaveOverview = (s: AtsScope) => call<AdminLeaveOverview>(s, 'get', 'payroll/admin/leave/overview');
export const getAdminLeaveEntries = (s: AtsScope) => call<AdminLeaveEntry[]>(s, 'get', 'payroll/admin/leave/leaves');
export const hrAddLeave = (s: AtsScope, body: HrAddLeaveInput) => call<{ id: string; message: string }>(s, 'post', 'payroll/admin/leave/leaves', { body });
export const hrCancelLeave = (s: AtsScope, id: string, reason: string) => call<{ message: string }>(s, 'post', `payroll/admin/leave/leaves/${id}/cancel`, { body: { reason } });
export const markEmployeeActive = (s: AtsScope, employeeId: number) => call<{ message: string }>(s, 'post', `payroll/admin/leave/employees/${employeeId}/mark-active`);
export const getEmployeeLeaveTypes = (s: AtsScope, employeeId: number) =>
    call<{
        employeeId: number;
        status: 'PROBATION' | 'ACTIVE';
        calendar: LeaveCalendarInfo;
        rules: LeaveView['rules'];
        balances: LeaveBalance[];
        eventTypes: LeaveTypeConfig[];
        events: { type: string; eventDate: string }[];
        existing: { start: string; end: string; half: LeaveHalf | null; summary: string }[];
    }>(s, 'get', `payroll/admin/leave/employees/${employeeId}/types`);
