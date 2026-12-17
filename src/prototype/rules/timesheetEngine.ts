// PROTOTYPE-SETUP (Timesheet module): the timesheet engine, in one pure module — the dated timesheet rules (they apply
// from next week; earlier weeks keep theirs), the settings migration, and (step 4) day targets, logged time, gaps and
// short / over. No store, no React, no "now" unless passed in. Reference: the prototype's tsRules, expectedFor,
// tsLoggedMins, tsGaps, tsDueDays, tsShort (docs/prototypes/timesheet-prototype.html).
// Unit tests: ./__tests__/timesheetEngine.test.ts.
import type { ApprovalStep, AtsMode, AtsSettings, ShortItem, TimesheetFields, TsCode, TsGap, TsProject, TsRuleSnapshot, TsRules } from '@src/domains/attendanceTimesheet/types';

import { MINUTES_PER_DAY, addDays, clockOf, displayTime, entryEndMinutes, entryMins, entryStartMinutes, isTimed, weekStartOf } from './attendance';
import { DEFAULT_NON_PROJECT, DEMO_PROJECTS, LEGACY_PROJECT_NAMES, TS_DATED_KEYS, TS_DEFAULT_RULES, TS_EXTRA_DEFAULTS } from './timesheetDefaults';

export type { ShortItem, TsGap };

export { TS_DATED_KEYS, TS_DEFAULT_RULES };

// ---- dated rules ------------------------------------------------------------------------------------------------

const num = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return v !== null && v !== '' && Number.isFinite(n) && n >= min && n <= max
        ? Math.round(n)
        : fallback;
};

/** Each dated rule from any object (invalid or missing values take `base`'s). */
export const tsRulesFrom = (
    v: Partial<Record<keyof TsRules, unknown>> | undefined,
    base: TsRules = TS_DEFAULT_RULES
): TsRules => ({
    tsEntry: v?.tsEntry === 'time' || v?.tsEntry === 'hours' ? v.tsEntry : base.tsEntry,
    tsOverlap: typeof v?.tsOverlap === 'boolean' ? v.tsOverlap : base.tsOverlap,
    tsRule: v?.tsRule === 'day' || v?.tsRule === 'week' ? v.tsRule : base.tsRule,
    tsHrsFrom: v?.tsHrsFrom === 'shift' || v?.tsHrsFrom === 'fixed' ? v.tsHrsFrom : base.tsHrsFrom,
    tsFixedMin: num(v?.tsFixedMin, 30, 24 * 60, base.tsFixedMin),
    tsWeekMode: v?.tsWeekMode === 'perday' || v?.tsWeekMode === 'total' ? v.tsWeekMode : base.tsWeekMode,
    tsWeekMin: num(v?.tsWeekMin, 60, 7 * 24 * 60, base.tsWeekMin),
    tsDayMinOn: typeof v?.tsDayMinOn === 'boolean' ? v.tsDayMinOn : base.tsDayMinOn,
    tsDayMinMin: num(v?.tsDayMinMin, 30, 24 * 60, base.tsDayMinMin),
    lunchIncl: typeof v?.lunchIncl === 'boolean' ? v.lunchIncl : base.lunchIncl,
    breakMinutes: num(v?.breakMinutes, 0, 180, base.breakMinutes),
});

/** The current rules (what applies from next week, or now if nothing changed). */
export const tsRulesOf = (s: Partial<AtsSettings>): TsRules => tsRulesFrom(s);

export const sameTsRules = (a: TsRules, b: TsRules) => TS_DATED_KEYS.every(k => a[k] === b[k]);

/** The Sunday that ends `date`'s Monday–Sunday week. */
export const weekEndOf = (date: string) => addDays(weekStartOf(date), 6);

/**
 * The rules for a date: the earliest snapshot that still covers it (to ≥ date), else the current rules. A change saved
 * in week W is snapshotted up to W's Sunday, so it applies from the next Monday and never reaches the current week.
 */
