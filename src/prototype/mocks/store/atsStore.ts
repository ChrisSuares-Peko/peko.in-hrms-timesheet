// PROTOTYPE-SETUP: ESS Service 1 — stateful Attendance & Timesheet data (persisted per data mode, see
// persistentStore.ts) and the read-side derivations every endpoint shares. All business rules come from
// src/prototype/rules/attendance.ts; this file only looks things up and assembles views.
import type {
    AtsSettings,
    AttendanceCorrection,
    AttendanceDay,
    AttendanceRecord,
    OvertimeContext,
    OvertimeRequest,
    PeriodSummary,
    PersonRef,
    TimesheetBreakRow,
    TimesheetDay,
    TimesheetEntry,
    TimesheetStatus,
    TimesheetWeek,
    TimesheetWeekView,
    WorkLocation,
    TimesheetLeaveRow,
    ApprovalStep,
    ApprovalType,
    LeaveEmailCc,
    ApprovalSetupType,
    SettingsLogEntry,
} from '@src/domains/attendanceTimesheet/types';
import {
    DEFAULT_FILING,
    DEFAULT_SETTINGS,
    MINUTES_PER_DAY,
    OPEN_SESSION_LOOKBACK_DAYS,
    addDays,
    addMonths,
    breaksAsEntries,
    leaveRowsFor,
    dayWindow,
    deriveDay,
    shiftSpan,
    shiftText,
    editModeFor,
    entryMins,
    hasCheckIn,
    hasTimesheets,
    isWeeklyOff,
    sortEntries,
    lockReasonFor,
    toMinutes,
    monthBounds,
    monthLabel,
    monthOf,
    outsideCheckInFlag,
    overtimeBasisFor,
    overtimeMinutes,
    requestState,
    trailLabel,
    dayLocations,
    routeStep,
    samePerson,
    startTrail,
    type RouteContext,
    stepName,
    setWeekStart,
} from '@src/prototype/rules/attendance';
import { type ShiftEntry, activeSessionDay, checkInLocationOf, checkOutLocationOf, disputeProblem, isMissingCheckOut, placeText, scheduleOn } from '@src/prototype/rules/attendanceEngine';
import {
    DEFAULT_ATT_WINDOW_DAYS,
    DEFAULT_AUTO_OUT,
    applyAttendanceOffJob,
    deductionsOf,
    extraApprovalOf,
    locationsOf,
    mergeLog,
    attTrackedOn,
    attendanceWasOn,
    modeOf,
    ruleSetOn,
    settingsChanges,
    switchesOf,
} from '@src/prototype/rules/attendanceSettings';
import { COMP_OFF, COMP_OFF_NAME, LOP, LOP_NAME, departmentHead, migrateLeavePolicy, typeLabel } from '@src/prototype/rules/leave';
import { type TsRow, activeProjectCodes, timesheetEndorserStep, tsEditable, windowText, dayGaps, dayTarget, filingFieldsOf, isDue, loggedMins, shortList, timesheetSettingsOf, tsOvertimeMins, tsRulesOn } from '@src/prototype/rules/timesheetEngine';
import {
    autoSubmitDateFor,
    autoSubmitText,
    canSubmitPeriod,
    clipPeriod,
    datesBetween,
    naturalPeriod,
    periodEndOf,
    periodLabel,
} from '@src/prototype/rules/timesheetFiling';


import { holidayNameOn } from './atsHolidays';
import { approvedLeaveOn, lifeOf } from './atsRequests';
import { createCollection } from './persistentStore';
import { buildAtsSeed, recordKey, weekId } from '../data/ats-seed';
import { isoDateTime, monthsAgo, toIsoDate } from '../data/dates';
import { EMPLOYEES, ESS_EMPLOYEE, ESS_MANAGER, MockEmployee, findEmployee, managerOf } from '../data/employees';
import { todayIso } from '../data/time-calendar';
import type { DataMode } from '../envelope';

// ---- collections --------------------------------------------------------------------------------------

/** PROTOTYPE-SETUP (Attendance module): a work location's name from settings (Office, WFH, Client site, HR's own). */
const placeName = (settings: { locations: { id: string; name: string }[] }) => (id: string) =>
    settings.locations.find(l => l.id === id)?.name ?? ({ OFFICE: 'Office', HOME: 'WFH', CLIENT: 'Client site' } as Record<string, string>)[id] ?? id;

export const atsSettings = createCollection<AtsSettings>('ats-settings', () => ({
    ...DEFAULT_SETTINGS,
    updatedAt: isoDateTime(todayIso(), '03:30:00'),
}));

export const atsAttendance = createCollection<Record<string, AttendanceRecord>>('ats-attendance', mode =>
    mode === 'empty' ? {} : buildAtsSeed().attendance
);

export const atsWeeks = createCollection<Record<string, TimesheetWeek>>('ats-weeks', mode =>
    mode === 'empty' ? {} : buildAtsSeed().weeks
);


export const atsCorrections = createCollection<AttendanceCorrection[]>('ats-corrections', mode =>
    mode === 'empty' ? [] : buildAtsSeed().corrections
);

export const atsOvertime = createCollection<OvertimeRequest[]>('ats-overtime', mode =>
    mode === 'empty' ? [] : buildAtsSeed().overtime
);

/** Payroll months processed in the demo (month → when). Months before last month count as processed. */
export const atsPayroll = createCollection<{ processed: Record<string, string>; lastSubmissionRun?: string }>(
    'ats-payroll',
    () => ({ processed: {} })
);

// ---- basics -----------------------------------------------------------------------------------------------

export const nowIso = () => new Date().toISOString();
export const nowMinutes = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
};
export const today = () => todayIso();
export const currentMonth = () => monthOf(toIsoDate(new Date()));
export const lastMonth = () => monthOf(monthsAgo(1, 1));

/**
 * PROTOTYPE-SETUP (Timesheet filing; Final batch, Slice 1): settings saved before a field existed get its default.
 */
export const getSettings = (mode: DataMode): AtsSettings => {
    runAttendanceOffJob(mode);
    const merged = readSettings(atsSettings.get(mode));
    // PROTOTYPE-SETUP (Timesheet update, part 2): every week calculation starts on the payroll cycle's first weekday.
    setWeekStart(merged.weekStart);
    return merged;
};

