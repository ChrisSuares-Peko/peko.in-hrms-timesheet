// PROTOTYPE-SETUP: ESS Service 1 — every Attendance & Timesheet business rule, in one pure module.
// No store, no React, no dates "now" unless passed in: callers (mock layer, screens) give the inputs and use
// the results, so the same rule applies everywhere. Unit tests: ./__tests__/attendance.test.ts.
import type {
    ApprovalStatus,
    ApprovalStep,
    ApprovalTrail,
    ApprovalType,
    ApproverRole,
    ApproverTeam,
    AtsMode,
    AtsSettings,
    AtsTab,
    AttendanceBreak,
    AttendanceDay,
    DayStatus,
    DayWindow,
    LeaveHalf,
    LeavePolicy,
    LeaveTypeConfig,
    Level1Approver,
    Level2Approver,
    LocationStamp,
    OutsideCheckInFlag,
    OvertimeBasis,
    OvertimeInput,
    PersonalDetails,
    PersonalField,
    ProfileChange,
    ReimbursementCategory,
    TimesheetEditMode,
    TimesheetEntry,
    TimesheetFields,
    TimesheetFilingSettings,
    TimesheetLeaveRow,
    TimesheetStatus,
    TrailEvent,
    Weekday,
    WorkLocation,
} from '@src/domains/attendanceTimesheet/types';

import { DEFAULT_NON_PROJECT, LEGACY_PROJECT_NAMES, DEMO_PROJECTS, TS_DEFAULT_RULES, TS_EXTRA_DEFAULTS } from './timesheetDefaults';

// ---- errors -------------------------------------------------------------------------------------------------

/** A rule was broken. `status` is the HTTP status the mock layer answers with. */
export class RuleError extends Error {
    constructor(
        message: string,
        public readonly status = 409
    ) {
        super(message);
    }
}

// ---- time & dates -----------------------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');

/** "09:30" → 570 */
export const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + (m || 0);
};