export const tsRulesOn = (
    s: Pick<AtsSettings, 'tsHist'> & Partial<AtsSettings>,
    date: string
): TsRules => {
    const h = (s.tsHist ?? [])
        .filter(x => x.to >= date)
        .sort((a, b) => a.to.localeCompare(b.to))[0];
    return h ? tsRulesFrom(h.rules) : tsRulesOf(s);
};

/**
 * HR saved a change to the dated rules on `today`: the rules before it stay in force up to this Sunday. A second change
 * in the same week keeps the first snapshot (this week keeps the rules it had at its start).
 */
export const snapshotTsRules = (
    hist: TsRuleSnapshot[],
    before: TsRules,
    today: string
): TsRuleSnapshot[] => {
    const to = weekEndOf(today);
    if (hist.some(h => h.to === to)) return hist;
    return [...hist, { to, at: today, rules: before }];
};

/** The Monday a saved change starts applying from, while it hasn't yet (null = nothing waiting). */
export const pendingTsChange = (hist: TsRuleSnapshot[], today: string) => {
    const h = hist
        .filter(x => x.to >= today)
        .sort((a, b) => a.to.localeCompare(b.to))
        .pop();
    return h ? addDays(h.to, 1) : null;
};

// ---- settings migration -----------------------------------------------------------------------------------------

const code = (v: unknown) =>
    String(v ?? '')
        .trim()
        .toUpperCase();
const name = (v: unknown) => String(v ?? '').trim();

/** Projects in any stored shape (codes upper-case, no repeats, subs unique within their project). */
export const projectsOf = (v: unknown): TsProject[] => {
    if (!Array.isArray(v)) return [];
    const seen = new Set<string>();
    return v.flatMap(p => {
        const c = code(p?.code);
        if (!c || seen.has(c)) return [];
        seen.add(c);
        const subSeen = new Set<string>();
        const subs: TsCode[] = (Array.isArray(p?.subs) ? p.subs : []).flatMap((x: unknown) => {
            const sc = code((x as TsCode)?.code);
            if (!sc || subSeen.has(sc)) return [];
            subSeen.add(sc);
            return [{ code: sc, name: name((x as TsCode)?.name) || sc }];
        });
        return [{ code: c, name: name(p?.name) || c, archived: p?.archived === true, subs }];
    });
};

export const nonProjOf = (v: unknown): TsCode[] => {
    if (!Array.isArray(v)) return DEFAULT_NON_PROJECT;
    const seen = new Set<string>();
    const list = v.flatMap(x => {
        const c = code(x?.code);
        if (!c || seen.has(c)) return [];
        seen.add(c);
        return [{ code: c, name: name(x?.name) || c }];
    });
    return list.some(x => x.code === 'BREAK') ? list : [DEFAULT_NON_PROJECT[0], ...list];
};

/** A company that never saved projects: the demo projects plus the codes of the earlier flat list (with names). */
export const defaultProjects = (
    legacyCodes: string[] = Object.keys(LEGACY_PROJECT_NAMES)
): TsProject[] => [
    ...DEMO_PROJECTS,
    ...legacyCodes
        .map(code)
        .filter(c => c && !DEMO_PROJECTS.some(p => p.code === c))
        .map(c => ({ code: c, name: LEGACY_PROJECT_NAMES[c] ?? c, archived: false, subs: [] })),
];

type StoredTs = Partial<AtsSettings> & {
    timesheetFiling?: Partial<AtsSettings['timesheetFiling']>;
};

/**
 * PROTOTYPE-SETUP (Timesheet update): "Approval when submitted", "Approval for changes after submission" and
 * "Auto-submit", each falling back to the old single Timesheet approval switch (auto-submit only ran with it on).
 */
export const approvalSwitchesOf = (s: Partial<Pick<AtsSettings, 'tsApprSubmit' | 'tsApprChange' | 'tsAuto' | 'timesheetApproval'>>) => {
    const old = s.timesheetApproval?.enabled !== false;
    return {
        tsApprSubmit: typeof s.tsApprSubmit === 'boolean' ? s.tsApprSubmit : old,
        tsApprChange: typeof s.tsApprChange === 'boolean' ? s.tsApprChange : old,
        tsAuto: typeof s.tsAuto === 'boolean' ? s.tsAuto : old,
    };
};