const readSettings = (s: AtsSettings): AtsSettings => ({
        ...DEFAULT_SETTINGS,
        ...s,
        // PROTOTYPE-SETUP (Timesheet update): timesheetApproval (with `enabled` derived from the two approval switches)
        // comes from timesheetOf below.
        level2: { ...DEFAULT_SETTINGS.level2, ...s.level2 },
        // PROTOTYPE-SETUP (Settings, Slices 1, 4, 5): level 1 routing, leave request rules, reimbursement rules.
        level1: { ...DEFAULT_SETTINGS.level1, ...s.level1 },
        // PROTOTYPE-SETUP (Leave module): half days only; the old sick-leave proof threshold moves onto Sick.
        leaveRules: { halfDay: s.leaveRules?.halfDay ?? DEFAULT_SETTINGS.leaveRules.halfDay },
        reimbursements: { ...DEFAULT_SETTINGS.reimbursements, ...s.reimbursements },
        // PROTOTYPE-SETUP (Leave policy settings): extra approval for longer leave (off when never saved).
        leaveEndorsement: { ...DEFAULT_SETTINGS.leaveEndorsement, ...s.leaveEndorsement },
        // PROTOTYPE-SETUP (Leave email copies): off with no one chosen when never saved.
        leaveEmailCc: emailCcOf(s.leaveEmailCc),
        // PROTOTYPE-SETUP (Leave module): a policy stored in the earlier shape is mapped to the current one.
        // PROTOTYPE-SETUP (Leave settings rework): the company-wide half-day setting becomes each yearly type's halfDay.
        leavePolicy: migrateLeavePolicy(s.leavePolicy, (s.leaveRules as { proofDays?: number } | undefined)?.proofDays, s.leaveRules?.halfDay ?? DEFAULT_SETTINGS.leaveRules.halfDay),
        lateDeductionDays: s.lateDeductionDays ?? DEFAULT_SETTINGS.lateDeductionDays,
        // PROTOTYPE-SETUP (Payroll settings → ESS): off when never saved.
        essShow: essShowOf(s),
        ...attendanceSettingsOf(s),
        ...timesheetOf(s),
    });

/**
 * PROTOTYPE-SETUP (Timesheet module): the timesheet settings (dated rules, project codes, breaks) from any stored
 * shape, and the filing fields / project codes older readers use, derived from them.
 */
const timesheetOf = (s: AtsSettings) => {
    const ts = timesheetSettingsOf(s);
    const filing = s.timesheetFiling ?? DEFAULT_FILING;
    return {
        ...ts,
        timesheetFiling: { frequency: filing.frequency, fields: filingFieldsOf(ts), projectCodes: activeProjectCodes(ts.projects) },
        // PROTOTYPE-SETUP (Timesheet update): "approval on" = either approval switch (kept for every older reader).
        timesheetApproval: { ...DEFAULT_SETTINGS.timesheetApproval, ...s.timesheetApproval, enabled: ts.tsApprSubmit || ts.tsApprChange },
    };
};

// ---- PROTOTYPE-SETUP (Attendance module: settings change log and the attendance-off job) -------------------------

/** Every change to Payroll settings, newest first (shown at the bottom of each settings tab). */
export const atsSettingsLog = createCollection<SettingsLogEntry[]>('ats-settings-log', () => []);

/** The change log for one settings tab (all tabs when none is given). */
export const settingsLogOf = (mode: DataMode, tab?: string) => {
    getSettings(mode); // runs the attendance-off job first, so its entry is there
    // PROTOTYPE-SETUP (Timesheet module): the shared Breaks switch shows in both the Attendance and Timesheet logs.
    return atsSettingsLog.get(mode).filter(e => !tab || e.tab === tab || (e.tab === 'breaks' && (tab === 'att' || tab === 'ts')));
};

/** A company day off for the rule-change date: the company's weekly offs and public holidays. */
export const isCompanyOffDay = (mode: DataMode, date: string) => isWeeklyOff(date, getSettings(mode)) || Boolean(holidayNameOn(mode, date));

/** Logs what changed between two settings objects (one entry per setting per minute). */
export const logSettingsChange = (mode: DataMode, before: Partial<AtsSettings>, after: Partial<AtsSettings>, by: string) => {
    const policy = (after.leavePolicy ?? before.leavePolicy)?.types ?? [];
    const entries = settingsChanges(before, after, {
        at: nowIso(),
        by,
        names: {
            person: id => EMPLOYEES.find(e => e.id === id)?.fullName ?? `#${id}`,
            leaveType: id => policy.find(t => t.id === id)?.name ?? id,
        },
    });
    if (entries.length) atsSettingsLog.set(mode, mergeLog(atsSettingsLog.get(mode), entries));
};

/** Adds entries to the settings change log as they are (for changes that aren't settings fields, e.g. shifts). */
export const pushSettingsLog = (mode: DataMode, entries: SettingsLogEntry[]) => atsSettingsLog.set(mode, mergeLog(atsSettingsLog.get(mode), entries));

/** The job: attendance switches off on its date (logged as System). Runs on every settings read. */
const runAttendanceOffJob = (mode: DataMode) => {
    const raw = atsSettings.get(mode);
    if (!raw.attOffFrom) return;
    const cur = { attendanceOn: raw.attendanceOn ?? switchesOf(raw.mode).attendanceOn, attOffFrom: raw.attOffFrom, attOffRanges: raw.attOffRanges ?? [] };
    const next = applyAttendanceOffJob(cur, today());
    if (!next) return;
    const timesheetOn = raw.timesheetOn ?? switchesOf(raw.mode).timesheetOn;
    const after = { ...raw, ...next, timesheetOn, mode: modeOf(next.attendanceOn, timesheetOn) };
    atsSettings.set(mode, after);
    logSettingsChange(mode, raw, after, 'System');
};

/**
 * PROTOTYPE-SETUP (Attendance module: settings): the new attendance settings from any stored shape. Older settings
 * only had `mode` (→ the two switches) and the late deduction in days (→ the deductions table).
 */
export const attendanceSettingsOf = (s: Partial<AtsSettings>) => {
    const sw = switchesOf(s.mode ?? DEFAULT_SETTINGS.mode);
    const attendanceOn = typeof s.attendanceOn === 'boolean' ? s.attendanceOn : sw.attendanceOn;
    const timesheetOn = typeof s.timesheetOn === 'boolean' ? s.timesheetOn : sw.timesheetOn;
    const cc = (t: ApprovalSetupType) => emailCcOf(s.emailCc?.[t]);
    return {
        attendanceOn,
        timesheetOn,
        mode: modeOf(attendanceOn, timesheetOn),
        overtimeOn: s.overtimeOn !== false,
        attOffFrom: typeof s.attOffFrom === 'string' ? s.attOffFrom : null,
        attOffRanges: Array.isArray(s.attOffRanges) ? s.attOffRanges : [],
        attDeductions: deductionsOf(s.attDeductions, s.lateDeductionDays),
        ruleHist: Array.isArray(s.ruleHist) ? s.ruleHist : [],
        punchEdit: { in: s.punchEdit?.in === true, out: s.punchEdit?.out !== false },
        autoOut: { on: s.autoOut?.on === true, at: /^\d\d:\d\d$/.test(s.autoOut?.at ?? '') ? s.autoOut!.at : DEFAULT_AUTO_OUT.at },
        attWindowDays: Number.isFinite(s.attWindowDays) ? Math.max(0, Math.round(s.attWindowDays as number)) : DEFAULT_ATT_WINDOW_DAYS,
        locations: locationsOf(s.locations),
        extraApproval: {
            attendance: extraApprovalOf('attendance', s.extraApproval?.attendance),
            timesheet: extraApprovalOf('timesheet', s.extraApproval?.timesheet),
            overtime: extraApprovalOf('overtime', s.extraApproval?.overtime),
        },
        emailCc: { attendance: cc('attendance'), timesheet: cc('timesheet'), overtime: cc('overtime') },
    };
};