/** 570 → "09:30" (clamped to 00:00–23:59) */
export const fromMinutes = (minutes: number) => {
    const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

export const MINUTES_PER_DAY = 24 * 60;

/** Any minute count → its time of day, "HH:mm" (wraps past midnight: 1500 → "01:00"). */
export const clockOf = (minutes: number) => {
    const m = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

// PROTOTYPE-SETUP (HR rules, Slice 5): every displayed time is 12-hour with AM/PM.
const twelve = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return { h: h % 12 || 12, m: pad(m), am: h % 24 < 12 };
};

/** "09:30" → "9:30 AM", "18:05" → "6:05 PM" */
export const displayTime = (hhmm: string) => {
    const t = twelve(hhmm);
    return t ? `${t.h}:${t.m} ${t.am ? 'AM' : 'PM'}` : hhmm;
};

/** Calendar cells: "09:30" → "9:30a", "18:41" → "6:41p" */
export const shortTime = (hhmm: string) => {
    const t = twelve(hhmm);
    return t ? `${t.h}:${t.m}${t.am ? 'a' : 'p'}` : hhmm;
};

/** A check-out with its day: "5:00 AM (next day)", "9:10 AM (3 days later)". */
export const displayTimeOn = (hhmm: string, days = 0) => {
    if (days === 1) return `${displayTime(hhmm)} (next day)`;
    if (days > 1) return `${displayTime(hhmm)} (${days} days later)`;
    return displayTime(hhmm);
};

/** 390 → "6h 30m", 360 → "6h", 45 → "45m", 0 → "0m" */
export const formatDuration = (minutes: number) => {
    const total = Math.max(0, Math.round(minutes));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (!h) return `${m}m`;
    return m ? `${h}h ${m}m` : `${h}h`;
};

const parseIso = (iso: string) => {
    const [y, mo, d] = iso.slice(0, 10).split('-').map(Number);
    return new Date(y, mo - 1, d);
};
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const addDays = (iso: string, days: number) => {
    const d = parseIso(iso);
    d.setDate(d.getDate() + days);
    return toIso(d);
};

export const WEEKDAYS: Weekday[] = [
    'MONDAY',
    'TUESDAY',
    'WEDNESDAY',
    'THURSDAY',
    'FRIDAY',
    'SATURDAY',
    'SUNDAY',
];

export const weekdayOf = (iso: string): Weekday => WEEKDAYS[(parseIso(iso).getDay() + 6) % 7];

/**
 * PROTOTYPE-SETUP (Timesheet update, part 2): weeks start on the payroll cycle's first weekday (0 = Sunday … 6 =
 * Saturday; Monday by default). The store applies the company's value on every settings read; the screens apply the
 * one the week view returns. Every week calculation goes through weekStartOf, so it follows.
 */
let WEEK_START_DAY = 1;
export const setWeekStart = (day: number) => {
    if (Number.isInteger(day) && day >= 0 && day <= 6) WEEK_START_DAY = day;
};
export const weekStartDay = () => WEEK_START_DAY;

/** The first day of `iso`'s week (a Monday by default). */
export const weekStartOf = (iso: string, start: number = WEEK_START_DAY) => addDays(iso, -((parseIso(iso).getDay() - start + 7) % 7));

/** The weekdays in week order (MONDAY … SUNDAY by default; SUNDAY … SATURDAY with a Sunday week). */
export const weekdayOrder = (start: number = WEEK_START_DAY): Weekday[] => Array.from({ length: 7 }, (_, i) => WEEKDAYS[(start + i + 6) % 7]);

/** "Monday to Sunday" */
export const weekSpanText = (start: number = WEEK_START_DAY) => {
    const order = weekdayOrder(start);
    const name = (w: Weekday) => w.charAt(0) + w.slice(1).toLowerCase();
    return `${name(order[0])} to ${name(order[6])}`;
};

export const weekDates = (weekStart: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

export const monthOf = (iso: string) => iso.slice(0, 7);

export const monthBounds = (month: string) => {
    const [y, m] = month.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return { first: `${month}-01`, last: `${month}-${pad(last)}` };
};

export const monthDates = (month: string) => {
    const { first, last } = monthBounds(month);
    const days: string[] = [];
    let d = first;
    while (d <= last) {
        days.push(d);
        d = addDays(d, 1);
    }
    return days;
};

/** Every Monday whose week overlaps the month. */
export const weeksOverlappingMonth = (month: string) => {
    const { first, last } = monthBounds(month);
    const weeks: string[] = [];
    let ws = weekStartOf(first);
    while (ws <= last) {
        weeks.push(ws);
        ws = addDays(ws, 7);
    }
    return weeks;
};

export const addMonths = (month: string, delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

// ---- settings & modes ---------------------------------------------------------------------------------------

/**
 * PROTOTYPE-SETUP (Timesheet filing): weekly filing; start and end times with a visible (calculated) duration;
 * project codes off. The suggested codes are offered when a company turns project codes on.
 */
export const DEFAULT_FILING: TimesheetFilingSettings = {
    frequency: 'WEEKLY',
    fields: { projectCode: false, startTime: true, endTime: true, duration: true },
    projectCodes: ['PAY-101', 'INV-220', 'NTF-310', 'ENG-OPS', 'SAL-120', 'OPS-210', 'FIN-300', 'HR-110', 'LDR-001'],
};

// PROTOTYPE-SETUP (Final batch, Slice 1): the leave policy defaults. PROTOTYPE-SETUP (Leave module): HR's leave types
// (rules: ./leave.ts). Annual / Casual / Sick are the live policy the ESS balances already used; Maternity and Paternity
// come from the original Payroll leave policies. Every type is paid.
// PROTOTYPE-SETUP (Leave policy settings; Leave settings rework): Maternity is the statutory per-event type every
// company has (calendar days, by child: 182 / 182 / 84 days, from 8 weeks before the delivery date; can't be deleted
// or renamed). Paternity is per event: 7 working days, from 30 days before to 90 days after the birth or adoption.
// Half days are per type now (on for the yearly types).
const YEARLY = {
    kind: 'yearly',
    count: 'working',
    limit: null,
    limitUnit: 'days',
    eventLabel: '',
    windowBefore: null,
    windowAfter: null,
    excess: 'lapse',
    halfDay: true,
    trigger: 'other',
    docRequired: false,
    docName: '',
} as const;
/** Maternity's statutory minimum (Code on Social Security, 2020): days by child, and the weeks it can start before. */
export const MATERNITY_MIN = { d1: 182, d2: 182, d3: 84, preMax: 8, preMaxThird: 6 } as const;
export const DEFAULT_MATERNITY: LeaveTypeConfig = {
    id: 'MATERNITY',
    name: 'Maternity',
    system: 'maternity',
    kind: 'event',
    count: 'calendar',
    limit: 182,
    limitUnit: 'days',
    eventLabel: 'Expected or actual date of delivery',
    windowBefore: 56,
    windowAfter: 0,
    excess: 'lapse',
    halfDay: false,
    trigger: 'birth',
    docRequired: true,
    docName: 'Medical certificate with the expected date of delivery',
    mat: { d1: 182, d2: 182, d3: 84, pre: 8, post: 0 },
    daysPerYear: 0,
    credit: 'CYCLE_START',
    probation: 'FULL',
    yearEnd: 'lapse',
    carryForward: 0,
    exitOpts: [],
    proofAfterDays: 0,
    appliesTo: 'FEMALE',
    active: true,
};
export const DEFAULT_LEAVE_TYPES: LeaveTypeConfig[] = [
    { id: 'ANNUAL', name: 'Annual', ...YEARLY, daysPerYear: 12, credit: 'MONTHLY', probation: 'MONTHLY', yearEnd: 'carry', carryForward: 30, exitOpts: ['encash'], proofAfterDays: null, appliesTo: 'ALL', active: true },
    { id: 'CASUAL', name: 'Casual', ...YEARLY, daysPerYear: 8, credit: 'CYCLE_START', probation: 'MONTHLY', yearEnd: 'lapse', carryForward: 0, exitOpts: ['prepone'], proofAfterDays: null, appliesTo: 'ALL', active: true },
    { id: 'SICK', name: 'Sick', ...YEARLY, daysPerYear: 6, credit: 'CYCLE_START', probation: 'FULL', yearEnd: 'lapse', carryForward: 0, exitOpts: ['prepone'], proofAfterDays: 3, appliesTo: 'ALL', active: true },
    DEFAULT_MATERNITY,
    {
        id: 'PATERNITY',
        name: 'Paternity',
        kind: 'event',
        count: 'working',
        limit: 7,
        limitUnit: 'days',
        eventLabel: '',
        windowBefore: 30,
        windowAfter: 90,
        excess: 'lapse',
        halfDay: false,
        trigger: 'birthadopt',
        docRequired: true,
        docName: 'Birth certificate or adoption order',
        daysPerYear: 0,
        credit: 'CYCLE_START',
        probation: 'FULL',
        yearEnd: 'lapse',
        carryForward: 0,
        exitOpts: [],
        proofAfterDays: 0,
        appliesTo: 'MALE',
        active: true,
    },
];

/** Company leave cycle from 1 April; sandwich rule off; comp off on (expires after 60 days); late deductions Annual, then Casual. */
export const DEFAULT_LEAVE_POLICY: LeavePolicy = {
    year: 'COMPANY',
    cycleStart: '04-01',
    types: DEFAULT_LEAVE_TYPES,
    // PROTOTYPE-SETUP (Leave settings rework): off; when on, weekly offs count by default.
    sandwich: { on: false, when: 'always', overDays: 4, weeklyOffs: true, holidays: false },
    compOff: { enabled: true, expiryDays: 60 },
    lateOrder: ['ANNUAL', 'CASUAL'],
    // PROTOTYPE-SETUP (Leave policy settings): monthly credits at the start of the month (as before), no rounding, loss
    // of pay only once paid leave is used up.
    creditDate: 'START',
    creditDay: 1,
    creditTime: '12:00',
    rounding: 'NONE',
    lop: 'USED_UP',
    matOn: false,
    negative: { on: false, max: 5 },
};

/** Late check-ins deduct this many days by default (0 = off). */
export const DEFAULT_LATE_DEDUCTION_DAYS = 0.5;

/** PROTOTYPE-SETUP (Settings, Slice 5): the default reimbursement categories. */
export const DEFAULT_REIMBURSEMENT_CATEGORIES: ReimbursementCategory[] = [
    { name: 'Travel', monthlyLimit: 0, receiptRequired: true },
    { name: 'Meals', monthlyLimit: 3000, receiptRequired: true },
    { name: 'Internet', monthlyLimit: 1500, receiptRequired: false },
    { name: 'Client entertainment', monthlyLimit: 0, receiptRequired: true },
    { name: 'Office supplies', monthlyLimit: 2000, receiptRequired: true },
];

export const DEFAULT_SETTINGS: AtsSettings = {
    mode: 'both',
    // PROTOTYPE-SETUP (Attendance module: settings): the switches that make the mode, attendance on/off history,
    // deductions, rule history, editing, auto check-out, how far back, locations, extra approval and email copies.
    attendanceOn: true,
    timesheetOn: true,
    overtimeOn: true,
    attOffFrom: null,
    attOffRanges: [],
    attDeductions: {
        late: { on: true, every: 1, days: 0.5, as: 'leave' },
        early: { on: false, every: 1, days: 0.5, as: 'leave', grace: 15 },
        half: { on: true, every: 1, days: 0.5, as: 'lop' },
        absent: { on: true, every: 1, days: 1, as: 'lop' },
        runOut: 'lop',
        sameDay: 'larger',
    },
    ruleHist: [],
    punchEdit: { in: false, out: true },
    autoOut: { on: false, at: '23:59' },
    attWindowDays: 30,
    locations: [
        { id: 'OFFICE', name: 'Office', on: true, ask: false, builtIn: true },
        { id: 'HOME', name: 'WFH', on: true, ask: false, builtIn: true },
        { id: 'CLIENT', name: 'Client site', on: true, ask: true, builtIn: true },
    ],
    extraApproval: {
        attendance: { on: false, when: 'over', threshold: 60, by: 'head' },
        timesheet: { on: false, when: 'over', threshold: 50, by: 'head' },
        overtime: { on: false, when: 'over', threshold: 4, by: 'head' },
    },
    emailCc: {
        attendance: { on: false, people: [null, null, null, null] },
        timesheet: { on: false, people: [null, null, null, null] },
        overtime: { on: false, people: [null, null, null, null] },
    },
    shift: { start: '09:30', end: '18:30' },
    breakMinutes: 60,
    graceMinutes: 10,
    halfDayThresholdMinutes: 4 * 60,
    overtimeMinimumMinutes: 30,
    weeklyOff: ['SATURDAY', 'SUNDAY'],
    // PROTOTYPE-SETUP (Final batch, Slice 1): auto-submit every Friday at 11:00 PM.
    timesheetApproval: { enabled: true, submissionWeekday: 'FRIDAY', submissionTime: '23:00' },
    lateDeductionDays: DEFAULT_LATE_DEDUCTION_DAYS,
    leavePolicy: DEFAULT_LEAVE_POLICY,
    // PROTOTYPE-SETUP (HR rules, Slice 1): attendance corrections and overtime go to the Payroll queue at level 2.
    // PROTOTYPE-SETUP (Final batch, Slice 1): timesheets go manager → Payroll; reimbursements manager → Admin.
    level2: { attendance: 'PAYROLL', overtime: 'PAYROLL', timesheet: 'PAYROLL', leave: 'HR', reimbursement: 'ADMIN' },
    // PROTOTYPE-SETUP (Settings, Slice 1): level 1 is the reporting manager for everything by default.
    level1: { attendance: 'MANAGER', overtime: 'MANAGER', timesheet: 'MANAGER', leave: 'MANAGER', reimbursement: 'MANAGER' },
    leaveRules: { halfDay: true },
    // PROTOTYPE-SETUP (Leave policy settings): extra approval for longer leave is off by default.
    leaveEndorsement: { enabled: false, overDays: 5, endorser: 'DEPT_HEAD' },
    leaveEmailCc: { on: false, people: [null, null, null, null] },
    reimbursements: { categories: DEFAULT_REIMBURSEMENT_CATEGORIES, claimWindowDays: 60 },
    timesheetFiling: DEFAULT_FILING,
    // PROTOTYPE-SETUP (Timesheet module): the dated rules (breakMinutes above is the lunch break when it isn't
    // included), project codes off (required when on), sub codes off, breaks recorded; the demo projects plus the
    // earlier list's codes, and Break · Admin · Training.
    tsEntry: TS_DEFAULT_RULES.tsEntry,
    tsOverlap: TS_DEFAULT_RULES.tsOverlap,
    tsRule: TS_DEFAULT_RULES.tsRule,
    tsHrsFrom: TS_DEFAULT_RULES.tsHrsFrom,
    tsFixedMin: TS_DEFAULT_RULES.tsFixedMin,
    tsWeekMode: TS_DEFAULT_RULES.tsWeekMode,
    tsWeekMin: TS_DEFAULT_RULES.tsWeekMin,
    tsDayMinOn: TS_DEFAULT_RULES.tsDayMinOn,
    tsDayMinMin: TS_DEFAULT_RULES.tsDayMinMin,
    lunchIncl: TS_DEFAULT_RULES.lunchIncl,
    tsHist: [],
    tsAuto: true,
    tsApprSubmit: true,
    tsApprChange: true,
    ...TS_EXTRA_DEFAULTS,
    projectsOn: false,
    projReq: 'required',
    subOn: false,
    breaksOn: true,
    projects: [
        ...DEMO_PROJECTS,
        ...Object.entries(LEGACY_PROJECT_NAMES).map(([code, name]) => ({ code, name, archived: false, subs: [] })),
    ],
    nonProj: DEFAULT_NON_PROJECT,
    updatedAt: '',
    essShow: { payslips: false, mypay: false },
};

/** Shift length, break included (09:30–18:30 = 540). */
export const shiftMinutes = (s: Pick<AtsSettings, 'shift'>) => toMinutes(s.shift.end) - toMinutes(s.shift.start);

/** attendance: Attendance + Overtime. both: all three. timesheet: Timesheet + Overtime. */
export const tabsFor = (mode: AtsMode): AtsTab[] => {
    // PROTOTYPE-SETUP (Settings, Slice 3): 'none' (Neither) — no attendance or timesheet, but overtime still works.
    if (mode === 'none') return ['overtime'];
    if (mode === 'attendance') return ['attendance', 'overtime'];
    if (mode === 'timesheet') return ['timesheet', 'overtime'];
    return ['attendance', 'timesheet', 'overtime'];
};

export const titleFor = (mode: AtsMode) => {
    if (mode === 'none') return 'Overtime';
    if (mode === 'attendance') return 'Attendance';
    if (mode === 'timesheet') return 'Timesheet';
    return 'Attendance & Timesheet';
};

// PROTOTYPE-SETUP (Overview v4, Slice 5): 'none' tracks nothing — no check-in, no timesheets, so no overtime.
// Stored data is kept; it just isn't shown until another mode is chosen again.
export const hasCheckIn = (mode: AtsMode) => mode === 'attendance' || mode === 'both';
export const hasTimesheets = (mode: AtsMode) => mode === 'timesheet' || mode === 'both';
/** Anything tracked at all (the Attendance & Timesheet section, overtime). */
export const hasTracking = (mode: AtsMode) => mode !== 'none';

export const overtimeBasisFor = (mode: AtsMode): OvertimeBasis =>
    mode === 'timesheet' ? 'timesheet' : 'attendance';

export const isWeeklyOff = (date: string, s: Pick<AtsSettings, 'weeklyOff'>) => s.weeklyOff.includes(weekdayOf(date));

// ---- attendance ---------------------------------------------------------------------------------------------
// PROTOTYPE-SETUP (HR rules, Slice 1): there's no automatic check-out. A session stays open until the employee
// checks out — even across days and weekends — and they can't check in on a new day while an earlier one is open.
// Overnight hours count to the check-in day: the check-out is stored with outDays (0 = same day, 1 = next day, …).

/** Under the Check in / Check out buttons. */
export const REMEMBER_CHECK_OUT_NOTE = 'Remember to check out. You can’t check in on a new day until the previous day is checked out.';

/** How far back an open (not checked out) session is looked for. */
export const OPEN_SESSION_LOOKBACK_DAYS = 60;

/** Whole days from a to b ("2026-10-09" → "2026-10-12" = 3). */
export const daysBetween = (a: string, b: string) =>
    Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / (24 * 60 * 60 * 1000));

/** A check-out as minutes from the check-in day's midnight (past 1440 on a later day). */
export const checkOutMinutes = (checkOut: string, outDays = 0) => toMinutes(checkOut) + outDays * MINUTES_PER_DAY;

/**
 * Hours worked: the full time from check-in to check-out, breaks included. While still checked in, until now
 * (`nowAbs` = minutes from the check-in day's midnight); without it, 0.
 */
export const workedMinutes = (input: { checkIn: string | null; checkOut: string | null; outDays?: number; inDays?: number; nowAbs?: number }) => {
    if (!input.checkIn) return 0;
    const start = toMinutes(input.checkIn) + (input.inDays ?? 0) * MINUTES_PER_DAY;
    if (input.checkOut) return Math.max(0, checkOutMinutes(input.checkOut, input.outDays ?? 0) - start);
    return input.nowAbs === undefined ? 0 : Math.max(0, input.nowAbs - start);
};

/** The running break, if any (no end yet). */
export const runningBreak = (breaks: AttendanceBreak[] | undefined) => (breaks ?? []).find(b => !b.end);

/** Recorded break minutes. A running break counts until `nowMinutes` (or not at all without it). */
export const breakMinutesOf = (breaks: AttendanceBreak[] | undefined, nowMinutes?: number) =>
    (breaks ?? []).reduce((sum, b) => {
        const end = b.end ? toMinutes(b.end) : nowMinutes;
        return end === undefined ? sum : sum + Math.max(0, end - toMinutes(b.start));
    }, 0);

export const BREAK_MESSAGES = {
    time: 'Enter break times as HH:mm.',
    endBeforeStart: 'A break has to end after it starts.',
    outside: 'Breaks have to be between your check-in and your check-out (or now).',
    overlap: 'Breaks can’t overlap.',
    running: 'Only the last break can still be running, while you’re checked in.',
    notCheckedIn: 'You can take a break while you’re checked in.',
    onBreak: 'You’re already on a break.',
    noBreak: 'You’re not on a break.',
    todayOnly: 'Only today’s breaks can be edited here. To change a past break, raise a dispute and mention it in the reason.',
} as const;

/**
 * Today's breaks, as edited by the employee: HH:mm times within check-in → check-out (or now), no overlaps, and
 * at most one running break — the last one, only while still checked in. Returns them sorted, descriptions trimmed.
 */
export const validateBreaks = (
    breaks: AttendanceBreak[],
    session: { checkIn: string; checkOut: string | null; nowMinutes: number }
): AttendanceBreak[] => {
    const from = toMinutes(session.checkIn);
    const to = session.checkOut ? toMinutes(session.checkOut) : session.nowMinutes;
    const clean = (breaks ?? [])
        .map(b => {
            if (!HHMM_RE.test(b?.start ?? '') || (b.end && !HHMM_RE.test(b.end))) throw new RuleError(BREAK_MESSAGES.time, 400);
            const description = b.description?.trim();
            return { start: b.start, end: b.end || null, ...(description ? { description } : {}) };
        })
        .sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    let prevEnd = -1;
    clean.forEach((b, i) => {
        if (!b.end && (session.checkOut || i !== clean.length - 1)) throw new RuleError(BREAK_MESSAGES.running, 400);
        const start = toMinutes(b.start);
        const end = b.end ? toMinutes(b.end) : to;
        if (b.end && end <= start) throw new RuleError(BREAK_MESSAGES.endBeforeStart, 400);
        if (start < from || end > to) throw new RuleError(BREAK_MESSAGES.outside, 400);
        if (start < prevEnd) throw new RuleError(BREAK_MESSAGES.overlap, 400);
        prevEnd = end;
    });
    return clean;
};

export interface DayInput {
    date: string;
    today: string;
    /** Minutes since midnight now — for the time at work while still checked in, and whether the shift is over. */
    nowMinutes?: number;
    checkIn: string | null;
    checkOut: string | null;
    /** Days between the check-in day and the check-out (0 = same day). */
    outDays?: number;
    /** PROTOTYPE-SETUP (Attendance module): 1 = a night-shift check-in after midnight (the date is the shift day). */
    inDays?: number;
    breaks?: AttendanceBreak[];
    /** The day's shift (an end at or before the start ends the next day), rules and weekly offs. */
    settings: Pick<AtsSettings, 'shift' | 'graceMinutes' | 'halfDayThresholdMinutes' | 'weeklyOff'>;
    holidayName?: string;
    /** Full-day approved leave, e.g. "Casual Leave". */
    leaveName?: string;
    /** PROTOTYPE-SETUP (Final batch, Slice 1): approved half-day leave (first or second half). */
    halfLeave?: LeaveHalf | null;
    /** PROTOTYPE-SETUP (Attendance module): employed on the date (joining date … last working day). Default true. */
    employed?: boolean;
    /** Attendance was tracked on the date (on, and not in an off period). Default true. */
    tracked?: boolean;
    /** On ESS (ESS access and onboarded). Off: never absent ("Not on ESS"). Default true. */
    essActive?: boolean;
    /** A past session never checked out that isn't the current one (last night's night shift is current). */
    missing?: boolean;
    /** Early check-out grace in minutes (checked out before the shift end by more than this = left early). */
    earlyGraceMinutes?: number;
}

export type DerivedDay = Pick<
    AttendanceDay,
    'status' | 'checkIn' | 'checkOut' | 'outDays' | 'open' | 'carried' | 'minutesAtWork' | 'lateMinutes' | 'label' | 'breaks' | 'breakMinutes' | 'onBreak' | 'halfLeave'
> & { isOffDay: boolean; earlyMinutes: number };

/** PROTOTYPE-SETUP (Final batch, Slice 1): "Half-day leave (first half)" */
export const halfLeaveText = (half: LeaveHalf) => `Half-day leave (${half === 'FIRST' ? 'first' : 'second'} half)`;

/**
 * PROTOTYPE-SETUP (Attendance module): a shift as minutes from the start of its day. An end at or before the start
 * ends the next day (10 PM – 6 AM = 1320 → 1800).
 */
export const shiftSpan = (shift: { start: string; end: string }) => {
    const start = toMinutes(shift.start);
    const raw = toMinutes(shift.end);
    const end = raw <= start ? raw + MINUTES_PER_DAY : raw;
    return { start, end, length: end - start, night: raw <= start };
};

/** The middle of the shift, in minutes: where a half-day leave splits the day. */
export const midShiftMinutes = (shift: { start: string; end: string }) => {
    const sp = shiftSpan(shift);
    return sp.start + Math.round(sp.length / 2);
};

/** "9:30 AM–6:30 PM" / "10:00 PM–6:00 AM (next day)". */
export const shiftText = (shift: { start: string; end: string }) =>
    `${displayTime(shift.start)}–${displayTime(shift.end)}${shiftSpan(shift).night ? ' (next day)' : ''}`;

/**
 * The shift for the day has ended, plus the grace period: only then can a day with no check-in be Absent. For a
 * night shift that's the next morning (Thursday's 10 PM – 6 AM shift is over at 6:15 AM Friday). Without the time
 * now, any earlier day is over and today isn't.
 */
export const shiftOver = (input: { date: string; today: string; nowMinutes?: number; shift: { start: string; end: string }; graceMinutes: number }) => {
    if (input.date > input.today) return false;
    if (input.nowMinutes === undefined) return input.date < input.today;
    return daysBetween(input.date, input.today) * MINUTES_PER_DAY + input.nowMinutes > shiftSpan(input.shift).end + input.graceMinutes;
};

/**
 * Day status:
 * Not employed → blank ("none"). On leave → On leave. Holiday / weekly off → Holiday / Weekly off, or "Worked on
 * weekly off/holiday" if checked in. No check-in → not tracked (attendance off) = blank; Absent once the shift end +
 * grace has passed (a night shift: next morning; not on ESS: "Not on ESS"); before that "Yet to check in" (today and
 * earlier) or upcoming. Checked in: Late if after shift start + grace (first-half leave moves the start to
 * mid-shift). Still open on an earlier day that isn't the current session → Missing check-out (0 hours). Checked
 * out: Half day if hours worked are under the limit (not with half-day leave); Left early if out before the shift
 * end (mid-shift with second-half leave) by more than the early grace; Late wins over Left early ("Late · left
 * early").
 */
export const deriveDay = (input: DayInput): DerivedDay => {
    const { date, today, settings } = input;
    const off = input.holidayName ? 'holiday' : isWeeklyOff(date, settings) && 'weekly-off';
    const open = Boolean(input.checkIn && !input.checkOut);
    const inDays = input.inDays ?? 0;
    const nowAbs = input.nowMinutes === undefined || date > today ? undefined : daysBetween(date, today) * MINUTES_PER_DAY + input.nowMinutes;
    const breaks = input.checkIn ? input.breaks ?? [] : [];
    const span = shiftSpan(settings.shift);
    const base = {
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        outDays: input.checkOut ? input.outDays ?? 0 : 0,
        open,
        carried: open && date < today,
        isOffDay: !!off,
        breaks,
        breakMinutes: breakMinutesOf(breaks, open && date === today ? input.nowMinutes : undefined),
        onBreak: open && Boolean(runningBreak(breaks)),
        earlyMinutes: 0,
    };
    const inAbs = input.checkIn ? toMinutes(input.checkIn) + inDays * MINUTES_PER_DAY : 0;
    const outAbs = input.checkOut ? checkOutMinutes(input.checkOut, input.outDays ?? 0) : 0;
    let atWork = 0;
    if (input.checkIn && input.checkOut) atWork = Math.max(0, outAbs - inAbs);
    else if (input.checkIn && !input.missing && nowAbs !== undefined) atWork = Math.max(0, nowAbs - inAbs);

    if (input.employed === false) return { ...base, status: 'none', minutesAtWork: 0, lateMinutes: 0, label: '' };
    if (input.leaveName && !input.checkIn) {
        return { ...base, status: 'on-leave', minutesAtWork: 0, lateMinutes: 0, label: input.leaveName };
    }
    // PROTOTYPE-SETUP (Leave module, update): approved full-day leave stays the day's status even with a check-in (no
    // late mark) until the leave is cancelled or changed — then the check-in counts as a worked day.
    if (input.leaveName && !input.halfLeave) {
        return { ...base, status: 'on-leave', minutesAtWork: atWork, lateMinutes: 0, label: `${input.leaveName} · checked in` };
    }
    const over = shiftOver({ date, today, nowMinutes: input.nowMinutes, shift: settings.shift, graceMinutes: settings.graceMinutes });
    const tracked = input.tracked !== false;
    const ess = input.essActive !== false;
    // PROTOTYPE-SETUP (Final batch, Slice 1): half-day leave — the other half is a working half: the late mark moves
    // to mid-shift for first-half leave, the early mark to mid-shift for second-half leave, there's no "half day"
    // status, and no check-in once the shift is over is "Absent (other half)".
    const half = !off && input.halfLeave ? input.halfLeave : null;
    if (!off && !input.checkIn) {
        const halfExtra = half ? { halfLeave: half } : {};
        const halfLabel = half ? halfLeaveText(half) : '';
        if (!tracked) return { ...base, status: half ? 'on-leave' : 'none', minutesAtWork: 0, lateMinutes: 0, label: halfLabel, ...halfExtra };
        if (over && !ess) return { ...base, status: half ? 'on-leave' : 'not-on-ess', minutesAtWork: 0, lateMinutes: 0, label: halfLabel || 'Not on ESS', ...halfExtra };
        if (over) return { ...base, status: 'absent', minutesAtWork: 0, lateMinutes: 0, ...(half ? { label: `${halfLabel} · Absent (other half)` } : {}), ...halfExtra };
        const status: DayStatus = date > today ? 'upcoming' : 'not-checked-in';
        return { ...base, status, minutesAtWork: 0, lateMinutes: 0, ...(half ? { label: halfLabel } : {}), ...halfExtra };
    }
    if (off) {
        const label = off === 'holiday' ? input.holidayName : 'Weekly off';
        if (input.checkIn) {
            const status: DayStatus = input.missing ? 'missing-check-out' : 'worked-off-day';
            return { ...base, status, minutesAtWork: input.missing ? 0 : atWork, lateMinutes: 0, label: `Worked on ${off === 'holiday' ? 'holiday' : 'weekly off'}` };
        }
        return { ...base, status: off, minutesAtWork: 0, lateMinutes: 0, label };
    }
    const startAt = half === 'FIRST' ? midShiftMinutes(settings.shift) : span.start;
    const lateBy = inAbs - startAt;
    const lateMinutes = lateBy > settings.graceMinutes ? lateBy : 0;
    const halfExtra = half ? { halfLeave: half, label: halfLeaveText(half) } : {};
    if (open) {
        if (input.missing) return { ...base, status: 'missing-check-out', minutesAtWork: 0, lateMinutes, label: 'Missing check-out', ...(half ? { halfLeave: half } : {}) };
        return { ...base, status: lateMinutes ? 'late' : 'present', minutesAtWork: atWork, lateMinutes, ...halfExtra };
    }
    if (!half && atWork < settings.halfDayThresholdMinutes) return { ...base, status: 'half-day', minutesAtWork: atWork, lateMinutes };
    const endAt = half === 'SECOND' ? midShiftMinutes(settings.shift) : span.end;
    const earlyBy = endAt - outAbs;
    const earlyMinutes = earlyBy > (input.earlyGraceMinutes ?? 15) ? earlyBy : 0;
    if (lateMinutes) return { ...base, earlyMinutes, status: 'late', minutesAtWork: atWork, lateMinutes, ...halfExtra, ...(earlyMinutes && !half ? { label: 'Late · left early' } : {}) };
    if (earlyMinutes) return { ...base, earlyMinutes, status: 'left-early', minutesAtWork: atWork, lateMinutes: 0, ...halfExtra };
    return { ...base, status: 'present', minutesAtWork: atWork, lateMinutes: 0, ...halfExtra };
};

// ---- overtime -----------------------------------------------------------------------------------------------

/**
 * Overtime = time beyond the standard day, whatever time someone checked in.
 * attendance / both: hours worked (check-in → check-out, breaks and overnight hours included, all on the check-in
 * day) − shift length (the shift includes the break). Nothing while still checked in (HR rules, Slice 1).
 * timesheet: hours logged − shift length (the timesheet target is the full shift, no break deduction — HR rules,
 * Slice 5).
 * Weekly offs and holidays: all time worked counts.
 * 'none' mode: no overtime (Overview v4, Slice 5).
 */
export const overtimeMinutes = (input: {
    mode: AtsMode;
    settings: Pick<AtsSettings, 'shift' | 'breakMinutes'>;
    isOffDay: boolean;
    checkIn: string | null;
    checkOut: string | null;
    outDays?: number;
    loggedMinutes: number;
}) => {
    if (!hasTracking(input.mode)) return 0; // 'none': nothing to calculate overtime from
    if (overtimeBasisFor(input.mode) === 'timesheet') {
        return input.isOffDay
            ? input.loggedMinutes
            : Math.max(0, input.loggedMinutes - shiftMinutes(input.settings));
    }
    if (!input.checkIn || !input.checkOut) return 0; // still checked in: nothing yet
    const worked = workedMinutes(input);
    return input.isOffDay ? worked : Math.max(0, worked - shiftMinutes(input.settings));
};

/**
 * PROTOTYPE-SETUP (Attendance tab, Slice 3): overtime counts (and shows) only once it reaches the HR minimum —
 * the same threshold as the suggestions. Under it, the day has no overtime.
 */
export const qualifyingOvertime = (extraMinutes: number, minimumMinutes: number) =>
    extraMinutes > 0 && extraMinutes >= minimumMinutes ? extraMinutes : 0;

/**
 * Suggest overtime only for past days, extra ≥ the HR minimum, and no request for that day yet.
 * PROTOTYPE-SETUP (HR rules, Slice 1): not while the day is still checked in, nor while an attendance correction
 * for it is waiting (the times may change). Overtime is only created when the employee submits a request.
 */
export const shouldSuggestOvertime = (input: {
    date: string;
    today: string;
    extraMinutes: number;
    minimumMinutes: number;
    hasRequest: boolean;
    open?: boolean;
    pendingCorrection?: boolean;
}) =>
    input.date < input.today &&
    !input.hasRequest &&
    !input.open &&
    !input.pendingCorrection &&
    input.extraMinutes > 0 &&
    input.extraMinutes >= input.minimumMinutes;

/** worked: date today or earlier. planned: today or later, with the work described. */
export const validateOvertimeInput = (input: OvertimeInput, today: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new RuleError('Pick a valid date.', 400);
    if (!(input.minutes > 0) || input.minutes > 16 * 60) {
        throw new RuleError('Enter the extra time (more than 0, up to 16 hours).', 400);
    }
    if (input.kind === 'worked' && input.date > today) {
        throw new RuleError('Worked overtime can only be for today or earlier — use Plan overtime for a future date.', 400);
    }
    if (input.kind === 'planned') {
        if (input.date < today) {
            throw new RuleError('Planned overtime must be for today or later — use Request overtime for a past day.', 400);
        }
        if (!input.description?.trim()) throw new RuleError('Describe the work you plan to do.', 400);
    }
};

// ---- timesheet entries ----------------------------------------------------------------------------------
// PROTOTYPE-SETUP (ESS Service 1, V2): entries are timed (start + end) or hours-only (start = end = null, mins
// as entered). Hours-only entries count in every total but never overlap, never fall "outside check-in" and
// aren't drawn on a time bar.

/** A timed entry has both times. */
export const isTimed = <E extends Pick<TimesheetEntry, 'start' | 'end'>>(e: E): e is E & { start: string; end: string } =>
    Boolean(e.start && e.end);

type TimedFields = Pick<TimesheetEntry, 'start' | 'end' | 'startNext' | 'endNext'>;

/**
 * PROTOTYPE-SETUP (HR rules, Slice 1): entries can cross midnight. Times as minutes from the day's midnight —
 * past 1440 for a next-day time (startNext / endNext).
 */
export const entryStartMinutes = (e: TimedFields) => toMinutes(e.start ?? '00:00') + (e.startNext ? MINUTES_PER_DAY : 0);
export const entryEndMinutes = (e: TimedFields) => toMinutes(e.end ?? '00:00') + (e.endNext ? MINUTES_PER_DAY : 0);

/** "10:00 PM – 2:00 AM (next day)" / "No set time" */
export const entryTimeText = (e: TimedFields) =>
    isTimed(e) ? `${displayTime(e.start)} – ${displayTime(e.end)}${e.endNext ? ' (next day)' : ''}` : 'No set time';

/** Minutes of an entry: end − start when timed, otherwise the minutes entered. */
export const entryMins = (e: Pick<TimesheetEntry, 'start' | 'end' | 'startNext' | 'endNext' | 'mins'>) =>
    isTimed(e) ? Math.max(0, entryEndMinutes(e) - entryStartMinutes(e)) : Math.max(0, Math.round(e.mins ?? 0));

/** @deprecated alias kept for existing callers — use entryMins. */
export const entryMinutes = entryMins;

export const loggedMinutesOn = (entries: TimesheetEntry[], date: string) =>
    entries.filter(e => e.date === date).reduce((s, e) => s + entryMins(e), 0);

/** By date, then timed entries by start (next-day starts last), then hours-only entries (in their original order). */
export const sortEntries = <E extends Pick<TimesheetEntry, 'date' | 'start' | 'end' | 'startNext' | 'endNext'>>(list: E[]) =>
    list
        .map((e, i) => ({ e, i }))
        .sort((a, b) => {
            if (a.e.date !== b.e.date) return a.e.date.localeCompare(b.e.date);
            const ta = isTimed(a.e);
            const tb = isTimed(b.e);
            if (ta && tb) return entryStartMinutes(a.e) - entryStartMinutes(b.e) || a.i - b.i;
            if (ta !== tb) return ta ? -1 : 1;
            return a.i - b.i;
        })
        .map(x => x.e);

/** Two timed entries on the same day that share time (next-day times included). Hours-only entries never overlap. */
export const entriesOverlap = (
    a: Pick<TimesheetEntry, 'date' | 'start' | 'end' | 'startNext' | 'endNext'>,
    b: Pick<TimesheetEntry, 'date' | 'start' | 'end' | 'startNext' | 'endNext'>
) =>
    a.date === b.date &&
    isTimed(a) &&
    isTimed(b) &&
    entryStartMinutes(a) < entryEndMinutes(b) &&
    entryStartMinutes(b) < entryEndMinutes(a);

export const findOverlap = <E extends TimesheetEntry>(
    entries: E[],
    candidate: Pick<TimesheetEntry, 'date' | 'start' | 'end' | 'startNext' | 'endNext'> & { id?: string }
) => entries.find(e => e.id !== candidate.id && entriesOverlap(e, candidate));

/**
 * PROTOTYPE-SETUP (Leave & team, Slice 1): rows the employee doesn't log — recorded breaks ("break:<index>") and
 * leave / public-holiday rows ("leave:<index>"). They're read-only, and entries can't overlap them.
 */
export const isDerivedRow = (id: string) => id.startsWith('break:') || id.startsWith('leave:');

/**
 * PROTOTYPE-SETUP (Leave & team, Slice 1): the day's leave / public-holiday rows, for the working shift.
 *   full-day approved leave (a working day) ... shift start → shift end, "Leave", "{Type} leave"
 *   half-day leave ............................ first half: start → mid-shift; second half: mid-shift → end
 *   weekday public holiday, no check-in ....... shift start → shift end, "Public holiday", the holiday's name
 * Weekly offs get nothing; a holiday someone checked in on is a worked day (they log real hours — overtime as before).
 */
export const leaveRowsFor = (input: {
    date: string;
    shift: { start: string; end: string };
    weeklyOff: boolean;
    holidayName?: string;
    /** Approved leave on the date: "Casual leave", and the half for half-day leave. */
    leave?: { label: string; half?: 'FIRST' | 'SECOND' | null } | null;
    checkedIn: boolean;
}): TimesheetLeaveRow[] => {
    if (input.weeklyOff) return [];
    const ss = toMinutes(input.shift.start);
    const se = toMinutes(input.shift.end);
    const mid = midShiftMinutes(input.shift);
    const row = (kind: TimesheetLeaveRow['kind'], a: number, b: number, description: string, half?: 'FIRST' | 'SECOND'): TimesheetLeaveRow[] => [
        {
            id: 'leave:0',
            kind,
            tag: kind === 'LEAVE' ? 'Leave' : 'Public holiday',
            start: clockOf(a),
            end: clockOf(b),
            startMinutes: a,
            endMinutes: b,
            minutes: b - a,
            description,
            ...(half ? { half } : {}),
        },
    ];
    const { leave } = input;
    if (input.holidayName) return input.checkedIn ? [] : row('HOLIDAY', ss, se, input.holidayName);
    if (leave && !leave.half) return row('LEAVE', ss, se, leave.label);
    if (leave?.half === 'FIRST') return row('LEAVE', ss, mid, `${leave.label} (first half)`, 'FIRST');
    if (leave?.half === 'SECOND') return row('LEAVE', mid, se, `${leave.label} (second half)`, 'SECOND');
    return [];
};

/** Leave rows as entry-like rows (overlap checks), like breaksAsEntries. */
export const leaveRowsAsEntries = (date: string, rows: TimesheetLeaveRow[] | undefined): TimesheetEntry[] =>
    (rows ?? []).map(r => ({ id: r.id, date, start: r.start, end: r.end, mins: r.minutes, description: r.description }));

/** Recorded breaks as entry-like rows, so entries can be checked against them (ids "break:<index>"). */
export const breaksAsEntries = (date: string, breaks: AttendanceBreak[] | undefined, nowMinutes?: number): TimesheetEntry[] =>
    (breaks ?? []).flatMap((b, i) => {
        const end = b.end ?? (nowMinutes === undefined ? null : clockOf(Math.max(toMinutes(b.start), nowMinutes)));
        if (!end) return [];
        return [{ id: `break:${i}`, date, start: b.start, end, mins: Math.max(0, toMinutes(end) - toMinutes(b.start)), description: b.description || 'Break' }];
    });

/**
 * Reads an hours value: "1:30", "1.5", "1,5", "1h 30m", "1h", "90m", "2". Returns minutes, or null when it
 * can't be read. (Zero comes back as 0 — validateEntry rejects it with its own message.)
 */
export const parseHours = (text: string | null | undefined): number | null => {
    const t = (text ?? '').trim().toLowerCase();
    if (!t) return null;
    const colon = /^(\d{1,2}):([0-5]\d)$/.exec(t);
    if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
    const decimal = /^(\d{1,2}(?:[.,]\d{1,2})?)\s*h?$/.exec(t);
    if (decimal) return Math.round(Number(decimal[1].replace(',', '.')) * 60);
    const hm = /^(?:(\d{1,2})\s*h(?:rs?|ours?)?)?\s*(?:(\d{1,4})\s*m(?:ins?)?)?$/.exec(t);
    if (hm && (hm[1] || hm[2])) return Number(hm[1] ?? 0) * 60 + Number(hm[2] ?? 0);
    return null;
};

/** 90 → "1:30" (the form's Hours field). */
export const formatHoursInput = (mins: number) => `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;

export const MAX_DAY_MINUTES = 24 * 60;
const HHMM_RE = /^\d{2}:\d{2}$/;

// ---- task-entry fields (PROTOTYPE-SETUP: Timesheet filing) -------------------------------------------------

/** Start and end times are asked for (Patterns A and C): the duration is calculated from them. */
export const usesTimes = (f: Pick<TimesheetFields, 'startTime' | 'endTime'>) => f.startTime && f.endTime;

export const FILING_FIELD_MESSAGES = {
    pair: 'Start time and end time work as a pair. Turn both on or both off.',
    none: 'Turn on start and end times, or duration, so employees can record how long they worked.',
} as const;

/** Why a field combination can't work, or null. Start and end go together; some way of recording time is on. */
export const filingFieldsError = (f: TimesheetFields) => {
    if (f.startTime !== f.endTime) return FILING_FIELD_MESSAGES.pair;
    if (!f.startTime && !f.duration) return FILING_FIELD_MESSAGES.none;
    return null;
};

/** "pay-101 " → "PAY-101" */
export const normaliseProjectCode = (v: string | null | undefined) => (v ?? '').trim().toUpperCase();

/** Up to 20 letters, numbers, dots, dashes or slashes, starting with a letter or number. */
export const PROJECT_CODE_RE = /^[A-Z0-9][A-Z0-9._/-]{0,19}$/;

// ---- where the work was done (PROTOTYPE-SETUP: Final batch, Slice 1) --------------------------------------

export const LOCATION_LABEL: Record<WorkLocation, string> = { OFFICE: 'Office', HOME: 'Home', CLIENT: 'Client site' };

/** "Office", "Home", "Client: Brightline" (the entry row chip). */
export const locationChip = (location: WorkLocation | undefined, client?: string) =>
    location === 'CLIENT' ? `Client: ${client ?? ''}`.trim() : LOCATION_LABEL[location ?? 'OFFICE'];

/** "Client site (Brightline)" (the attendance trail). */
export const locationText = (location: WorkLocation, client?: string) =>
    location === 'CLIENT' && client ? `Client site (${client})` : LOCATION_LABEL[location];

/** An entry's location (default Office); a client site needs the client's name (up to 60 characters). */
export const whereOf = (input: { location?: WorkLocation | null; client?: string | null }): { location: WorkLocation; client?: string } => {
    const location: WorkLocation = input.location === 'HOME' || input.location === 'CLIENT' ? input.location : 'OFFICE';
    if (location !== 'CLIENT') return { location };
    const client = (input.client ?? '').trim().slice(0, 60);
    if (!client) throw new RuleError(ENTRY_MESSAGES.client, 400);
    return { location, client };
};

// ---- where they work from (Attendance only mode; PROTOTYPE-SETUP: Final batch, Slice 2) -------------------

/** Adds "working from … since {at}" unless it's where they already are. */
export const addLocationStamp = (trail: LocationStamp[], stamp: LocationStamp): LocationStamp[] => {
    const last = trail[trail.length - 1];
    if (last && last.location === stamp.location && (last.client ?? '') === (stamp.client ?? '')) return trail;
    return [...trail, stamp];
};

/** The day's timeline: the stored one, or Office from check-in (the default) when nothing was set. */
export const dayLocations = (stored: LocationStamp[] | undefined, checkIn: string | null): LocationStamp[] => {
    if (stored?.length) return stored;
    return checkIn ? [{ at: checkIn, location: 'OFFICE' }] : [];
};

/** "Office 9:30 AM → Client site (Brightline) 2:00 PM" */
export const locationTrailText = (trail: LocationStamp[]) => trail.map(x => `${locationText(x.location, x.client)} ${displayTime(x.at)}`).join(' → ');

/** "Office from 9:30 AM, Client site (Brightline) from 2:00 PM" (day details) */
export const locationDetailText = (trail: LocationStamp[]) => trail.map(x => `${locationText(x.location, x.client)} from ${displayTime(x.at)}`).join(', ');

/** "Working from Client site (Brightline) from 2:00 PM" (the toast) */
export const workingFromText = (w: { location: WorkLocation; client?: string }, at?: string | null) =>
    `Working from ${LOCATION_LABEL[w.location]}${w.location === 'CLIENT' && w.client ? ` (${w.client})` : ''}${at ? ` from ${displayTime(at)}` : ''}`;

/**
 * Validation messages — the prototype's wording (docs/prototypes/attendance-timesheet.html), plus `missing`
 * (nothing entered at all). PROTOTYPE-SETUP (HR rules, Slice 1): an end earlier than the start is the next morning
 * (no more "split it across two days"); the same start and end is an error.
 */
export const ENTRY_MESSAGES = {
    date: 'Pick a valid date.',
    time: 'Enter times as HH:mm.',
    endWithoutStart: 'Add a start time too, or clear the end time.',
    sameStartEnd: 'Start and end can’t be the same time.',
    startWithoutEnd: 'Add an end time or the hours.',
    unreadableHours: 'Write hours like 1:30, 1.5 or 1h 30m.',
    zeroHours: 'Add the hours worked, or a start and end time.',
    missing: 'Enter a start and end time, or just the hours.',
    over24: 'One entry can’t be more than 24 hours.',
    pastNextDay: 'An entry has to end by the next day.',
    description: 'Describe what you worked on.',
    dayOver24: 'That takes the day over 24 hours.',
    // PROTOTYPE-SETUP (Timesheet filing): per the company's fields.
    needTimes: 'Enter a start and end time.',
    needDuration: 'Enter how long you worked, e.g. 1:30 or 1h 30m.',
    projectCode: 'Pick a project code.',
    // PROTOTYPE-SETUP (Final batch, Slice 1): where the work was done.
    client: 'Add the client’s name for a client-site entry.',
    projectCodeFormat: 'Use a project code of up to 20 letters, numbers, dots, dashes or slashes.',
} as const;

/** "Overlaps with 9:00 AM – 12:00 PM (Code review)." / "Overlaps with 1:00 PM – 2:00 PM (break)." */
export const overlapMessage = (clash: Pick<TimesheetEntry, 'id' | 'start' | 'end' | 'startNext' | 'endNext' | 'description'>) =>
    `Overlaps with ${entryTimeText(clash)} (${clash.id.startsWith('break:') ? 'break' : clash.description}).`;
// PROTOTYPE-SETUP (Leave & team, Slice 1): a leave / holiday row reads "(Casual leave)" / "(Gandhi Jayanti)".

/**
 * Validates and normalises an entry, checking in the prototype's order. Start + end → mins = end − start (the
 * hours field is ignored); start + hours → end = start + hours; hours alone → hours-only.
 * PROTOTYPE-SETUP (HR rules, Slice 1): times are minutes from the day's midnight; `startNext` puts the start after
 * midnight, and an end earlier than (or equal to, with a next-day flag) the start is the next day. The result carries
 * startNext / endNext when true.
 * Order: end without start · same start and end · start without end or hours · unreadable hours · zero hours ·
 * over 24h · past the next day · description · project code · day over 24h · overlap with a break.
 * `others` = the day's (or week's) entries and breaks; the edited entry itself is skipped by id. `hoursText` is
 * what the user typed in Hours (or pass `mins`).
 * PROTOTYPE-SETUP (Timesheet filing): with the company's `fields`, start and end are required when times are on
 * (any typed hours are ignored — the duration comes from the times), and only a duration is taken when they are off
 * (no timestamps are invented). A project code is required when project codes are on, and kept otherwise. Overlapping
 * task entries are allowed (the employee is warned — see findOverlaps); overlapping a recorded break is not.
 */
export const validateEntry = (
    input: {
        date: string;
        start?: string | null;
        end?: string | null;
        startNext?: boolean;
        endNext?: boolean;
        mins?: number | null;
        hoursText?: string;
        description: string;
        projectCode?: string | null;
        location?: WorkLocation | null;
        client?: string | null;
        id?: string;
    },
    others: TimesheetEntry[],
    fields?: TimesheetFields,
    /** PROTOTYPE-SETUP (Timesheet module): overlap: false = "Overlapping times" off — a task can't overlap another. */
    opts: { overlap?: boolean } = {}
): Omit<TimesheetEntry, 'id'> => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '')) throw new RuleError(ENTRY_MESSAGES.date, 400);
    const timesOff = Boolean(fields && !usesTimes(fields));
    const start = timesOff ? null : input.start || null;
    const typedEnd = timesOff ? null : input.end || null;
    if ((start && !HHMM_RE.test(start)) || (typedEnd && !HHMM_RE.test(typedEnd))) {
        throw new RuleError(ENTRY_MESSAGES.time, 400);
    }
    if (typedEnd && !start) throw new RuleError(ENTRY_MESSAGES.endWithoutStart, 400);
    if (fields && usesTimes(fields) && (!start || !typedEnd)) throw new RuleError(ENTRY_MESSAGES.needTimes, 400);
    if (timesOff && !input.hoursText?.trim() && input.mins == null) throw new RuleError(ENTRY_MESSAGES.needDuration, 400);
    const from = start ? toMinutes(start) + (input.startNext ? MINUTES_PER_DAY : 0) : 0;
    let to = 0;
    if (start && typedEnd) {
        if (typedEnd === start && Boolean(input.endNext) === Boolean(input.startNext)) throw new RuleError(ENTRY_MESSAGES.sameStartEnd, 400);
        to = toMinutes(typedEnd) + (input.endNext ? MINUTES_PER_DAY : 0);
        if (to <= from) to += MINUTES_PER_DAY; // an end earlier than the start is the next morning
    }

    const text = input.hoursText?.trim() ?? '';
    let hours: number | null = input.mins ?? null;
    if (text) hours = parseHours(text);
    const timed = Boolean(start && typedEnd);
    if (!timed) {
        if (start && !text && input.mins == null) throw new RuleError(ENTRY_MESSAGES.startWithoutEnd, 400);
        if (text && hours === null) throw new RuleError(ENTRY_MESSAGES.unreadableHours, 400);
        if (!start && !text && input.mins == null) throw new RuleError(ENTRY_MESSAGES.missing, 400);
    }
    const minutes = timed ? to - from : (hours ?? 0);
    if (!Number.isFinite(minutes) || minutes <= 0) throw new RuleError(ENTRY_MESSAGES.zeroHours, 400);
    if (minutes > MAX_DAY_MINUTES) throw new RuleError(ENTRY_MESSAGES.over24, 400);
    if (start && from + minutes > 2 * MINUTES_PER_DAY) throw new RuleError(ENTRY_MESSAGES.pastNextDay, 400);
    const description = input.description?.trim() ?? '';
    if (!description) throw new RuleError(ENTRY_MESSAGES.description, 400);
    const code = normaliseProjectCode(input.projectCode);
    if (fields?.projectCode && !code) throw new RuleError(ENTRY_MESSAGES.projectCode, 400);
    if (fields?.projectCode && !PROJECT_CODE_RE.test(code)) throw new RuleError(ENTRY_MESSAGES.projectCodeFormat, 400);
    // Project codes off: a code already on the entry is kept (not shown, not required).
    const projectCode = { ...(code && PROJECT_CODE_RE.test(code) ? { projectCode: code } : {}), ...whereOf(input) };

    const sameDay = others.filter(o => o.date === input.date && o.id !== input.id);
    if (sameDay.reduce((sum, o) => sum + entryMins(o), 0) + minutes > MAX_DAY_MINUTES) {
        throw new RuleError(ENTRY_MESSAGES.dayOver24, 400);
    }
    if (!start) return { date: input.date, start: null, end: null, mins: Math.round(minutes), description, ...projectCode };
    const endAbs = from + minutes;
    const flags = {
        ...(from >= MINUTES_PER_DAY ? { startNext: true } : {}),
        ...(endAbs >= MINUTES_PER_DAY ? { endNext: true } : {}),
    };
    const candidate = { id: input.id, date: input.date, start, end: clockOf(endAbs), ...flags };
    // PROTOTYPE-SETUP (Leave & team, Slice 1): leave / public-holiday rows block overlaps too.
    const breakClash = findOverlap(sameDay.filter(o => isDerivedRow(o.id)), candidate);
    if (breakClash && isTimed(breakClash)) throw new RuleError(overlapMessage(breakClash));
    if (opts.overlap === false) {
        const clash = findOverlap(sameDay.filter(o => !isDerivedRow(o.id) && isTimed(o)), candidate);
        if (clash) throw new RuleError(overlapMessage(clash), 400);
    }
    return { date: input.date, start, end: clockOf(endAbs), ...flags, mins: Math.round(minutes), description, ...projectCode };
};

// ---- expected hours -----------------------------------------------------------------------------------

/**
 * The day's timesheet target — the single rule behind totals, unlogged hours, the team grid and payroll.
 * PROTOTYPE-SETUP (HR rules, Slice 1): the timesheet should cover every checked-in hour, breaks included (recorded
 * breaks count as logged). See docs/api/attendance-timesheet.md ("Expected hours").
 *   attendance-only or 'none' mode, or before the joining date ......................... 0
 *   full-day leave or a weekday public holiday, no check-in (Leave & team, Slice 1) .... the shift length
 *   timesheet-only mode, working day (half-day leave too) .............................. the shift length
 *   timesheet-only mode, weekly off / holiday ........................................... 0
 *   both mode, checked in and out ................ check-out (+ next-day hours) − check-in (worked off-days too)
 *   both mode, still checked in today ......................................... check-in → now (so far)
 *   both mode, still checked in from an earlier day .............................. 0 until checked out
 *   both mode, no check-in (past, today or future) ...................................... 0
 */
export const expectedMinutes = (input: {
    mode: AtsMode;
    settings: Pick<AtsSettings, 'shift' | 'breakMinutes'>;
    day: Pick<AttendanceDay, 'date' | 'status' | 'checkIn' | 'checkOut' | 'carried' | 'minutesAtWork'> & Partial<Pick<AttendanceDay, 'halfLeave'>>;
    today: string;
    dateOfJoin?: string;
    /** PROTOTYPE-SETUP (Leave & team, Slice 1): the day's leave / holiday rows ('full' = the whole shift). */
    prefill?: 'full' | 'half' | null;
}) => {
    const { mode, settings, day } = input;
    if (!hasTimesheets(mode)) return 0;
    if (input.dateOfJoin && day.date < input.dateOfJoin) return 0;
    // PROTOTYPE-SETUP (Leave & team, Slice 1): full-day leave or a public holiday (no check-in) = the shift, which
    // the leave / holiday row fills ("Logged 9h of 9h shift"); half-day leave = worked hours + half the shift;
    // timesheet-only mode = the shift (half-day leave included: its row fills that half).
    if (input.prefill === 'full' && !day.checkIn) return shiftMinutes(settings);
    if (day.status === 'on-leave') return 0;
    if (mode === 'timesheet') {
        if (['holiday', 'weekly-off', 'worked-off-day'].includes(day.status)) return 0;
        return shiftMinutes(settings);
    }
    if (!day.checkIn || day.carried) return 0;
    return day.minutesAtWork + (input.prefill === 'half' ? Math.round(shiftMinutes(settings) / 2) : 0);
};

/**
 * The day's timesheet window.
 * timesheet mode: the shift. both mode: check-in → check-out (next-day check-outs run past midnight: endMinutes >
 * 1440); still checked in runs until now; no check-in yet (today / future) falls back to the shift; a past day
 * without a check-in has no window. Leave, holidays and weekly offs have no window (time logged there still counts).
 */
export const dayWindow = (input: {
    mode: AtsMode;
    settings: Pick<AtsSettings, 'shift' | 'breakMinutes'>;
    day: Pick<AttendanceDay, 'date' | 'status' | 'checkIn' | 'checkOut' | 'outDays' | 'open' | 'carried' | 'minutesAtWork' | 'label'>;
    today: string;
    dateOfJoin?: string;
    prefill?: 'full' | 'half' | null;
}): DayWindow => {
    const { mode, settings, day } = input;
    const shiftLabel = `Shift ${displayTime(settings.shift.start)} – ${displayTime(settings.shift.end)}`;
    const shift = {
        start: settings.shift.start,
        end: settings.shift.end,
        startMinutes: toMinutes(settings.shift.start),
        endMinutes: toMinutes(settings.shift.end),
    };
    const expected = expectedMinutes(input);
    const offOrLeave = ['on-leave', 'holiday', 'weekly-off'].includes(day.status);

    if (!hasTimesheets(mode)) return { kind: 'none', label: 'Timesheets are off', expectedMinutes: 0 };
    if (input.dateOfJoin && day.date < input.dateOfJoin) return { kind: 'none', label: 'Before joining', expectedMinutes: 0 };
    if (mode === 'timesheet') {
        if (offOrLeave || day.status === 'worked-off-day') {
            return { kind: 'none', label: day.label ?? 'No working hours', expectedMinutes: expected };
        }
        return { kind: 'shift', ...shift, label: shiftLabel, expectedMinutes: expected };
    }
    // both
    if (day.checkIn) {
        const startMinutes = toMinutes(day.checkIn);
        if (day.checkOut) {
            const endMinutes = checkOutMinutes(day.checkOut, day.outDays);
            const label = `Checked in ${displayTime(day.checkIn)}, out ${displayTimeOn(day.checkOut, day.outDays)}`;
            return { kind: 'attendance', start: day.checkIn, end: day.checkOut, startMinutes, endMinutes, label, expectedMinutes: expected };
        }
        const endMinutes = startMinutes + day.minutesAtWork;
        const label = `Checked in ${displayTime(day.checkIn)}, still checked in`;
        return { kind: 'attendance', start: day.checkIn, end: clockOf(endMinutes), startMinutes, endMinutes, label, open: true, expectedMinutes: expected };
    }
    if (offOrLeave) return { kind: 'none', label: day.label ?? 'No working hours', expectedMinutes: expected };
    if (day.date >= input.today) {
        return { kind: 'shift', ...shift, label: `${shiftLabel} · not checked in yet`, expectedMinutes: expected };
    }
    return { kind: 'none', label: 'No check-in recorded', expectedMinutes: 0 };
};

/**
 * 'both' mode: timed entries outside check-in / check-out (next-day times included) are flagged "logged outside
 * check-in hours" — the flag offers an attendance correction pre-filled from the entries. Never overtime. Nothing
 * while the day is still checked in.
 */
export const outsideCheckInFlag = (input: {
    mode: AtsMode;
    day: Pick<AttendanceDay, 'date' | 'status' | 'checkIn' | 'checkOut' | 'outDays' | 'open'>;
    entries: TimesheetEntry[];
}): OutsideCheckInFlag | undefined => {
    if (input.mode !== 'both') return undefined;
    const dayEntries = input.entries.filter(e => e.date === input.day.date && !isDerivedRow(e.id));
    if (!dayEntries.length) return undefined;
    const { checkIn, checkOut } = input.day;
    if (['on-leave', 'holiday', 'weekly-off', 'upcoming', 'not-checked-in'].includes(input.day.status)) return undefined;
    // Only timed entries can be outside check-in hours — hours-only entries have no times.
    const timed = dayEntries.filter(isTimed);
    const earliest = timed.length ? Math.min(...timed.map(entryStartMinutes)) : null;
    const latest = timed.length ? Math.max(...timed.map(entryEndMinutes)) : null;
    const out = (m: number) => ({ checkOut: clockOf(m), outDays: Math.floor(m / MINUTES_PER_DAY) });
    if (!checkIn) {
        // A past day with time logged (timed or hours-only) but no check-in: prompt a correction, pre-filled
        // from the timed entries when there are any.
        return {
            entryIds: dayEntries.map(e => e.id),
            action: 'request-correction',
            suggested: {
                checkIn: earliest === null ? null : clockOf(earliest),
                ...(latest === null ? { checkOut: null, outDays: 0 } : out(latest)),
            },
        };
    }
    if (!checkOut || input.day.open) return undefined; // still checked in
    const inMin = toMinutes(checkIn);
    const outMin = checkOutMinutes(checkOut, input.day.outDays);
    const outside = timed.filter(e => entryStartMinutes(e) < inMin || entryEndMinutes(e) > outMin);
    if (!outside.length || earliest === null || latest === null) return undefined;
    const afterOut = latest > outMin;
    const beforeIn = earliest < inMin;
    return {
        entryIds: outside.map(e => e.id),
        action: 'request-correction',
        suggested: {
            checkIn: beforeIn ? clockOf(earliest) : checkIn,
            ...(afterOut ? out(latest) : { checkOut, outDays: input.day.outDays }),
        },
    };
};

// ---- change diff --------------------------------------------------------------------------------------------

export interface EntryDiff {
    added: TimesheetEntry[];
    removed: TimesheetEntry[];
    edited: { before: TimesheetEntry; after: TimesheetEntry }[];
}

/** Compares date, start, end, minutes, description and project code. */
const sameEntry = (a: TimesheetEntry, b: TimesheetEntry) =>
    (a.projectCode ?? '') === (b.projectCode ?? '') &&
    a.date === b.date &&
    a.start === b.start &&
    a.end === b.end &&
    Boolean(a.startNext) === Boolean(b.startNext) &&
    Boolean(a.endNext) === Boolean(b.endNext) &&
    entryMins(a) === entryMins(b) &&
    a.description === b.description;

export const diffEntries = (base: TimesheetEntry[], proposed: TimesheetEntry[]): EntryDiff => {
    const byId = new Map(base.map(e => [e.id, e]));
    const ids = new Set(proposed.map(e => e.id));
    return {
        added: proposed.filter(e => !byId.has(e.id)),
        removed: base.filter(e => !ids.has(e.id)),
        edited: proposed
            .filter(e => byId.has(e.id) && !sameEntry(byId.get(e.id)!, e))
            .map(after => ({ before: byId.get(after.id)!, after })),
    };
};

export const diffSummary = (d: EntryDiff) =>
    [
        d.added.length && `${d.added.length} added`,
        d.edited.length && `${d.edited.length} edited`,
        d.removed.length && `${d.removed.length} removed`,
    ]
        .filter(Boolean)
        .join(' · ') || 'no changes';

/** Dates a change touches (added, removed or edited entries — old and new dates). */
export const datesTouched = (d: EntryDiff) =>
    [
        ...new Set([
            ...d.added.map(e => e.date),
            ...d.removed.map(e => e.date),
            ...d.edited.flatMap(x => [x.before.date, x.after.date]),
        ]),
    ].sort();

// ---- locks (payroll processed) ----------------------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-09" → "September 2026" */
export const monthLabel = (month: string) => {
    const [y, m] = month.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
};

/** Once payroll is processed for a month, its days are read-only everywhere. */
export const isLocked = (date: string, processedMonths: string[]) => processedMonths.includes(monthOf(date));

export const lockReasonFor = (date: string) =>
    `Payroll for ${monthLabel(monthOf(date))} has been processed — this day is read-only.`;

// ---- timesheet lifecycle --------------------------------------------------------------------------------

/**
 * PROTOTYPE-SETUP (Final batch, Slice 1): entries are edited directly in every status until payroll is processed for
 * the month (an edit to a sent or approved period moves it back to Draft — see editedBack). A period whose days are
 * all locked is locked.
 */
export const editModeFor = (input: {
    approvalEnabled: boolean;
    status: TimesheetStatus;
    allDaysLocked: boolean;
    readOnly?: boolean;
}): TimesheetEditMode => {
    if (input.readOnly) return 'read-only';
    if (input.allDaysLocked) return 'locked';
    return 'direct';
};

// ---- payroll blockers ---------------------------------------------------------------------------------------

/**
 * With approval on, payroll for a month can't be processed until every week overlapping it is Approved
 * (Draft, With manager, With Payroll and Sent back all block it). Returns the blocking weeks.
 */
export const payrollBlockers = <E extends { id: number; dateOfJoin: string }>(input: {
    month: string;
    approvalEnabled: boolean;
    employees: E[];
    statusOf: (employeeId: number, weekStart: string) => TimesheetStatus;
    /**
     * PROTOTYPE-SETUP (Timesheet filing): the employee's filing periods overlapping the month (any frequency). Without
     * it, the Monday–Sunday weeks overlapping the month.
     */
    periodsOf?: (employee: E) => { weekStart: string; periodEnd: string; status: TimesheetStatus }[];
}) => {
    if (!input.approvalEnabled) return [];
    const { last } = monthBounds(input.month);
    const weeks = weeksOverlappingMonth(input.month);
    return input.employees
        .filter(e => e.dateOfJoin <= last)
        .flatMap(e =>
            (input.periodsOf
                ? input.periodsOf(e)
                : weeks.map(ws => ({ weekStart: ws, periodEnd: addDays(ws, 6), status: input.statusOf(e.id, ws) })))
                .filter(p => p.periodEnd >= e.dateOfJoin)
                .map(p => ({ employee: e, weekStart: p.weekStart, periodEnd: p.periodEnd, status: p.status }))
                .filter(x => x.status !== 'APPROVED')
        );
};

// ---- approval chain -----------------------------------------------------------------------------------------

// ---- approval routing (PROTOTYPE-SETUP: Settings, Slice 1) -------------------------------------------------------
// Per request type, settings name level 1 (the reporting manager, a team or a specific person) and level 2 (a team, a
// specific person or none). A person decides in their My team → Approvals; a team in Payroll → {service} → Requests.
// Each request records who it's waiting with at each level when it's submitted (its steps), so a later settings
// change doesn't move anything already in flight.

export const APPROVER_TEAMS: ApproverTeam[] = ['PAYROLL', 'HR', 'ADMIN', 'FINANCE'];
export const isApproverTeam = (v: string): v is ApproverTeam => (APPROVER_TEAMS as string[]).includes(v);
export const personApprover = (id: number): `person:${number}` => `person:${id}`;
/** "person:1004" → 1004; anything else → null. */
export const approverPersonId = (v: string | undefined | null) => (v && /^person:\d+$/.test(v) ? Number(v.slice(7)) : null);

/** PROTOTYPE-SETUP (Approvers): one choice, "Admin / HR" (decided in that service in Payroll). Older team values
 *  (Payroll, HR, Admin, Finance) keep routing to the Payroll queues as before and all show as "Admin / HR". */
export const ADMIN_HR = 'Admin / HR';
export const TEAM_NAME: Record<ApproverTeam, string> = { PAYROLL: ADMIN_HR, HR: ADMIN_HR, ADMIN: ADMIN_HR, FINANCE: ADMIN_HR };

/** A settings value as the approver dropdowns show it: any team → 'HR' (Admin / HR); the rest as they are. */
export const normaliseApprover = <V extends string>(v: V): V | 'HR' => (isApproverTeam(v) ? 'HR' : v);

/** Two steps with the same person (e.g. "Reporting manager" at both levels): level 2 is dropped, level 1 is final. */
export const samePerson = (a: ApprovalStep | null, b: ApprovalStep | null) =>
    Boolean(a && b && a.role === 'MANAGER' && b.role === 'MANAGER' && a.approverId !== undefined && a.approverId === b.approverId);

export interface RouteContext {
    /** The employee asking (a level 1 that is the employee themselves resolves to their manager). */
    employeeId: number;
    /** A person's name, or null if they're not an employee any more. */
    personName: (id: number) => string | null;
}

/**
 * One level's step: a team; a person (role 'MANAGER' + their id and name — a person decides, whoever they are); the
 * reporting manager; or nothing (NONE, or no manager — the CEO).
 */
export const routeStep = (
    value: Level1Approver | Level2Approver,
    level: 1 | 2,
    manager: { id: number; name: string } | null,
    ctx?: RouteContext
): ApprovalStep | null => {
    const person = (p: { id: number; name: string } | null): ApprovalStep | null => (p ? { level, role: 'MANAGER', approverId: p.id, approverName: p.name } : null);
    if (value === 'NONE') return null;
    if (value === 'MANAGER') return person(manager);
    const pid = approverPersonId(value);
    if (pid !== null) {
        if (pid === ctx?.employeeId) return person(manager);
        const name = ctx?.personName(pid) ?? null;
        return name ? person({ id: pid, name }) : person(manager);
    }
    return isApproverTeam(value) ? { level, role: value } : null;
};

/** Who a step is with: "Priya Nair" / "Admin / HR" / "Ritu Sharma (endorsement)" (PROTOTYPE-SETUP: Leave policy settings). */
export const stepName = (s: Pick<ApprovalStep, 'role' | 'approverName'> & Pick<Partial<ApprovalStep>, 'endorsement'>) =>
    s.role === 'MANAGER' ? `${s.approverName ?? 'Manager'}${s.endorsement ? ' (endorsement)' : ''}` : TEAM_NAME[s.role];

/** The step a trail is waiting on (the first undecided, non-skipped one while pending). */
export const pendingStep = (trail: ApprovalTrail) => (trail.status.startsWith('PENDING') ? trail.steps.find(s => !s.decision && !s.skipped) ?? null : null);

/**
 * The approval chain for a request (level 1, then level 2), resolved from the settings when it's submitted. The CEO
 * (no manager) skips a "Reporting manager" level 1, and the request goes straight to level 2 (or is approved).
 * PROTOTYPE-SETUP (Overview, Slice 1): a profile update has no manager step — HR only.
 * PROTOTYPE-SETUP (Settings, Slice 1): level 1 per settings.level1 (default the reporting manager); a person or a team
 * at either level. Without `ctx` (the seeds) a specific person can't be named, so it falls back to the manager.
 */
export const startTrail = (
    type: ApprovalType,
    manager: { id: number; name: string } | null,
    settings: Pick<AtsSettings, 'level2'> & Partial<Pick<AtsSettings, 'level1'>>,
    ctx?: RouteContext
): ApprovalTrail => {
    if (type === 'profile') {
        const hrOnly: ApprovalTrail['steps'] = [{ level: 2, role: 'HR' }];
        return { type, status: nextStatus(hrOnly), steps: hrOnly };
    }
    const l1 = routeStep(settings.level1?.[type] ?? 'MANAGER', 1, manager, ctx);
    const r2 = routeStep(settings.level2[type], 2, manager, ctx);
    // PROTOTYPE-SETUP (Approvers): the same person at both levels (e.g. Reporting manager → Reporting manager) approves once.
    const l2 = samePerson(l1, r2) ? null : r2;
    const steps: ApprovalTrail['steps'] = [l1 ?? { level: 1, role: 'MANAGER', skipped: true }];
    if (l2) steps.push(l2);
    return { type, status: nextStatus(steps), steps };
};

/** "Arjun Mehta (manager), then HR team" / "Payroll team" / "HR team" (no manager) — who a new request goes to. */
export const approvalPathText = (trail: ApprovalTrail, managerId: number | null) => {
    const [first, ...others] = trail.steps;
    if (first.level === 2) return stepName(first); // HR only (profile updates)
    const one = first.skipped ? null : `${stepName(first)}${first.role === 'MANAGER' && first.approverId === managerId ? ' (manager)' : ''}`;
    // PROTOTYPE-SETUP (Leave policy settings): an endorsement step sits between the two levels.
    const rest = others.map(stepName).join(', then ');
    if (!one) return rest || 'Approved automatically';
    return rest ? `${one}, then ${rest}` : one;
};

/** "Approval: Arjun Mehta (manager), then HR team." — the line on the employee's forms. */
export const approvalLineFor = (trail: ApprovalTrail, managerId: number | null) => `Approval: ${approvalPathText(trail, managerId)}.`;

/** The first undecided, non-skipped step decides the status. */
export function nextStatus(steps: ApprovalTrail['steps']): ApprovalStatus {
    // PROTOTYPE-SETUP (My team, Slice 1): an update was asked for — it's back with the employee.
    if (steps.some(s => s.decision === 'UPDATE_REQUESTED')) return 'UPDATE_REQUESTED';
    if (steps.some(s => s.decision === 'REJECTED')) return 'REJECTED';
    const pending = steps.find(s => !s.decision && !s.skipped);
    if (!pending) return 'APPROVED';
    if (pending.role === 'MANAGER') return 'PENDING_MANAGER';
    if (pending.role === 'PAYROLL') return 'PENDING_PAYROLL';
    if (pending.role === 'ADMIN') return 'PENDING_ADMIN';
    return pending.role === 'HR' ? 'PENDING_HR' : 'PENDING_FINANCE';
}

/** The role a trail is waiting for, if any. */
export const awaiting = (trail: ApprovalTrail): ApproverRole | null => {
    if (trail.status === 'PENDING_MANAGER') return 'MANAGER';
    if (trail.status === 'PENDING_HR') return 'HR';
    if (trail.status === 'PENDING_FINANCE') return 'FINANCE';
    if (trail.status === 'PENDING_PAYROLL') return 'PAYROLL';
    if (trail.status === 'PENDING_ADMIN') return 'ADMIN';
    return null;
};

export const UPDATE_MESSAGES = {
    comment: 'Add a short note so the employee knows what to update.',
    notAsked: 'Nothing was asked to be updated on this request — refresh the page.',
} as const;

const ROLE_TEAM: Record<ApproverRole, string> = { MANAGER: 'Your manager', HR: ADMIN_HR, FINANCE: ADMIN_HR, PAYROLL: ADMIN_HR, ADMIN: ADMIN_HR };

/**
 * Decide at the pending level. Rejecting needs a comment. PROTOTYPE-SETUP (My team, Slice 1): "Ask for update"
 * (UPDATE_REQUESTED) needs one too, and always goes straight back to the employee — whichever level asked.
 * `by` names the approver in the request's history (default: the manager's name, or the team).
 */
export const decide = (
    trail: ApprovalTrail,
    actingAs: ApproverRole,
    decision: 'APPROVED' | 'REJECTED' | 'UPDATE_REQUESTED',
    comment: string | undefined,
    at: string,
    by?: string,
    /** PROTOTYPE-SETUP (Settings, Slice 1): who is deciding, when a person decides — it must be the one it's waiting with. */
    actorId?: number
): ApprovalTrail => {
    if (awaiting(trail) !== actingAs) {
        throw new RuleError('This request is no longer waiting for your decision — refresh the list.');
    }
    if (actingAs === 'MANAGER' && actorId !== undefined && pendingStep(trail)?.approverId !== actorId) {
        throw new RuleError('This request is no longer waiting for your decision — refresh the list.');
    }
    const note = comment?.trim();
    if (decision === 'REJECTED' && !note) throw new RuleError('Add a comment explaining why.', 400);
    if (decision === 'UPDATE_REQUESTED' && !note) throw new RuleError(UPDATE_MESSAGES.comment, 400);
    let applied: ApprovalStep | null = null;
    const steps = trail.steps.map(s => {
        if (applied || s.decision || s.skipped) return s;
        applied = { ...s, decision, at, ...(note ? { comment: note } : {}) };
        return applied;
    });
    const step = applied as ApprovalStep | null;
    const who = by ?? step?.approverName ?? ROLE_TEAM[actingAs];
    const next: ApprovalTrail = { ...trail, status: nextStatus(steps), steps };
    if (decision === 'UPDATE_REQUESTED' && step) next.updateRequest = { level: step.level, role: step.role, by: who, comment: note!, at };
    return next;
};

/**
 * PROTOTYPE-SETUP (My team, Slice 1): the employee updated the request and sent it again. This round's decisions move
 * to the history with "Updated and resubmitted", and it starts again at level 1 (the manager) — or level 2 when
 * there's no manager.
 */
export const resubmitTrail = (trail: ApprovalTrail, at: string, by: string): ApprovalTrail => {
    if (trail.status !== 'UPDATE_REQUESTED') throw new RuleError(UPDATE_MESSAGES.notAsked);
    return restartRound(trail, at, by, 'Updated and resubmitted');
};

/**
 * PROTOTYPE-SETUP (Leave module): the employee edited a request that is still open (pending at either level, or sent
 * back). It is saved in place and starts again at level 1: this round's decisions move to the history with "Edited and
 * resubmitted" (or "Updated and resubmitted" when an update was asked for).
 */
export const restartTrail = (trail: ApprovalTrail, at: string, by: string): ApprovalTrail => {
    if (trail.status === 'UPDATE_REQUESTED') return resubmitTrail(trail, at, by);
    if (!trail.status.startsWith('PENDING')) throw new RuleError('Only an open request can be edited.');
    return restartRound(trail, at, by, 'Edited and resubmitted');
};

const restartRound = (trail: ApprovalTrail, at: string, by: string, action: 'Updated and resubmitted' | 'Edited and resubmitted'): ApprovalTrail => {
    const decided: TrailEvent[] = trail.steps
        .filter(s => s.decision)
        .map(s => ({
            level: s.level,
            role: s.role,
            by: s.role === 'MANAGER' ? s.approverName ?? 'Manager' : ROLE_TEAM[s.role],
            action: ({ APPROVED: 'Approved', REJECTED: 'Rejected', UPDATE_REQUESTED: 'Update requested' } as const)[s.decision!],
            ...(s.comment ? { comment: s.comment } : {}),
            at: s.at ?? at,
        }));
    const steps = trail.steps.map(({ decision: _d, comment: _c, at: _a, ...s }) => s);
    const next: ApprovalTrail = {
        ...trail,
        status: nextStatus(steps),
        steps,
        history: [...(trail.history ?? []), ...decided, { level: 0, by, action, at }],
    };
    delete next.updateRequest;
    return next;
};

/** PROTOTYPE-SETUP (My team, Slice 1): level 2 sees a request only once level 1 has approved it (or was skipped). */
export const reachedLevel2 = (trail: ApprovalTrail) => {
    const first = trail.steps[0];
    if (!first || first.level === 2) return true; // HR-only (profile updates)
    // PROTOTYPE-SETUP (Leave policy settings): and the endorsement step (a second level-1 step) too.
    return trail.steps.filter(s => s.level === 1).every(s => Boolean(s.skipped || s.decision === 'APPROVED'));
};

export const cancelTrail = (trail: ApprovalTrail): ApprovalTrail => {
    // PROTOTYPE-SETUP (My team, Slice 1): one sent back for an update can be withdrawn too.
    if (!awaiting(trail) && trail.status !== 'UPDATE_REQUESTED') throw new RuleError('Only pending requests can be cancelled.');
    return { ...trail, status: 'CANCELLED' };
};

export const requestState = (trail: ApprovalTrail) => {
    if (trail.status === 'APPROVED') return 'approved' as const;
    if (trail.status === 'REJECTED') return 'rejected' as const;
    if (trail.status === 'CANCELLED') return 'cancelled' as const;
    if (trail.status === 'UPDATE_REQUESTED') return 'update_requested' as const;
    return 'pending' as const;
};

/**
 * "With Arjun Mehta", "With Admin / HR", "Approved", "Rejected", "Cancelled".
 * PROTOTYPE-SETUP (Settings, Slice 1): real names — the person or team it's waiting with, at either level.
 */
export const trailLabel = (trail: ApprovalTrail) => {
    switch (trail.status) {
        case 'PENDING_MANAGER': {
            const name = pendingStep(trail)?.approverName;
            return name ? `With ${name}` : 'With manager';
        }
        case 'PENDING_HR':
        case 'PENDING_FINANCE':
        case 'PENDING_ADMIN':
        case 'PENDING_PAYROLL':
            return `With ${ADMIN_HR}`;
        case 'APPROVED':
            return 'Approved';
        case 'CANCELLED':
            return 'Cancelled';
        case 'UPDATE_REQUESTED':
            return 'Update requested';
        default:
            return 'Rejected';
    }
};

// ---- profile updates (PROTOTYPE-SETUP: Overview, Slice 1) -------------------------------------------------

export const PROFILE_LABEL: Record<PersonalField, string> = {
    mobile: 'Mobile number',
    personalEmail: 'Personal email',
    address: 'Current address',
    emergencyName: 'Emergency contact',
    emergencyRelation: 'Relationship',
    emergencyPhone: 'Emergency phone',
    photo: 'Photo',
};

const PROFILE_FIELDS = Object.keys(PROFILE_LABEL) as PersonalField[];

/** A photo may be at most 1 MB. */
export const MAX_PHOTO_BYTES = 1024 * 1024;

export const PROFILE_MESSAGES = {
    mobile: 'Enter a mobile number with at least 10 digits.',
    personalEmail: 'That personal email doesn’t look right.',
    emergency: 'Add an emergency contact name and a 10-digit number.',
    photo: 'Pick a photo under 1 MB.',
    nothing: 'Nothing has changed.',
    pending: 'Your last update is still with HR. You can make more changes once HR responds.',
};

const digits = (v: string) => v.replace(/\D/g, '').length;
/** Bytes in a data URL's payload. */
const dataUrlBytes = (url: string) => Math.floor(((url.split(',')[1] ?? '').length * 3) / 4);

/** Throws the first problem, in the prototype's order (mobile, personal email, emergency contact, photo). */
export const validatePersonalDetails = (p: PersonalDetails) => {
    if (digits(p.mobile) < 10) throw new RuleError(PROFILE_MESSAGES.mobile, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.personalEmail.trim())) throw new RuleError(PROFILE_MESSAGES.personalEmail, 400);
    if (!p.emergencyName.trim() || digits(p.emergencyPhone) < 10) throw new RuleError(PROFILE_MESSAGES.emergency, 400);
    if (p.photo && dataUrlBytes(p.photo) > MAX_PHOTO_BYTES) throw new RuleError(PROFILE_MESSAGES.photo, 400);
};

/** Only the fields that changed, old → new (text trimmed). */
export const profileChanges = (current: PersonalDetails, next: Partial<PersonalDetails>): ProfileChange[] =>
    PROFILE_FIELDS.filter(f => f in next).flatMap(field => {
        const to = field === 'photo' ? next.photo ?? null : String(next[field] ?? '').trim();
        const from = current[field];
        return to === from ? [] : [{ field, label: PROFILE_LABEL[field], from, to }];
    });

/** "Mobile number: +91 98450 23817 → +91 98450 11111; New photo" */
export const profileChangeSummary = (changes: ProfileChange[]) =>
    changes
        .map(c => {
            if (c.field === 'photo') return c.to ? 'New photo' : 'Photo removed';
            return `${c.label}: ${c.from || '—'} → ${c.to || '—'}`;
        })
        .join('; ');

/** HR approved: the new values replace the old ones. */
export const applyProfileChanges = (current: PersonalDetails, changes: ProfileChange[]): PersonalDetails =>
    changes.reduce((acc, c) => ({ ...acc, [c.field]: c.to }), current);

// ---- team today -------------------------------------------------------------------------------------------

export const teamTodayCounts = (statuses: DayStatus[]) => ({
    checkedIn: statuses.filter(s => ['present', 'late', 'half-day', 'worked-off-day', 'left-early'].includes(s)).length,
    late: statuses.filter(s => s === 'late').length,
    notCheckedIn: statuses.filter(s => s === 'not-checked-in' || s === 'absent').length,
    onLeave: statuses.filter(s => s === 'on-leave').length,
});

/** Human labels for day statuses. */
export const DAY_STATUS_LABEL: Record<DayStatus, string> = {
    present: 'Present',
    late: 'Late',
    'half-day': 'Half day',
    absent: 'Absent',
    'on-leave': 'On leave',
    holiday: 'Holiday',
    'weekly-off': 'Weekly off',
    'worked-off-day': 'Worked on weekly off/holiday',
    'not-checked-in': 'Yet to check in',
    upcoming: 'Upcoming',
    'left-early': 'Left early',
    'missing-check-out': 'Missing check-out',
    'not-on-ess': 'Not on ESS',
    none: '',
};