/**
 * PROTOTYPE-SETUP (Timesheet update, part 2): how far back, reminders and the week start — from a stored shape or a
 * request body (`cur` = the values to keep when a value is missing or invalid).
 */
export type TsExtras = typeof TS_EXTRA_DEFAULTS;
export const tsExtrasOf = (s: Partial<Record<keyof TsExtras, unknown>> | Partial<TsExtras> | undefined, cur: TsExtras = TS_EXTRA_DEFAULTS): TsExtras => {
    const whole = (v: unknown, min: number, max: number, fallback: number) => {
        const n = Number(v);
        return v !== null && v !== '' && Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fallback;
    };
    const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
    return {
        tsWindow: whole(s?.tsWindow, 0, 3650, cur.tsWindow),
        remDue: flag(s?.remDue, cur.remDue),
        remDueTime: typeof s?.remDueTime === 'string' && /^\d\d:\d\d$/.test(s.remDueTime) ? s.remDueTime : cur.remDueTime,
        remLate: flag(s?.remLate, cur.remLate),
        remLateDays: whole(s?.remLateDays, 1, 60, cur.remLateDays),
        remAppr: flag(s?.remAppr, cur.remAppr),
        remApprDays: whole(s?.remApprDays, 1, 60, cur.remApprDays),
        weekStart: whole(s?.weekStart, 0, 6, cur.weekStart),
    };
};

/** Days between two ISO dates (b − a). */
const daysApart = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);

/**
 * PROTOTYPE-SETUP (Timesheet update, part 2): can the employee add, edit, delete or upload entries on this day? Only
 * within `window` days of today (0 = no limit); later days are fine. HR and managers aren't limited.
 */
export const tsEditable = (date: string, today: string, window: number) => !window || daysApart(date, today) <= window;

/** The entry panel's line, and the server's error. */
export const windowText = (window: number) => `Time can only be logged or changed for the last ${window} days. Contact HR to change this day.`;

/** An upload row's reason. */
export const windowRowText = (window: number) => `Older than ${window} days: can’t be changed`;

/** Full approval (both switches) · Partial (one of them) · No approval. */
export type ApprovalLevel = 'full' | 'submit' | 'change' | 'none';

export const approvalLevel = (s: Pick<AtsSettings, 'tsApprSubmit' | 'tsApprChange'>): ApprovalLevel => {
    if (s.tsApprSubmit && s.tsApprChange) return 'full';
    if (s.tsApprSubmit) return 'submit';
    return s.tsApprChange ? 'change' : 'none';
};

export const APPROVAL_LEVEL_TEXT: Record<ApprovalLevel, string> = {
    full: 'Full approval',
    submit: 'Partial · submissions only',
    change: 'Partial · changes only',
    none: 'No approval',
};

/**
 * Whether a submission goes to the approvers: a resubmission of a timesheet edited after it was sent is a change
 * (`tsApprChange`), anything else a new submission (`tsApprSubmit`). Otherwise it's approved straight away. Both use
 * the one timesheet approval route.
 */
export const needsApproval = (s: Pick<AtsSettings, 'tsApprSubmit' | 'tsApprChange'>, change: boolean) =>
    change ? s.tsApprChange : s.tsApprSubmit;

/**
 * PROTOTYPE-SETUP (Timesheet update, part 2): the extra approval step for timesheets — no condition: with it on, every
 * submission and every change goes Level 1 → endorser → Level 2. Skipped when there's no endorser, or the endorser is
 * the employee or the Level 1 approver (a person).
 */
export const timesheetEndorserStep = (
    on: boolean,
    endorser: { id: number; name: string } | null,
    employeeId: number,
    l1: Pick<ApprovalStep, 'role' | 'approverId'> | null
): ApprovalStep | null => {
    if (!on || !endorser || endorser.id === employeeId) return null;
    if (l1?.role === 'MANAGER' && l1.approverId === endorser.id) return null;
    return { level: 1, role: 'MANAGER', approverId: endorser.id, approverName: endorser.name, endorsement: true };
};

