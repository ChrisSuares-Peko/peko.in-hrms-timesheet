// PROTOTYPE-SETUP (Timesheet module): the timesheet engine, in one pure module — the dated timesheet rules (they apply
// from next week; earlier weeks keep theirs), the settings migration, and (step 4) day targets, logged time, gaps and
// short / over. No store, no React, no "now" unless passed in. Reference: the prototype's tsRules, expectedFor,
// tsLoggedMins, tsGaps, tsDueDays, tsShort (docs/prototypes/timesheet-prototype.html).
// Unit tests: ./__tests__/timesheetEngine.test.ts.
import type { AtsMode, AtsSettings, ShortItem, TimesheetFields, TsCode, TsGap, TsProject, TsRuleSnapshot, TsRules } from '@src/domains/attendanceTimesheet/types';

import { MINUTES_PER_DAY, addDays, clockOf, displayTime, entryEndMinutes, entryMins, entryStartMinutes, isTimed, weekStartOf } from './attendance';
import { DEFAULT_NON_PROJECT, DEMO_PROJECTS, LEGACY_PROJECT_NAMES, TS_DATED_KEYS, TS_DEFAULT_RULES } from './timesheetDefaults';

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

/**
 * Payroll settings → Timesheet → Hours to log, the example line: "Checked in 9:00 AM, out 6:00 PM → 9h to log a day.
 * Short: can’t submit. Over: goes towards overtime." (a 9h day; lunch not included takes the break off).
 */
export const tsExampleLine = (
    r: Pick<TsRules, 'tsHrsFrom' | 'tsFixedMin' | 'lunchIncl' | 'breakMinutes' | 'tsRule'>,
    attendanceOn: boolean
) => {
    let from = 'Shift 9:00 AM – 6:00 PM';
    if (attendanceOn) from = 'Checked in 9:00 AM, out 6:00 PM';
    else if (r.tsHrsFrom === 'fixed') from = `Fixed ${hoursText(r.tsFixedMin)} a day`;
    const base = attendanceOn || r.tsHrsFrom === 'shift' ? 540 : r.tsFixedMin;
    const mins = Math.max(0, base - (r.lunchIncl ? 0 : r.breakMinutes));
    return `${from} → ${hoursText(mins)} to log a day${r.tsRule === 'week' ? ', checked across the week' : ''}. Short: can’t submit. Over: goes towards overtime.`;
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

export interface TsDayCheck {
    date: string;
    target: number;
    logged: number;
    gaps: TsGap[];
    due: boolean;
    /** The day's rules (its week's). */
    rule: TsRules['tsRule'];
}

/**
 * What's still short (the prototype's tsShort), over the due days. "Every day": each day with time not logged, or
 * (attendance + start and end times) gaps. "Across the week": each Monday–Sunday week whose total is short, with its
 * short days. A short period can't be submitted. Over is fine (it goes towards overtime).
 */
export const shortList = (days: TsDayCheck[]): ShortItem[] => {
    const due = days.filter(d => d.due);
    const out: ShortItem[] = [];
    const weeks = new Map<string, TsDayCheck[]>();
    due.forEach(d => {
        if (d.rule === 'week') {
            const ws = weekStartOf(d.date);
            weeks.set(ws, [...(weeks.get(ws) ?? []), d]);
        } else if (d.target - d.logged > 0 || d.gaps.length) {
            out.push({ kind: 'day', date: d.date, target: d.target, logged: d.logged, gap: Math.max(0, d.target - d.logged), gaps: d.gaps });
        }
    });
    weeks.forEach((list, weekStart) => {
        const target = list.reduce((t, d) => t + d.target, 0);
        const logged = list.reduce((t, d) => t + d.logged, 0);
        if (target - logged > 0) {
            const short = list.filter(d => d.target - d.logged > 0).map(d => ({ date: d.date, target: d.target, logged: d.logged, gap: d.target - d.logged }));
            out.push({ kind: 'week', weekStart, target, logged, gap: target - logged, days: short });
        }
    });
    return out.sort((a, b) => (a.kind === 'day' ? a.date : a.weekStart).localeCompare(b.kind === 'day' ? b.date : b.weekStart));
};

/** "1h 30m short this week (38h of 40h)" · "30m not logged" · "Gaps in the day". */
export const shortText = (x: ShortItem) => {
    if (x.kind === 'week') return `${hoursText(x.gap)} short this week (${hoursText(x.logged)} of ${hoursText(x.target)})`;
    return x.gap > 0 ? `${hoursText(x.gap)} not logged` : 'Gaps in the day';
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
