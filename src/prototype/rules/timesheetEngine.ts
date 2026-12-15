// PROTOTYPE-SETUP (Timesheet module): the timesheet engine, in one pure module — the dated timesheet rules (they apply
// from next week; earlier weeks keep theirs), the settings migration, and (step 4) day targets, logged time, gaps and
// short / over. No store, no React, no "now" unless passed in. Reference: the prototype's tsRules, expectedFor,
// tsLoggedMins, tsGaps, tsDueDays, tsShort (docs/prototypes/timesheet-prototype.html).
// Unit tests: ./__tests__/timesheetEngine.test.ts.
import type {
    AtsSettings,
    TimesheetFields,
    TsCode,
    TsProject,
    TsRuleSnapshot,
    TsRules,
} from '@src/domains/attendanceTimesheet/types';

import { addDays, weekStartOf } from './attendance';
import {
    DEFAULT_NON_PROJECT,
    DEMO_PROJECTS,
    LEGACY_PROJECT_NAMES,
    TS_DATED_KEYS,
    TS_DEFAULT_RULES,
} from './timesheetDefaults';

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