/**
 * The timesheet settings from any stored shape. Older settings had the entry fields (start / end / duration and
 * project code) and a flat list of suggested project codes: start + end → start and end times, else hours only;
 * the project-code field → project codes on (required); the codes → projects (with readable names).
 */
export const timesheetSettingsOf = (s: StoredTs) => {
    const f = s.timesheetFiling?.fields;
    let legacyEntry: TsRules['tsEntry'] | undefined;
    if (f) legacyEntry = f.startTime && f.endTime ? 'time' : 'hours';
    const rules = tsRulesFrom({ ...s, tsEntry: s.tsEntry ?? legacyEntry });
    return {
        ...rules,
        tsHist: Array.isArray(s.tsHist)
            ? s.tsHist
                  .filter(h => typeof h?.to === 'string')
                  .map(h => ({ to: h.to, at: h.at, rules: tsRulesFrom(h.rules) }))
            : [],
        // PROTOTYPE-SETUP (Timesheet update): the two approval switches and auto-submit replace the one "Timesheet
        // approval" switch; a company that never saved them keeps what that switch did (on = both, and auto-submit).
        ...approvalSwitchesOf(s),
        ...tsExtrasOf(s),
        projectsOn: typeof s.projectsOn === 'boolean' ? s.projectsOn : f?.projectCode === true,
        projReq: s.projReq === 'optional' ? ('optional' as const) : ('required' as const),
        subOn: s.subOn === true,
        breaksOn: s.breaksOn !== false,
        projects: Array.isArray(s.projects)
            ? projectsOf(s.projects)
            : defaultProjects(s.timesheetFiling?.projectCodes),
        nonProj: nonProjOf(s.nonProj),
    };
};

/**
 * The entry fields older readers use, from the current rules: start and end → start, end and the (worked out)
 * duration; hours only → the duration. The project code is a required field only while codes are on and required.
 */
export const filingFieldsOf = (
    s: Pick<AtsSettings, 'tsEntry' | 'projectsOn' | 'projReq'>
): TimesheetFields => ({
    projectCode: s.projectsOn && s.projReq === 'required',
    startTime: s.tsEntry === 'time',
    endTime: s.tsEntry === 'time',
    duration: true,
});

/** The active project codes (what older readers offered as suggestions). */
export const activeProjectCodes = (projects: TsProject[]) =>
    projects.filter(p => !p.archived).map(p => p.code);

// ---- settings wording -------------------------------------------------------------------------------------------

const hoursText = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (!h) return `${m}m`;
    return m ? `${h}h ${m}m` : `${h}h`;
};

export { hoursText };

/**
 * PROTOTYPE-SETUP (Timesheet update): Payroll settings → Timesheet → Hours to log, the blue "In short:" line, e.g.
 * "Each week needs 58h in total. Every working day needs at least 8h. Short: can’t submit. Over: goes towards
 * overtime." `shift` describes the default shift ("9h for 9:00 AM – 6:00 PM").
 */
export const hoursRuleLine = (r: TsRules, attendanceOn: boolean, shift = '9h for 9:00 AM – 6:00 PM') => {
    const fixed = !attendanceOn && r.tsHrsFrom === 'fixed';
    let perDay = `the shift (${shift})`;
    if (attendanceOn) perDay = 'each day’s check-in to check-out';
    else if (fixed) perDay = hoursText(r.tsFixedMin);
    const lunchOut = r.lunchIncl ? '' : `, minus a ${hoursText(r.breakMinutes)} lunch`;
    let rule = `Every working day needs ${perDay}${lunchOut} logged.`;
    if (r.tsRule === 'week') {
        rule =
            r.tsWeekMode === 'total'
                ? `Each week needs ${hoursText(r.tsWeekMin)} in total.`
                : `Each week needs ${perDay}${lunchOut} × the working days${fixed ? ` (${hoursText(Math.max(0, r.tsFixedMin - (r.lunchIncl ? 0 : r.breakMinutes)) * 5)} for a 5-day week)` : ''}.`;
        rule += r.tsDayMinOn ? ` Every working day needs at least ${hoursText(r.tsDayMinMin)}.` : ' A short day can be made up on another day that week.';
    }
    return `${rule} Short: can’t submit. Over: goes towards overtime.`;
};