/**
 * PROTOTYPE-SETUP (Leave email copies): "Also email these people" — always 4 slots; an id that isn't an employee, or
 * one already picked in an earlier slot, reads as No one.
 */
export const emailCcOf = (v: Partial<LeaveEmailCc> | undefined): LeaveEmailCc => {
    const seen = new Set<number>();
    const people = [0, 1, 2, 3].map(i => {
        const id = Number(v?.people?.[i]);
        if (!v?.people?.[i] || !Number.isInteger(id) || seen.has(id) || !EMPLOYEES.some(e => e.id === id)) return null;
        seen.add(id);
        return id;
    });
    return { on: v?.on === true, people };
};

/** Payslips / My pay visibility in ESS (both off unless the company turned them on). */
export const essShowOf = (s: Partial<Pick<AtsSettings, 'essShow'>> | undefined) => ({
    payslips: s?.essShow?.payslips === true,
    mypay: s?.essShow?.mypay === true,
});

/** Employees in this data set (none in Empty mode; the ESS personas still work on their own data). */
export const employeesFor = (mode: DataMode) => (mode === 'empty' ? [] : EMPLOYEES);

export const personRef = (e: MockEmployee): PersonRef => ({
    id: e.id,
    name: e.fullName,
    employeeId: e.employeeId,
    designation: e.designation,
    department: e.department,
});

export const managerRef = (e: MockEmployee) => {
    const m = managerOf(e);
    return m ? { id: m.id, name: m.fullName } : null;
};

// ---- approval routing (PROTOTYPE-SETUP: Settings, Slice 1) ----------------------------------------------------

/** Names a specific approver (and knows who's asking, so "themselves" resolves to their manager). */
export const routeContext = (e: Pick<MockEmployee, 'id'>): RouteContext => ({ employeeId: e.id, personName: id => findEmployee(id)?.fullName ?? null });

/** A new request's approval chain, per the current settings. */
export const newTrail = (mode: DataMode, type: ApprovalType, e: MockEmployee) => startTrail(type, managerRef(e), getSettings(mode), routeContext(e));

/** A timesheet period's levels per the current settings (recorded on the period when it's submitted). */
export const timesheetRouteFor = (mode: DataMode, e: MockEmployee) => {
    const s = getSettings(mode);
    const ctx = routeContext(e);
    const l1 = routeStep(s.level1.timesheet, 1, managerRef(e), ctx);
    const l2 = routeStep(s.level2.timesheet, 2, managerRef(e), ctx);
    // PROTOTYPE-SETUP (Timesheet update, part 2): the endorser (extra approval, no condition) between the two levels.
    const lx = timesheetEndorserStep(s.extraApproval.timesheet.on, endorserOf(mode, e, 'timesheet'), e.id, l1);
    // PROTOTYPE-SETUP (Approvers): the same person at both levels approves once.
    return { l1, lx, l2: samePerson(l1, l2) ? null : l2 };
};

/** The endorser for a request type's extra approval: the employee's department head, or the person set. */
export const endorserOf = (mode: DataMode, e: MockEmployee, type: ApprovalSetupType): { id: number; name: string } | null => {
    const { by } = getSettings(mode).extraApproval[type];
    if (by !== 'head') {
        const p = employeesFor(mode).find(x => x.id === by);
        return p ? { id: p.id, name: p.fullName } : null;
    }
    const people = employeesFor(mode).map(x => ({ id: x.id, department: x.department as string, managerId: x.managerEmployeeId ? findEmployee(x.managerEmployeeId)?.id ?? null : null, name: x.fullName }));
    const head = departmentHead(people, e.department);
    return head ? { id: head.id, name: head.name } : null;
};

/** The period's levels: as recorded when it was submitted (older periods: the current settings). */
export const weekRoute = (mode: DataMode, e: MockEmployee, week: Pick<TimesheetWeek, 'route'>) => week.route ?? timesheetRouteFor(mode, e);