/** Payroll settings → Breaks: what the switch does in the company's mode. */
export const breaksLine = (on: boolean, mode: 'both' | 'attendance' | 'timesheet' | 'none') => {
    if (!on)
        return `Off. No Start / End break buttons. ${mode === 'timesheet' ? 'Employees can still log a break as a timesheet entry.' : 'Breaks aren’t recorded.'}`;
    if (mode === 'both')
        return 'Start break and End break show on the attendance card. Each break is added to the timesheet automatically (1:30–2:30, or 1h with hours only); the employee only adds a description such as Lunch.';
    if (mode === 'attendance')
        return 'Start break and End break show on the attendance card. Breaks are kept with the day’s attendance.';
    if (mode === 'timesheet')
        return 'There are no break buttons without attendance. Employees log a break as a timesheet entry with the Break code.';
    return 'Not in use while attendance and timesheets are off.';
};

// ---- the day: target, logged time, gaps ---------------------------------------------------------------------------

/**
 * A row of the day as the engine sees it: an entry, a recorded break (`isBreak`) or a leave / holiday row (`isLeave`).
 * Times are clock times; `startNext` / `endNext` put them after midnight.
 */
export interface TsRow {
    start: string | null;
    end: string | null;
    startNext?: boolean;
    endNext?: boolean;
    mins: number;
    isBreak?: boolean;
    isLeave?: boolean;
    projectCode?: string;
}

/** What a day's target needs to know about its attendance (attendance + timesheet only). */
export interface TsDayAttendance {
    checkIn: string | null;
    checkOut: string | null;
    /** Check-in → check-out (so far, while open), breaks included. */
    minutesAtWork: number;
    /** An earlier day never checked out: uses the shift until it's fixed. */
    missing: boolean;
    /** Breaks recorded with Start / End break. */
    breakMinutes: number;
}

/**
 * The day's hours to log (the prototype's expectedFor).
 *   full-day leave, or a weekday public holiday, with no check-in ........ the shift (the leave / holiday row fills it)
 *   timesheet only, working day ............ the shift, or the fixed hours (minus the lunch break when not included)
 *   timesheet only, weekly off ............................................................................... 0
 *   attendance + timesheet ............ check-in → check-out; a missing check-out uses the shift; no check-in = 0;
 *                                       lunch not included → minus the recorded breaks (else the break minutes);
 *                                       half-day leave adds half a shift
 *   attendance only / neither ............................................................................... 0
 */
export const dayTarget = (input: {
    mode: AtsMode;
    rules: TsRules;
    /** The employee's shift that day, in minutes (break included). */
    shiftMin: number;
    weeklyOff: boolean;
    holiday: boolean;
    leave: 'full' | 'half' | null;
    att: TsDayAttendance | null;
}) => {
    const { mode, rules: r, shiftMin, att } = input;
    if (mode !== 'timesheet' && mode !== 'both') return 0;
    const fullDay = !input.weeklyOff && (input.leave === 'full' || input.holiday);
    if (fullDay && !att?.checkIn) return shiftMin;
    const lunch = (m: number, recorded = 0) => (r.lunchIncl ? m : Math.max(0, m - (recorded || r.breakMinutes)));
    if (mode === 'timesheet') {
        if (input.weeklyOff) return 0;
        return lunch(r.tsHrsFrom === 'fixed' ? r.tsFixedMin : shiftMin);
    }
    if (!att?.checkIn) return 0;
    const worked = !att.checkOut && att.missing ? shiftMin : att.minutesAtWork;
    return lunch(worked, att.breakMinutes) + (input.leave === 'half' ? Math.round(shiftMin / 2) : 0);
};

const timedRows = (rows: TsRow[]) => rows.filter(isTimed).map(x => [entryStartMinutes(x), entryEndMinutes(x)] as [number, number]);

/**
 * Time logged that counts toward the day (the prototype's tsLoggedMins): timed rows count the time they cover, so
 * overlaps count once; hours-only rows add their hours. Break rows count only while lunch is included in the shift.
 */
export const loggedMins = (rows: TsRow[], rules: Pick<TsRules, 'lunchIncl'>) => {
    const list = rows.filter(x => rules.lunchIncl || !x.isBreak);
    const iv = timedRows(list).sort((a, b) => a[0] - b[0]);
    let total = 0;
    let cs: number | null = null;
    let ce = 0;
    iv.forEach(([a, b]) => {
        if (cs === null || a > ce) {
            if (cs !== null) total += ce - cs;
            cs = a;
            ce = b;
        } else ce = Math.max(ce, b);
    });
    if (cs !== null) total += ce - cs;
    return total + list.filter(x => !isTimed(x)).reduce((t, x) => t + entryMins(x), 0);
};

const clock = (m: number) => displayTime(clockOf(m % MINUTES_PER_DAY));

/** "9:00–9:30 AM (30m)", "11:30 AM–12:15 PM (45m)". */
export const gapText = (from: number, to: number) => {
    const a = clock(from);
    const b = clock(to);
    const same = a.slice(-2) === b.slice(-2);
    return `${same ? a.slice(0, -3) : a}–${b} (${hoursText(to - from)})`;
};

/**
 * Attendance + timesheet with start and end times, once checked out: the parts of check-in → check-out no row covers
 * (entries, breaks and leave rows all cover time). Anything else has no gaps.
 */
export const dayGaps = (input: { mode: AtsMode; rules: Pick<TsRules, 'tsEntry'>; window: { from: number; to: number } | null; rows: TsRow[] }): TsGap[] => {
    if (input.mode !== 'both' || input.rules.tsEntry !== 'time' || !input.window) return [];
    const { to: end } = input.window;
    let cur = input.window.from;
    const out: [number, number][] = [];
    timedRows(input.rows)
        .sort((a, b) => a[0] - b[0])
        .forEach(([x, y]) => {
            if (cur >= end) return;
            if (x > cur) out.push([cur, Math.min(x, end)]);
            cur = Math.max(cur, y);
        });
    if (cur < end) out.push([cur, end]);
    return out.filter(([x, y]) => y - x >= 1).map(([x, y]) => ({ from: x, to: y, minutes: y - x, text: gapText(x, y) }));
};

/** "Not logged: 9:00–9:30 AM (30m) +1" */
export const gapChip = (gaps: TsGap[]) => (gaps.length ? `Not logged: ${gaps[0].text}${gaps.length > 1 ? ` +${gaps.length - 1}` : ''}` : '');

/**
 * Whether a day has to be fully logged before its week can be submitted: past days, plus today once checked out (or
 * every day in timesheet-only mode). Days before joining never.
 */
export const isDue = (input: { date: string; today: string; mode: AtsMode; checkedOut: boolean; employed: boolean }) =>
    input.employed && (input.date < input.today || (input.date === input.today && (input.mode === 'timesheet' || input.checkedOut)));

// ---- short / over -------------------------------------------------------------------------------------------------

/** The rules a short check needs (the day's week's). */
export type TsWeekRule = Pick<TsRules, 'tsRule' | 'tsWeekMode' | 'tsWeekMin' | 'tsDayMinOn' | 'tsDayMinMin'>;

export interface TsDayCheck {
    date: string;
    target: number;
    logged: number;
    gaps: TsGap[];
    due: boolean;
    /** The day's rules (its week's). */
    rules: TsWeekRule;
    /**
     * A weekly off or a weekday public holiday: never a working day for the weekly total or the daily minimum (a
     * worked weekly off still adds its target in "hours a day × working days").
     */
    offDay?: boolean;
}

/** A working day for the week rule: not an off day, and something to log. */
const isWorkingDay = (d: TsDayCheck) => !d.offDay && d.target > 0;

/**
 * PROTOTYPE-SETUP (Timesheet update): the weekly target for the due days of one Monday–Sunday week (a part week, a
 * single day or the days inside a month): the sum of their day targets ("hours a day × working days"), or HR's fixed
 * weekly total shared evenly over 5 working days, times the working days in the set (58h → 11h 36m a day).
 */