/** Who a period is waiting with: level 1 while submitted, level 2 while with level 2 — or null. */
export const weekWaitingWith = (mode: DataMode, e: MockEmployee, week: TimesheetWeek): ApprovalStep | null => {
    if (week.status === 'SUBMITTED') return weekRoute(mode, e, week).l1;
    if (week.status === 'WITH_ENDORSER') return weekRoute(mode, e, week).lx ?? null;
    if (week.status === 'WITH_PAYROLL') return weekRoute(mode, e, week).l2;
    return null;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const clockNow = () => {
    const m = nowMinutes();
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

/** "Wed, 23 Sep" */
export const dayLabel = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

// ---- payroll locks ------------------------------------------------------------------------------------

export const isProcessed = (mode: DataMode, month: string) =>
    month < lastMonth() || Boolean(atsPayroll.get(mode).processed[month]);

/** Processed months, newest first (two years back is plenty for any view). */
export const processedMonths = (mode: DataMode) =>
    Array.from({ length: 24 }, (_, i) => addMonths(currentMonth(), -i)).filter(m => isProcessed(mode, m));

export const isDayLocked = (mode: DataMode, date: string) => isProcessed(mode, monthOf(date));

/** The earliest month whose payroll hasn't been processed. */
export const firstUnprocessedMonth = (mode: DataMode) =>
    [lastMonth(), currentMonth()].find(m => !isProcessed(mode, m)) ?? addMonths(currentMonth(), 1);

// ---- leave, holidays and each employee's schedule --------------------------------------------------------------

/**
 * PROTOTYPE-SETUP (Leave module): an employee's own working days and shift — their work schedule when it differs from
 * the company's, else the company's (Attendance & Timesheet settings). Used for late marks, hours targets, leave day
 * counts, half days, the sandwich rule, calendars and comp off eligibility.
 */
export const scheduleOf = (mode: DataMode, e: Pick<MockEmployee, 'workSchedule' | 'id'>, date: string = today()) => {
    const s = getSettings(mode);
    const ws = workScheduleOf(mode);
    // PROTOTYPE-SETUP (Attendance module): effective-dated — the entry in force on the date (company, then the
    // employee's own changes); a change never recalculates earlier days.
    const own = [...(e.workSchedule ? [{ from: '0000-01-01', ...e.workSchedule }] : []), ...(ws.employees[e.id] ?? [])];
    const on = scheduleOn(ws.company, own, date, { shift: s.shift, weeklyOff: s.weeklyOff });
    return { weeklyOff: on.weeklyOff, shift: on.shift };
};

/**
 * The settings with the employee's own weekly offs and shift on the date, and the attendance rules in force on it —
 * what the day rules read for them.
 */
export const settingsFor = (mode: DataMode, e: Pick<MockEmployee, 'workSchedule' | 'id'>, date: string = today()): AtsSettings => {
    const s = getSettings(mode);
    const r = ruleSetOn(s, date);
    return { ...s, ...scheduleOf(mode, e, date), graceMinutes: r.graceMinutes, halfDayThresholdMinutes: r.halfDayThresholdMinutes, attDeductions: r.attDeductions };
};

// ---- PROTOTYPE-SETUP (Attendance module): work days and shifts ("payroll cycle settings"), effective-dated -------

export interface WorkSchedule {
    /** The company's work days and shift, from a date. */
    company: ShiftEntry[];
    /** Each employee's own shift changes, from a date. */
    employees: Record<number, ShiftEntry[]>;
}

export const atsWorkSchedule = createCollection<WorkSchedule>('ats-work-schedule', () => ({ company: [], employees: {} }));

/** The schedule with the company's first entry filled in from the settings (never saved: the saved shift). */
export const workScheduleOf = (mode: DataMode): WorkSchedule => {
    const ws = atsWorkSchedule.get(mode);
    if (ws.company.length) return ws;
    const s = atsSettings.get(mode);
    return { ...ws, company: [{ from: '0000-01-01', shift: s.shift ?? DEFAULT_SETTINGS.shift, weeklyOff: s.weeklyOff ?? DEFAULT_SETTINGS.weeklyOff }] };
};

/** A leave type's name ("Annual", "Comp off"; an id no longer configured shows as itself). */
export const leaveTypeName = (mode: DataMode, id: string) => {
    if (id === COMP_OFF) return COMP_OFF_NAME;
    // PROTOTYPE-SETUP (Leave policy settings): loss of pay is a leave request with its own type.
    if (id === LOP) return LOP_NAME;
    return getSettings(mode).leavePolicy.types.find(t => t.id === id)?.name ?? id;
};

/** "Annual leave", "Comp off". */
export const leaveTypeLabel = (mode: DataMode, id: string) => typeLabel(leaveTypeName(mode, id));

/** PROTOTYPE-SETUP (Leave module): the company's public holiday on the date (editable in Payroll settings). */
export const publicHolidayOn = (mode: DataMode, date: string) => holidayNameOn(mode, date);

/**
 * Full-day approved leave on the date (half-day leave is a working half-day). PROTOTYPE-SETUP (Final batch, Slice 1):
 * read from the live leave requests, so approving leave updates attendance and the timesheet straight away.
 */
export const leaveNameOn = (mode: DataMode, e: MockEmployee, date: string) => {
    // Weekly offs and holidays inside a leave stay what they are (they aren't counted as leave days).
    if (isWeeklyOff(date, settingsFor(mode, e)) || publicHolidayOn(mode, date)) return undefined;
    const l = approvedLeaveOn(mode, e.id, date);
    return l && !l.half ? leaveTypeLabel(mode, l.type) : undefined;
};

/** PROTOTYPE-SETUP (Final batch, Slice 1): approved half-day leave on the date (first or second half). */
export const halfLeaveOn = (mode: DataMode, e: MockEmployee, date: string) => approvedLeaveOn(mode, e.id, date)?.half ?? null;

// ---- filing periods & entries (PROTOTYPE-SETUP: Timesheet filing) -------------------------------------------
// A filing period is a stored record (TimesheetWeek: weekStart … periodEnd) or, where none is stored, the natural
// period for the company's frequency (day / Monday–Sunday week / month), clipped so it never overlaps a stored one.
// Changing the frequency regroups drafts (regroupDrafts); submitted, approved and sent-back periods keep their dates.

/** An employee's stored periods, sorted by start — cached per stored object (it's replaced on every write). */
const periodIndex = new WeakMap<Record<string, TimesheetWeek>, Map<number, TimesheetWeek[]>>();

export const storedPeriodsOf = (mode: DataMode, e: Pick<MockEmployee, 'id'>): TimesheetWeek[] => {
    const all = atsWeeks.get(mode);
    let index = periodIndex.get(all);
    if (!index) {
        index = new Map();
        Object.values(all)
            .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
            .forEach(w => index!.set(w.employeeId, [...(index!.get(w.employeeId) ?? []), w]));
        periodIndex.set(all, index);
    }
    return index.get(e.id) ?? [];
};

/** The period covering a date: the stored one, else the natural period clipped by the stored ones. */
export const periodBoundsFor = (mode: DataMode, e: Pick<MockEmployee, 'id'>, date: string) => {
    const stored = storedPeriodsOf(mode, e);
    const hit = stored.find(w => w.weekStart <= date && periodEndOf(w) >= date);
    if (hit) return { start: hit.weekStart, end: periodEndOf(hit) };
    const natural = naturalPeriod(date, getSettings(mode).timesheetFiling.frequency);
    return clipPeriod(natural, date, stored.map(w => ({ start: w.weekStart, end: periodEndOf(w) })));
};

/** The filing period (record) covering a date — a new, empty draft when nothing is stored yet. */
export const weekOf = (mode: DataMode, e: MockEmployee, date: string): TimesheetWeek => {
    const { start, end } = periodBoundsFor(mode, e, date);
    return (
        atsWeeks.get(mode)[weekId(e.id, start)] ?? {
            id: weekId(e.id, start),
            employeeId: e.id,
            weekStart: start,
            ...(end !== addDays(start, 6) ? { periodEnd: end } : {}),
            status: 'DRAFT',
            entries: [],
            approvedEntries: null,
            history: [],
        }
    );
};

/** Every filing period overlapping from → to, in order. */
export const periodsBetween = (mode: DataMode, e: MockEmployee, from: string, to: string): TimesheetWeek[] => {
    const out: TimesheetWeek[] = [];
    for (let d = from; d <= to; ) {
        const w = weekOf(mode, e, d);
        out.push(w);
        d = addDays(periodEndOf(w), 1);
    }
    return out;
};

export const periodDates = (w: Pick<TimesheetWeek, 'weekStart' | 'periodEnd'>) => datesBetween(w.weekStart, periodEndOf(w));

export const saveWeek = (mode: DataMode, week: TimesheetWeek) =>
    atsWeeks.update(mode, all => ({ ...all, [week.id]: week }));

/**
 * After the filing frequency changes: every draft period is regrouped into the new periods — its entries move to the
 * period now covering their date, with the draft's history. Submitted, approved and sent-back periods keep their
 * dates (the new periods are clipped around them).
 */
export const regroupDrafts = (mode: DataMode) => {
    const all = atsWeeks.get(mode);
    const drafts = Object.values(all).filter(w => w.status === 'DRAFT');
    if (!drafts.length) return;
    atsWeeks.set(mode, Object.fromEntries(Object.entries(all).filter(([, w]) => w.status !== 'DRAFT')));
    const regrouped: Record<string, TimesheetWeek> = {};
    [...new Set(drafts.map(w => w.employeeId))].forEach(id => {
        const e = findEmployee(id);
        if (!e) return;
        const mine = drafts.filter(w => w.employeeId === id);
        mine.flatMap(w => w.entries).forEach(x => {
            const base = weekOf(mode, e, x.date);
            const end = periodEndOf(base);
            const cur = regrouped[base.id] ?? {
                ...base,
                history: mine
                    .filter(w => w.weekStart <= end && periodEndOf(w) >= base.weekStart)
                    .flatMap(w => w.history)
                    .sort((a, b) => a.at.localeCompare(b.at)),
            };
            regrouped[base.id] = { ...cur, entries: sortEntries([...cur.entries, x]) };
        });
    });
    atsWeeks.update(mode, kept => ({ ...kept, ...regrouped }));
};

export const entriesOn = (mode: DataMode, e: MockEmployee, date: string) =>
    weekOf(mode, e, date).entries.filter(x => x.date === date);

/**
 * PROTOTYPE-SETUP (HR rules, Slice 3): recorded breaks count as logged time (so every checked-in hour is accounted
 * for). Today's running break counts until now.
 */
export const breaksOn = (mode: DataMode, e: MockEmployee, date: string) =>
    hasCheckIn(getSettings(mode).mode) ? recordOf(mode, e, date)?.breaks ?? [] : [];

/**
 * PROTOTYPE-SETUP (Timesheet module): the break rows a timesheet shows — only with attendance + timesheet and Breaks
 * on (timesheet only has no break buttons; with Breaks off there are no break rows, even for breaks recorded before).
 */
export const timesheetBreaksOn = (mode: DataMode, e: MockEmployee, date: string): TimesheetBreakRow[] => {
    const s = getSettings(mode);
    return s.breaksOn && s.mode === 'both' ? breakRowsOn(mode, e, date) : [];
};

export const breakRowsOn = (mode: DataMode, e: MockEmployee, date: string): TimesheetBreakRow[] =>
    breaksAsEntries(date, breaksOn(mode, e, date), date === today() ? nowMinutes() : undefined).map(x => {
        const index = Number(x.id.slice('break:'.length));
        const startMinutes = toMinutes(x.start!);
        const endMinutes = Math.max(startMinutes, toMinutes(x.end!));
        const b = breaksOn(mode, e, date)[index];
        return { index, start: x.start!, end: x.end!, startMinutes, endMinutes, minutes: endMinutes - startMinutes, description: b?.description ?? '', running: !b?.end };
    });

/**
 * PROTOTYPE-SETUP (Leave & team, Slice 1): approved leave and weekday public holidays as read-only rows for the
 * shift (timesheet modes only). Not part of loggedOn, so they never count as overtime.
 */
export const leaveRowsOn = (mode: DataMode, e: MockEmployee, date: string): TimesheetLeaveRow[] => {
    const settings = settingsFor(mode, e);
    if (!hasTimesheets(settings.mode) || date < e.dateOfJoin) return [];
    const l = approvedLeaveOn(mode, e.id, date);
    return leaveRowsFor({
        date,
        shift: settings.shift,
        weeklyOff: isWeeklyOff(date, settings),
        holidayName: publicHolidayOn(mode, date),
        leave: l ? { label: leaveTypeLabel(mode, l.type), half: l.half ?? null } : null,
        checkedIn: hasCheckIn(settings.mode) && Boolean(recordOf(mode, e, date)?.checkIn),
    });
};

/** Entries plus recorded breaks. */
export const loggedOn = (mode: DataMode, e: MockEmployee, date: string) =>
    entriesOn(mode, e, date).reduce((s, x) => s + entryMins(x), 0) + breakRowsOn(mode, e, date).reduce((s, b) => s + b.minutes, 0);

/**
 * PROTOTYPE-SETUP (Final batch, Slice 1): no change requests any more. A period edited after it was sent is a Draft
 * with a baseline; lists flag it ("changePending" = edited after it was sent, until it's approved again).
 */
export const editedAfterSending = (week: TimesheetWeek) => Boolean(week.editedAfter && week.baselineEntries);

export const weekStatusOf = (mode: DataMode, e: MockEmployee, weekStart: string): TimesheetStatus =>
    weekOf(mode, e, weekStart).status;

// ---- attendance days ----------------------------------------------------------------------------------

/** PROTOTYPE-SETUP (Final batch, Slice 2): "Working from" picked before check-in (Attendance only mode). */
export const atsWorkingFrom = createCollection<Record<number, { location: WorkLocation; client?: string }>>('ats-working-from', () => ({}));

export const recordOf = (mode: DataMode, e: MockEmployee, date: string) =>
    atsAttendance.get(mode)[recordKey(e.id, date)];

export const saveRecord = (mode: DataMode, record: AttendanceRecord) =>
    atsAttendance.update(mode, all => ({ ...all, [recordKey(record.employeeId, record.date)]: record }));

/**
 * PROTOTYPE-SETUP (HR rules, Slice 1): the latest earlier day (up to 60 days back) the employee is still checked in
 * from — they have to check out of it before checking in again.
 */
export const openSessionBefore = (mode: DataMode, e: MockEmployee, date: string) =>
    Array.from({ length: OPEN_SESSION_LOOKBACK_DAYS }, (_, i) => addDays(date, -(i + 1)))
        .map(d => recordOf(mode, e, d))
        .find(r => r?.checkIn && !r.checkOut);

/**
 * PROTOTYPE-SETUP (Attendance module): the day attendance tracking started for the employee — their first check-in
 * recorded in Peko (no absences before it; the whole company's first check-in when `employeeId` is left out). Null
 * when nothing has been recorded yet.
 */
export const trackingStartedOn = (mode: DataMode, employeeId?: number) => {
    const all = atsAttendance.get(mode);
    let first: string | null = null;
    Object.values(all).forEach(r => {
        if (r?.checkIn && (employeeId === undefined || r.employeeId === employeeId) && (!first || r.date < first)) first = r.date;
    });
    return first as string | null;
};

/** PROTOTYPE-SETUP (Overview, Slice 1) — demo control: clear today's check-in and check-out for both personas. */
export const resetTodayCheckIn = (mode: DataMode) => {
    const keys = [ESS_EMPLOYEE, ESS_MANAGER].map(e => recordKey(e.id, today()));
    atsAttendance.update(mode, all => Object.fromEntries(Object.entries(all).filter(([k]) => !keys.includes(k))));
    return { cleared: keys.length };
};

export const correctionsOf = (mode: DataMode, e: MockEmployee) =>
    atsCorrections
        .get(mode)
        .filter(c => c.employeeId === e.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

const latestCorrectionOn = (mode: DataMode, e: MockEmployee, date: string) =>
    correctionsOf(mode, e).find(c => c.date === date && c.trail.status !== 'CANCELLED');

/** One day of attendance with status, overtime and lock — what every screen shows. */
/** PROTOTYPE-SETUP (Attendance module): why a day can't be disputed (the same rule the server applies). */
const disputeBlockOf = (settings: AtsSettings, date: string, t: string, status: AttendanceDay['status'], d: { checkIn: string | null; halfLeave?: unknown }) => {
    const why = disputeProblem({ date, today: t, windowDays: settings.attWindowDays, fullDayLeave: status === 'on-leave' && !d.halfLeave && !d.checkIn, employed: true });
    return why ? { disputeBlock: why } : {};
};

/**
 * PROTOTYPE-SETUP (Attendance module): the day the employee's punch card works on — last night's night shift while
 * it's still open and nothing has started today; otherwise today.
 */
export const activeDayOf = (mode: DataMode, e: MockEmployee) => {
    const t = today();
    const y = addDays(t, -1);
    const yRec = recordOf(mode, e, y);
    return activeSessionDay({
        today: t,
        yesterdayNight: shiftSpan(scheduleOf(mode, e, y).shift).night,
        yesterdayOpen: Boolean(yRec?.checkIn && !yRec.checkOut),
        todayHasRecord: Boolean(recordOf(mode, e, t)?.checkIn),
    });
};

export const attendanceDay = (mode: DataMode, e: MockEmployee, date: string): AttendanceDay => {
    const settings = settingsFor(mode, e, date);
    const t = today();
    const locked = isDayLocked(mode, date);
    const lock = locked ? { locked: true, lockReason: lockReasonFor(date) } : { locked: false };
    if (date < e.dateOfJoin) {
        return { date, status: 'upcoming', checkIn: null, checkOut: null, outDays: 0, open: false, carried: false, minutesAtWork: 0, breaks: [], breakMinutes: 0, onBreak: false, lateMinutes: 0, overtimeMinutes: 0, label: 'Before joining', ...lock };
    }
    // PROTOTYPE-SETUP (Attendance module): attendance only counts up to the last working day.
    const life = lifeOf(mode, e);
    if (life.exitDate && date > life.exitDate) {
        return { date, status: 'none', checkIn: null, checkOut: null, outDays: 0, open: false, carried: false, minutesAtWork: 0, breaks: [], breakMinutes: 0, onBreak: false, lateMinutes: 0, overtimeMinutes: 0, label: 'After the last working day', ...lock };
    }
    const timesheetOnly = settings.mode === 'timesheet';
    // PROTOTYPE-SETUP (Overview v4, Slice 5): check-in records are only read when check-in is tracked
    // ('none' keeps them stored but hides them). PROTOTYPE-SETUP (Attendance module): after attendance is switched
    // off (on its date), earlier records are still read, so HR can review, approve and download them.
    const rec = hasCheckIn(settings.mode) || attendanceWasOn(settings) ? recordOf(mode, e, date) : undefined;
    const open = Boolean(rec?.checkIn && !rec.checkOut);
    const d = deriveDay({
        date,
        today: t,
        nowMinutes: nowMinutes(),
        checkIn: rec?.checkIn ?? null,
        checkOut: rec?.checkOut ?? null,
        outDays: rec?.outDays ?? 0,
        breaks: rec?.breaks ?? [],
        settings,
        holidayName: publicHolidayOn(mode, date),
        leaveName: leaveNameOn(mode, e, date),
        halfLeave: halfLeaveOn(mode, e, date),
        // PROTOTYPE-SETUP (Attendance module): night shifts, days attendance was off, missing check-outs, early
        // check-outs.
        inDays: rec?.inDays ?? 0,
        tracked: timesheetOnly || attTrackedOn(settings, date),
        missing: isMissingCheckOut({ date, today: t, open, activeDay: open && date < t ? activeDayOf(mode, e) : t }),
        earlyGraceMinutes: settings.attDeductions.early.grace,
    });
    const logged = loggedOn(mode, e, date);
    let { status, label } = d;
    if (timesheetOnly && logged > 0) {
        if (d.isOffDay) {
            status = 'worked-off-day';
            label = 'Worked on weekly off/holiday';
        } else if (status === 'absent' || status === 'not-checked-in' || status === 'upcoming' || status === 'none') status = 'present';
    }
    if (timesheetOnly && status === 'not-checked-in') status = 'upcoming';
    const correction = latestCorrectionOn(mode, e, date);
    const overtimeOf = () => {
        if (timesheetOnly) return date <= t ? tsOvertimeOn(mode, e, date, d.isOffDay) : 0;
        return date < t || (date === t && d.checkOut)
            ? overtimeMinutes({ mode: settings.mode, settings, isOffDay: d.isOffDay, checkIn: d.checkIn, checkOut: d.checkOut, outDays: d.outDays, loggedMinutes: logged })
            : 0;
    };
    return {
        date,
        status,
        checkIn: d.checkIn,
        checkOut: d.checkOut,
        outDays: d.outDays,
        open: d.open,
        carried: d.carried,
        minutesAtWork: d.minutesAtWork,
        breaks: d.breaks,
        breakMinutes: d.breakMinutes,
        onBreak: d.onBreak,
        lateMinutes: d.lateMinutes,
        ...(d.earlyMinutes ? { earlyMinutes: d.earlyMinutes } : {}),
        ...(rec?.inDays ? { inDays: rec.inDays } : {}),
        ...(rec?.inEdited ? { inEdited: rec.inEdited } : {}),
        ...(rec?.outEdited ? { outEdited: rec.outEdited } : {}),
        ...(rec?.auto && d.checkOut ? { auto: true } : {}),
        shiftText: shiftText(settings.shift),
        ...(d.halfLeave ? { halfLeave: d.halfLeave } : {}),
        // PROTOTYPE-SETUP (Final batch, Slice 2): Attendance only mode — where they worked from (default Office).
        // PROTOTYPE-SETUP (Attendance module): and in every mode when the check-in recorded one (the check-in popup).
        ...(d.checkIn && (settings.mode === 'attendance' || rec?.locations?.length) ? { locations: dayLocations(rec?.locations, d.checkIn) } : {}),
        // PROTOTYPE-SETUP (Attendance module): the check-in and check-out locations (older records: the timeline).
        ...(rec?.checkIn ? { inLocationText: placeText(checkInLocationOf(rec), placeName(settings)), inPlace: checkInLocationOf(rec)! } : {}),
        ...(rec?.checkIn && rec.checkOut ? { outLocationText: placeText(checkOutLocationOf(rec), placeName(settings)) } : {}),
        // PROTOTYPE-SETUP (HR rules, Slice 1): overtime counts to the check-in day, once checked out.
        // PROTOTYPE-SETUP (Timesheet module): timesheet only — logged (without leave rows, and without BREAK entries
        // while lunch isn't included) over the day's target.
        overtimeMinutes: overtimeOf(),
        ...(label ? { label } : {}),
        ...lock,
        ...(correction
            ? { correction: { id: correction.id, state: requestState(correction.trail), statusLabel: trailLabel(correction.trail) } }
            : {}),
        ...disputeBlockOf(settings, date, t, status, d),
    };
};

// ---- timesheet days & weeks -----------------------------------------------------------------------------

/** PROTOTYPE-SETUP (Timesheet module): a day's rows as the engine sees them (entries, break rows, leave / holiday rows). */
const tsRowsOf = (entries: TimesheetEntry[], breaks: TimesheetBreakRow[], leaveRows: TimesheetLeaveRow[]): TsRow[] => [
    ...entries,
    ...breaks.map(b => ({ start: b.start, end: b.end, mins: b.minutes, isBreak: true })),
    ...leaveRows.map(r => ({ start: r.start, end: r.end, endNext: r.endMinutes >= MINUTES_PER_DAY, mins: r.minutes, isLeave: true })),
];

/** PROTOTYPE-SETUP (Timesheet module): leave / holiday for the day's target, from its leave rows. */
const prefillOf = (leaveRows: TimesheetLeaveRow[]) => {
    const l = leaveRows.find(r => r.kind === 'LEAVE');
    let leave: 'full' | 'half' | null = null;
    if (l) leave = l.half ? 'half' : 'full';
    return { holiday: leaveRows.some(r => r.kind === 'HOLIDAY'), leave };
};

/** PROTOTYPE-SETUP (Timesheet module): timesheet-only overtime for a day (see tsOvertimeMins). */
const tsOvertimeOn = (mode: DataMode, e: MockEmployee, date: string, offDay: boolean) => {
    const settings = settingsFor(mode, e, date);
    const rules = tsRulesOn(settings, date);
    const leaveRows = leaveRowsOn(mode, e, date);
    const target = dayTarget({ mode: settings.mode, rules, shiftMin: shiftSpan(settings.shift).length, weeklyOff: offDay, ...prefillOf(leaveRows), att: null });
    return tsOvertimeMins({ rows: tsRowsOf(entriesOn(mode, e, date), [], leaveRows), rules, target, weeklyOff: offDay });
};

/**
 * PROTOTYPE-SETUP (Timesheet module): a day of the timesheet with the engine's numbers — the target (dayTarget), the
 * time logged (loggedMins: covered time once, breaks only while lunch is included), the gaps (attendance + start and
 * end times, once checked out) and whether it's due — all under the rules of the day's week (tsRulesOn).
 */
export const timesheetDay = (mode: DataMode, e: MockEmployee, date: string, entries: TimesheetEntry[]): TimesheetDay => {
    const settings = settingsFor(mode, e, date);
    const t = today();
    const rules = tsRulesOn(settings, date);
    const attendance = attendanceDay(mode, e, date);
    const dayEntries = sortEntries(entries.filter(x => x.date === date));
    const breaks = timesheetBreaksOn(mode, e, date);
    const leaveRows = leaveRowsOn(mode, e, date);
    const fill = prefillOf(leaveRows);
    const employed = date >= e.dateOfJoin;
    const window = employed
        ? dayWindow({ mode: settings.mode, settings, day: attendance, today: t, dateOfJoin: e.dateOfJoin, prefill: fill.leave ?? (fill.holiday ? 'full' : null) })
        : { kind: 'none' as const, label: 'Before joining', expectedMinutes: 0 };
    const rows = tsRowsOf(dayEntries, breaks, leaveRows);
    const checkedIn = hasCheckIn(settings.mode) && Boolean(attendance.checkIn);
    const att = checkedIn
        ? {
              checkIn: attendance.checkIn,
              checkOut: attendance.checkOut,
              minutesAtWork: attendance.minutesAtWork,
              // Still checked in (an open session) isn't missing: the target waits for the check-out.
              missing: !attendance.open && attendance.status === 'missing-check-out',
              breakMinutes: attendance.breakMinutes,
          }
        : null;
    const target = employed
        ? dayTarget({ mode: settings.mode, rules, shiftMin: shiftSpan(settings.shift).length, weeklyOff: isWeeklyOff(date, settings), ...fill, att })
        : 0;
    const logged = loggedMins(rows, rules);
    const closed = window.kind === 'attendance' && !window.open && window.startMinutes !== undefined && window.endMinutes !== undefined;
    const gaps = closed ? dayGaps({ mode: settings.mode, rules, window: { from: window.startMinutes!, to: window.endMinutes! }, rows }) : [];
    const due = isDue({ date, today: t, mode: settings.mode, checkedOut: Boolean(attendance.checkOut), employed }) && hasTimesheets(settings.mode);
    const flag = outsideCheckInFlag({ mode: settings.mode, day: attendance, entries: dayEntries });
    const pending = attendance.correction?.state === 'pending' ? attendance.correction : undefined;
    let { locked } = attendance;
    let { lockReason } = attendance;
    if (!employed) {
        locked = true;
        lockReason = 'Before your joining date.';
    }
    // PROTOTYPE-SETUP (Timesheet update, part 2): older than HR's how-far-back window — read-only for the employee.
    const windowLocked = !locked && hasTimesheets(settings.mode) && !tsEditable(date, t, settings.tsWindow);
    if (windowLocked) {
        locked = true;
        lockReason = windowText(settings.tsWindow);
    }
    return {
        date,
        window: { ...window, expectedMinutes: target },
        attendance,
        entries: dayEntries,
        breaks,
        leaveRows,
        loggedMinutes: logged,
        expectedMinutes: target,
        unloggedMinutes: due ? Math.max(0, target - logged) : 0,
        rules,
        fields: filingFieldsOf({ tsEntry: rules.tsEntry, projectsOn: settings.projectsOn, projReq: settings.projReq }),
        gaps,
        due,
        ...(flag ? { outsideCheckIn: { ...flag, ...(pending ? { pendingCorrection: { id: pending.id, statusLabel: pending.statusLabel } } : {}) } } : {}),
        locked,
        ...(lockReason ? { lockReason } : {}),
        ...(windowLocked ? { windowLocked: true } : {}),
    };
};

/**
 * PROTOTYPE-SETUP (Timesheet module): what's still short in a set of days (per day, or per week by its rule: the
 * weekly total and the daily minimum). Weekly offs are never working days for the week rule (T18).
 */
export const shortOfDays = (days: TimesheetDay[]) =>
    shortList(
        days.map(d => ({ date: d.date, target: d.expectedMinutes, logged: d.loggedMinutes, gaps: d.gaps, due: d.due, rules: d.rules, offDay: d.attendance.status === 'weekly-off' }))
    );

/** The filing period covering `date` (any day in it), with its days. */
export const weekView = (
    mode: DataMode,
    e: MockEmployee,
    date: string,
    opts: { readOnly?: boolean; viewer?: number | 'TEAM' } = {}
): TimesheetWeekView => {
    const settings = getSettings(mode);
    const week = weekOf(mode, e, date);
    const start = week.weekStart;
    const end = periodEndOf(week);
    const days = periodDates(week).map(d => timesheetDay(mode, e, d, week.entries));
    // A period whose days are only past the how-far-back window can still be submitted.
    const allDaysLocked = days.every(d => d.locked && !d.windowLocked);
    const approvalEnabled = settings.timesheetApproval.enabled;
    const manager = managerOf(e);
    const t = today();
    const tracked = hasTimesheets(settings.mode);
    return {
        employee: { ...personRef(e), dateOfJoin: e.dateOfJoin, managerName: manager?.fullName ?? null },
        // PROTOTYPE-SETUP (Timesheet update, part 2): the payroll cycle's first weekday, for the client's calendars.
        weekStartDay: settings.weekStart,
        week,
        days,
        level2: settings.level2.timesheet,
        nextApprover: (() => {
            // PROTOTYPE-SETUP (Timesheet update, part 2): with Level 1 → the endorser next, else Level 2.
            const r = weekRoute(mode, e, week);
            if (week.status === 'SUBMITTED' && r.lx) return stepName(r.lx);
            return (week.status === 'SUBMITTED' || week.status === 'WITH_ENDORSER') && r.l2 ? stepName(r.l2) : null;
        })(),
        waitingWith: weekWaitingWith(mode, e, week) ? stepName(weekWaitingWith(mode, e, week)!) : null,
        ...(opts.viewer !== undefined
            ? {
                  waitingForViewer: (() => {
                      const ww = weekWaitingWith(mode, e, week);
                      if (!ww) return false;
                      return opts.viewer === 'TEAM' ? ww.role !== 'MANAGER' : ww.role === 'MANAGER' && ww.approverId === opts.viewer;
                  })(),
              }
            : {}),
        approvalEnabled,
        submissionWeekday: settings.timesheetApproval.submissionWeekday,
        mode: settings.mode,
        editMode: !hasTimesheets(settings.mode) ? 'read-only' : editModeFor({ approvalEnabled, status: week.status, allDaysLocked, readOnly: opts.readOnly }),
        // PROTOTYPE-SETUP (Timesheet filing): a started draft can be submitted by hand; a sent-back one resubmitted.
        canSubmit: !opts.readOnly && tracked && canSubmitPeriod({ status: week.status, allDaysLocked, start, today: t }),
        // PROTOTYPE-SETUP (Timesheet module): what's still short (a short period can't be submitted).
        short: tracked ? shortOfDays(days) : [],
        totals: days.reduce(
            (acc, d) => ({
                loggedMinutes: acc.loggedMinutes + d.loggedMinutes,
                expectedMinutes: acc.expectedMinutes + d.expectedMinutes,
                unloggedMinutes: acc.unloggedMinutes + d.unloggedMinutes,
            }),
            { loggedMinutes: 0, expectedMinutes: 0, unloggedMinutes: 0 }
        ),
        filing: {
            frequency: settings.timesheetFiling.frequency,
            // PROTOTYPE-SETUP (Timesheet module): the fields of the period's first week (each day has its own week's).
            fields: filingFieldsOf({ tsEntry: tsRulesOn(settings, start).tsEntry, projectsOn: settings.projectsOn, projReq: settings.projReq }),
            projectCodes: settings.timesheetFiling.projectCodes,
            projects: { projectsOn: settings.projectsOn, projReq: settings.projReq, subOn: settings.subOn, projects: settings.projects, nonProj: settings.nonProj },
            period: { start, end, label: periodLabel(start, end) },
            autoSubmitOn: tracked && week.status === 'DRAFT' ? autoSubmitDateFor({ start, end }, settings, t) : null,
            autoSubmitAt: settings.timesheetApproval.submissionTime,
            autoText: autoSubmitText(settings),
            approval: { submit: settings.tsApprSubmit, change: settings.tsApprChange },
        },
    };
};

/** Every filing period overlapping from → to, as full views. */
export const periodViews = (mode: DataMode, e: MockEmployee, from: string, to: string, opts: { readOnly?: boolean } = {}) =>
    periodsBetween(mode, e, from, to).map(w => weekView(mode, e, w.weekStart, opts));

// ---- overtime ---------------------------------------------------------------------------------------------

export const overtimeOfEmployee = (mode: DataMode, e: MockEmployee) =>
    atsOvertime
        .get(mode)
        .filter(o => o.employeeId === e.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

export const overtimeContext = (mode: DataMode, e: MockEmployee, date: string): OvertimeContext => {
    const settings = getSettings(mode);
    const day = attendanceDay(mode, e, date);
    const t = today();
    return {
        date,
        basis: overtimeBasisFor(settings.mode),
        checkIn: day.checkIn,
        checkOut: day.checkOut,
        outDays: day.outDays,
        open: day.open,
        pendingCorrection: day.correction?.state === 'pending',
        minutesAtWork: day.minutesAtWork,
        loggedMinutes: loggedOn(mode, e, date),
        extraMinutes: day.overtimeMinutes,
        dayCompleted: date < t || (date === t && Boolean(day.checkOut)),
    };
};

/** Requests that still count (not rejected or cancelled). */
export const activeOvertimeOn = (mode: DataMode, e: MockEmployee, date: string) =>
    overtimeOfEmployee(mode, e).find(o => o.date === date && o.trail.status !== 'REJECTED' && o.trail.status !== 'CANCELLED');

// ---- helpers for views -------------------------------------------------------------------------------

export const monthLabelOf = monthLabel;

export const findEmployeeOr404 = (id: string | number | undefined) => findEmployee(id);

/** An employee's filing periods overlapping a month (from their joining date), with their status. */
export const weeksSummary = (mode: DataMode, e: MockEmployee, month: string): PeriodSummary[] => {
    const { first, last } = monthBounds(month);
    const from = e.dateOfJoin > first ? e.dateOfJoin : first;
    if (from > last) return [];
    return periodsBetween(mode, e, from, last).map(w => ({
        weekStart: w.weekStart,
        periodEnd: periodEndOf(w),
        status: w.status,
        changePending: editedAfterSending(w),
    }));
};