export const weekTarget = (days: TsDayCheck[], r: TsWeekRule) =>
    r.tsWeekMode === 'total' ? Math.round((days.filter(isWorkingDay).length * r.tsWeekMin) / 5) : days.reduce((t, d) => t + d.target, 0);

/**
 * What's still short (the prototype's shortFor / weekShort), over the due days. "Every day": each day with time not
 * logged, or (attendance + start and end times) gaps. "Across the week": each Monday–Sunday week whose total is below
 * the weekly target (weekTarget), with its short days, plus — with "Minimum each day" on — each working day below
 * min(daily minimum, its own target) (`min`). A short period can't be submitted. Over is fine (it goes to overtime).
 */
export const shortList = (days: TsDayCheck[]): ShortItem[] => {
    const due = days.filter(d => d.due);
    const out: ShortItem[] = [];
    const weeks = new Map<string, TsDayCheck[]>();
    due.forEach(d => {
        if (d.rules.tsRule === 'week') {
            const ws = weekStartOf(d.date);
            weeks.set(ws, [...(weeks.get(ws) ?? []), d]);
        } else if (d.target - d.logged > 0 || d.gaps.length) {
            out.push({ kind: 'day', date: d.date, target: d.target, logged: d.logged, gap: Math.max(0, d.target - d.logged), gaps: d.gaps });
        }
    });
    weeks.forEach((list, weekStart) => {
        // The week's rules are the same for every day in it (dated rules change on Mondays).
        const r = list[0].rules;
        const target = weekTarget(list, r);
        const logged = list.reduce((t, d) => t + d.logged, 0);
        if (target - logged > 0) {
            const short = list.filter(d => d.target - d.logged > 0).map(d => ({ date: d.date, target: d.target, logged: d.logged, gap: d.target - d.logged }));
            out.push({ kind: 'week', weekStart, target, logged, gap: target - logged, days: short });
        }
        if (r.tsDayMinOn)
            list.filter(isWorkingDay).forEach(d => {
                const need = Math.min(r.tsDayMinMin, d.target);
                if (d.logged < need) out.push({ kind: 'day', date: d.date, target: need, logged: d.logged, gap: need - d.logged, gaps: [], min: true });
            });
    });
    const key = (x: ShortItem) => (x.kind === 'day' ? x.date : x.weekStart);
    // A week's total comes before its days.
    return out.sort((a, b) => key(a).localeCompare(key(b)) || (a.kind === 'week' ? -1 : 0) - (b.kind === 'week' ? -1 : 0));
};

/**
 * PROTOTYPE-SETUP (Timesheet update): "Logged X of Y" for a submission period, over its due days: X = logged time;
 * Y = the day targets, except a week under "a fixed total", which counts its weekly target (weekTarget).
 */
export const periodProgress = (days: TsDayCheck[]) => {
    const due = days.filter(d => d.due);
    const weeks = new Map<string, TsDayCheck[]>();
    due.forEach(d => weeks.set(weekStartOf(d.date), [...(weeks.get(weekStartOf(d.date)) ?? []), d]));
    let target = 0;
    weeks.forEach(list => {
        const r = list[0].rules;
        target += r.tsRule === 'week' ? weekTarget(list, r) : list.reduce((t, d) => t + d.target, 0);
    });
    return { days: due.length, logged: due.reduce((t, d) => t + d.logged, 0), target };
};

/** "3h short in total (55h of 58h)" · "1h below the 8h daily minimum" · "30m not logged" · "Gaps in the day". */
export const shortText = (x: ShortItem) => {
    if (x.kind === 'week') return `${hoursText(x.gap)} short in total (${hoursText(x.logged)} of ${hoursText(x.target)})`;
    if (x.min) return `${hoursText(x.gap)} below the ${hoursText(x.target)} daily minimum`;
    return x.gap > 0 ? `${hoursText(x.gap)} not logged` : 'Gaps in the day';
};

/**
 * The least time to log before short items can be submitted ("Log 2h more to submit"): each "every day" gap, and per
 * week the larger of its total's gap and its days' gaps below the minimum (time logged on a short day counts for both).
 */
export const missingMinutes = (items: ShortItem[]) => {
    const weekGap = new Map<string, number>();
    const mins = new Map<string, number>();
    let total = 0;
    items.forEach(x => {
        if (x.kind === 'week') weekGap.set(x.weekStart, x.gap);
        else if (x.min) mins.set(weekStartOf(x.date), (mins.get(weekStartOf(x.date)) ?? 0) + x.gap);
        else total += x.gap;
    });
    new Set([...weekGap.keys(), ...mins.keys()]).forEach(ws => {
        total += Math.max(weekGap.get(ws) ?? 0, mins.get(ws) ?? 0);
    });
    return total;
};

export type DayTone = 'muted' | 'amber' | 'green' | 'blue' | 'red';

/**
 * PROTOTYPE-SETUP (Timesheet update): the tag on a workspace day card (the prototype's tsDayTag): "Annual leave",
 * "Holiday" / "Weekly off", "Upcoming" / "Planned", "Check-out missing", "Today", then by the rule — every day:
 * "2h to log", "Gaps to fill", "Done" / "Today · done"; across the week: "1h below minimum", "Logged",
 * "Nothing logged".
 */
export const dayTag = (d: {
    date: string;
    today: string;
    target: number;
    logged: number;
    gaps: number;
    rules: TsWeekRule;
    /** Full-day leave ("Annual leave"). */
    leaveLabel?: string;
    offDay?: 'holiday' | 'weekly-off';
    /** Attendance + timesheet: an earlier day never checked out. */
    missingCheckOut?: boolean;
    /** Attendance + timesheet: today, not checked out yet. */
    atWork?: boolean;
}): { text: string; tone: DayTone } => {
    if (d.leaveLabel) return { text: d.leaveLabel, tone: 'muted' };
    if (d.offDay && !d.logged) return { text: d.offDay === 'holiday' ? 'Holiday' : 'Weekly off', tone: 'muted' };
    if (d.date > d.today) return { text: d.logged ? 'Planned' : 'Upcoming', tone: 'muted' };
    if (d.missingCheckOut) return { text: 'Check-out missing', tone: 'red' };
    if (d.atWork) return { text: 'Today', tone: 'blue' };
    if (d.rules.tsRule === 'week') {
        const need = d.rules.tsDayMinOn ? Math.min(d.rules.tsDayMinMin, d.target) : 0;
        if (d.logged < need) return { text: `${hoursText(need - d.logged)} below minimum`, tone: 'amber' };
        if (d.logged) return { text: 'Logged', tone: 'green' };
        return { text: d.target ? 'Nothing logged' : '', tone: 'muted' };
    }
    if (d.target - d.logged > 0) return { text: `${hoursText(d.target - d.logged)} to log`, tone: 'amber' };
    if (d.gaps) return { text: 'Gaps to fill', tone: 'amber' };
    return { text: d.date === d.today ? 'Today · done' : 'Done', tone: 'green' };
};

/** The short total ("X not logged yet"). */
export const shortMinutes = (items: ShortItem[]) => items.reduce((t, x) => t + x.gap, 0);

/** The week summary line: "1h 30m not logged yet. A week can't be submitted until its hours are logged." */
export const shortLine = (items: ShortItem[], period = 'week') => {
    const mins = shortMinutes(items);
    return `${mins > 0 ? `${hoursText(mins)} not logged yet` : 'Time not logged yet'}. A ${period} can’t be submitted until its hours are logged.`;
};

/**
 * Overtime from the timesheet (timesheet-only mode): time logged without leave / holiday rows (and without BREAK
 * entries while lunch isn't included) over the day's target; a weekly off counts in full. With attendance, overtime
 * still comes from attendance.
 */
export const tsOvertimeMins = (input: { rows: TsRow[]; rules: Pick<TsRules, 'lunchIncl'>; target: number; weeklyOff: boolean }) => {
    const worked = loggedMins(
        input.rows.filter(x => !x.isLeave && (input.rules.lunchIncl || x.projectCode !== 'BREAK')),
        input.rules
    );
    return Math.max(0, worked - (input.weeklyOff ? 0 : input.target));
};
