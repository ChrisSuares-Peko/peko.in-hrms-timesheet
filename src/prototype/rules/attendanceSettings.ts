// PROTOTYPE-SETUP (Attendance module: Payroll settings → Attendance / Timesheet / Overtime): the settings rules, pure.
//   switches ......... Attendance + Timesheet make the mode (both · one · Neither); Overtime is its own switch
//   attendance off ... takes effect from the next day (attOffFrom, applied by the job); the periods it was off
//                      (attOffRanges) are never marked absent or deducted; switching on starts tracking that day
//   rule history ..... grace, half day, deductions and the deduct-from order apply from the next working day; the
//                      rules before the change are kept as a snapshot (ruleHist) and ruleSetOn(date) picks them
//   change log ....... one entry per setting per minute: When · Setting · Before · After · Changed by
// Unit tests: ./__tests__/attendanceSettings.test.ts.
import type {
    ApprovalSetupType,
    AtsMode,
    AtsSettings,
    AttDeductionRule,
    AttDeductions,
    AttRules,
    DateRange,
    ExtraApproval,
    RuleSnapshot,
    SettingsLogEntry,
    WorkLocationSetting,
} from '@src/domains/attendanceTimesheet/types';

import { RuleError, addDays, displayTime } from './attendance';

// ---- defaults ---------------------------------------------------------------------------------------------------

/** Late on (every 1, ½ day, leave) · early off (grace 15 min) · half day on (½, loss of pay) · absent on (1, loss of pay). */
export const DEFAULT_ATT_DEDUCTIONS: AttDeductions = {
    late: { on: true, every: 1, days: 0.5, as: 'leave' },
    early: { on: false, every: 1, days: 0.5, as: 'leave', grace: 15 },
    half: { on: true, every: 1, days: 0.5, as: 'lop' },
    absent: { on: true, every: 1, days: 1, as: 'lop' },
    runOut: 'lop',
    sameDay: 'larger',
};

export const DEFAULT_LOCATIONS: WorkLocationSetting[] = [
    { id: 'OFFICE', name: 'Office', on: true, ask: false, builtIn: true },
    { id: 'HOME', name: 'WFH', on: true, ask: false, builtIn: true },
    { id: 'CLIENT', name: 'Client site', on: true, ask: true, builtIn: true },
];

/** Default thresholds: attendance 60 min changed · timesheets 50 hours logged · overtime 4 hours. */
export const EXTRA_DEFAULT_THRESHOLD: Record<ApprovalSetupType, number> = { attendance: 60, timesheet: 50, overtime: 4 };
export const DEFAULT_EXTRA_APPROVAL = (type: ApprovalSetupType): ExtraApproval => ({ on: false, when: 'over', threshold: EXTRA_DEFAULT_THRESHOLD[type], by: 'head' });

export const DEFAULT_AUTO_OUT = { on: false, at: '23:59' };
export const DEFAULT_PUNCH_EDIT = { in: false, out: true };
export const DEFAULT_ATT_WINDOW_DAYS = 30;

// ---- switches ---------------------------------------------------------------------------------------------------

/** Both on = Attendance + timesheet, one = only that, none = Neither. */
export const modeOf = (attendance: boolean, timesheet: boolean): AtsMode => {
    if (attendance && timesheet) return 'both';
    if (attendance) return 'attendance';
    if (timesheet) return 'timesheet';
    return 'none';
};

export const switchesOf = (mode: AtsMode) => ({ attendanceOn: mode === 'attendance' || mode === 'both', timesheetOn: mode === 'timesheet' || mode === 'both' });

export const MODE_TEXT: Record<AtsMode, string> = { both: 'Attendance + timesheet', attendance: 'Attendance only', timesheet: 'Timesheet only', none: 'Neither' };

type AttSwitch = Pick<AtsSettings, 'attendanceOn' | 'attOffFrom' | 'attOffRanges'>;

/** What the switch shows: on, unless it's off or scheduled to turn off. */
export const attendanceSwitchOn = (s: Pick<AtsSettings, 'attendanceOn' | 'attOffFrom'>) => s.attendanceOn && !s.attOffFrom;

/**
 * HR flips the Attendance switch on `today`.
 * Off: from tomorrow (attOffFrom); until then everything works as normal. Off again while scheduled: no change.
 * On while scheduled: cancels the switch-off. On while off: tracking starts today; the period it was off closes
 * yesterday (a period that hadn't started yet is dropped). Never on before: every earlier day is an off period.
 */
export const applyAttendanceSwitch = (cur: AttSwitch, wantOn: boolean, today: string): AttSwitch => {
    if (!wantOn) {
        if (!cur.attendanceOn || cur.attOffFrom) return cur;
        return { ...cur, attOffFrom: addDays(today, 1) };
    }
    if (cur.attendanceOn) return cur.attOffFrom ? { ...cur, attOffFrom: null } : cur;
    const y = addDays(today, -1);
    const ranges = cur.attOffRanges.slice();
    const last = ranges[ranges.length - 1];
    if (last && !last.to) {
        if (last.from > y) ranges.pop();
        else ranges[ranges.length - 1] = { ...last, to: y };
    } else if (!ranges.length) ranges.push({ from: '0000-01-01', to: y });
    return { attendanceOn: true, attOffFrom: null, attOffRanges: ranges };
};

/** The job: on or after attOffFrom, attendance switches off and an off period opens from that date. Null = nothing to do. */
export const applyAttendanceOffJob = (cur: AttSwitch, today: string): AttSwitch | null => {
    if (!cur.attOffFrom || today < cur.attOffFrom) return null;
    return { attendanceOn: false, attOffFrom: null, attOffRanges: [...cur.attOffRanges, { from: cur.attOffFrom, to: null }] };
};

/** Was attendance tracked on this date? Not during an off period, and not at all if it's off and never was on. */
export const attTrackedOn = (s: Pick<AtsSettings, 'attendanceOn' | 'attOffRanges'>, date: string) => {
    if (!s.attendanceOn && !s.attOffRanges.length) return false;
    return !s.attOffRanges.some((r: DateRange) => date >= r.from && (!r.to || date <= r.to));
};

/** Was attendance ever on (so earlier records can still be reviewed)? */
export const attendanceWasOn = (s: Pick<AtsSettings, 'attendanceOn' | 'attOffRanges'>) => s.attendanceOn || s.attOffRanges.some(r => r.from > '0000-01-01');

// ---- rules with history -----------------------------------------------------------------------------------------

export const rulesOf = (s: Pick<AtsSettings, 'graceMinutes' | 'halfDayThresholdMinutes' | 'attDeductions' | 'leavePolicy'>): AttRules => ({
    graceMinutes: s.graceMinutes,
    halfDayThresholdMinutes: s.halfDayThresholdMinutes,
    attDeductions: s.attDeductions,
    lateOrder: s.leavePolicy.lateOrder ?? [],
});

export const sameRules = (a: AttRules, b: AttRules) => JSON.stringify(a) === JSON.stringify(b);

/** The next working day after `today` (skips the company's weekly offs and holidays; at most two weeks). */
export const nextWorkingDay = (today: string, isOffDay: (d: string) => boolean) => {
    let d = addDays(today, 1);
    for (let i = 0; i < 14 && isOffDay(d); i += 1) d = addDays(d, 1);
    return d;
};

/**
 * HR changed the rules on `today`: the rules before the change keep applying up to the day before the next working
 * day. Changing them again the same day keeps the first snapshot (the original rules stay for the earlier days).
 */
export const snapshotRules = (hist: RuleSnapshot[], before: AttRules, today: string, isOffDay: (d: string) => boolean): RuleSnapshot[] => {
    const to = addDays(nextWorkingDay(today, isOffDay), -1);
    if (hist.some(h => h.to === to)) return hist;
    return [...hist, { to, at: today, rules: before }];
};

/** The rules for a day: the earliest snapshot that still covers it, else the current rules. */
export const ruleSetOn = (s: Pick<AtsSettings, 'graceMinutes' | 'halfDayThresholdMinutes' | 'attDeductions' | 'leavePolicy' | 'ruleHist'>, date: string): AttRules => {
    const h = s.ruleHist.filter(x => x.to >= date).sort((a, b) => a.to.localeCompare(b.to))[0];
    return h ? h.rules : rulesOf(s);
};

/** "Rule changes apply from {date}": the day after the latest snapshot that hasn't passed yet. */
export const pendingRuleChange = (hist: RuleSnapshot[], today: string) => {
    const h = hist.filter(x => x.to >= today).sort((a, b) => a.to.localeCompare(b.to)).pop();
    return h ? addDays(h.to, 1) : null;
};

// ---- validation -------------------------------------------------------------------------------------------------

const quarter = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 4) / 4 : fallback;
};
const whole = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fallback;
};

const ruleFrom = (v: Partial<AttDeductionRule> | undefined, cur: AttDeductionRule, counted: boolean): AttDeductionRule => ({
    on: typeof v?.on === 'boolean' ? v.on : cur.on,
    every: counted ? whole(v?.every, 1, 31, cur.every) : 1,
    days: quarter(v?.days, 0.25, 5, cur.days),
    as: v?.as === 'leave' || v?.as === 'lop' ? v.as : cur.as,
});

/** The deductions from a request body, field by field (anything invalid keeps the current value). */
export const deductionsFrom = (v: Partial<AttDeductions> | undefined, cur: AttDeductions): AttDeductions => ({
    late: ruleFrom(v?.late, cur.late, true),
    early: { ...ruleFrom(v?.early, cur.early, true), grace: whole(v?.early?.grace, 0, 240, cur.early.grace) },
    half: ruleFrom(v?.half, cur.half, false),
    absent: ruleFrom(v?.absent, cur.absent, false),
    runOut: v?.runOut === 'lop' || v?.runOut === 'negative' ? v.runOut : cur.runOut,
    sameDay: v?.sameDay === 'larger' || v?.sameDay === 'all' ? v.sameDay : cur.sameDay,
});

/** Stored deductions in any shape (older settings: only the late deduction in days, 0 = off). */
export const deductionsOf = (stored: Partial<AttDeductions> | undefined, lateDeductionDays?: number): AttDeductions => {
    if (stored) return deductionsFrom(stored, DEFAULT_ATT_DEDUCTIONS);
    if (lateDeductionDays === undefined) return DEFAULT_ATT_DEDUCTIONS;
    const late = lateDeductionDays > 0 ? { ...DEFAULT_ATT_DEDUCTIONS.late, days: lateDeductionDays } : { ...DEFAULT_ATT_DEDUCTIONS.late, on: false };
    return { ...DEFAULT_ATT_DEDUCTIONS, late };
};

export const LOCATION_MESSAGES = {
    name: 'Give every work location a name.',
    duplicate: (name: string) => `There’s already a work location called “${name}”.`,
    oneOn: 'Keep at least one work location on.',
    builtIn: (name: string) => `${name} is built in: turn it off instead of removing it.`,
};

/** Work locations from a request: names trimmed and unique, at least one on, built-in ones can't be removed. */
export const locationsFrom = (v: unknown, cur: WorkLocationSetting[]): WorkLocationSetting[] => {
    if (!Array.isArray(v)) return cur;
    const next = (v as Partial<WorkLocationSetting>[]).map((l, i) => ({
        id: typeof l.id === 'string' && l.id ? l.id : `LOC-${Date.now().toString(36)}-${i}`,
        name: String(l.name ?? '').trim(),
        on: l.on !== false,
        ask: l.ask === true,
        ...(DEFAULT_LOCATIONS.some(d => d.id === l.id) ? { builtIn: true } : {}),
    }));
    if (next.some(l => !l.name)) throw new RuleError(LOCATION_MESSAGES.name, 400);
    const seen = new Set<string>();
    next.forEach(l => {
        const k = l.name.toLowerCase();
        if (seen.has(k)) throw new RuleError(LOCATION_MESSAGES.duplicate(l.name), 400);
        seen.add(k);
    });
    if (!next.some(l => l.on)) throw new RuleError(LOCATION_MESSAGES.oneOn, 400);
    const gone = DEFAULT_LOCATIONS.find(d => !next.some(l => l.id === d.id));
    if (gone) throw new RuleError(LOCATION_MESSAGES.builtIn(cur.find(c => c.id === gone.id)?.name ?? gone.name), 400);
    return next;
};

/** Stored locations in any shape (never saved: the defaults; built-in ones always present). */
export const locationsOf = (stored: WorkLocationSetting[] | undefined): WorkLocationSetting[] => {
    if (!Array.isArray(stored) || !stored.length) return DEFAULT_LOCATIONS;
    const missing = DEFAULT_LOCATIONS.filter(d => !stored.some(l => l.id === d.id));
    return [...stored.map(l => ({ ...l, ...(DEFAULT_LOCATIONS.some(d => d.id === l.id) ? { builtIn: true } : {}) })), ...missing];
};

export const extraApprovalFrom = (type: ApprovalSetupType, v: Partial<ExtraApproval> | undefined, cur: ExtraApproval, isPerson: (id: number) => boolean): ExtraApproval => {
    const by = v?.by === 'head' || (typeof v?.by === 'number' && isPerson(v.by)) ? v.by : cur.by;
    return {
        on: typeof v?.on === 'boolean' ? v.on : cur.on,
        when: v?.when === 'always' || v?.when === 'over' ? v.when : cur.when,
        threshold: whole(v?.threshold, 0, type === 'attendance' ? 24 * 60 : 200, cur.threshold),
        by,
    };
};

export const extraApprovalOf = (type: ApprovalSetupType, stored: Partial<ExtraApproval> | undefined) =>
    extraApprovalFrom(type, stored, DEFAULT_EXTRA_APPROVAL(type), () => true);

// ---- settings change log ----------------------------------------------------------------------------------------

/** Every setting the log names, by path. Paths not listed aren't logged (e.g. derived or bookkeeping fields). */
export const SETTING_LABEL: Record<string, string> = {
    attendanceOn: 'Attendance',
    timesheetOn: 'Timesheet',
    overtimeOn: 'Overtime',
    mode: 'How the company tracks time',
    attOffFrom: 'Attendance turns off from',
    attOffRanges: 'Attendance off periods',
    graceMinutes: 'Grace period after shift start (min)',
    halfDayThresholdMinutes: 'Half day if time at work is under',
    'attDeductions.late.on': 'Late check-in deduction',
    'attDeductions.late.every': 'Late check-in: count every',
    'attDeductions.late.days': 'Late check-in: days deducted',
    'attDeductions.late.as': 'Late check-in: taken as',
    'attDeductions.early.on': 'Early check-out deduction',
    'attDeductions.early.every': 'Early check-out: count every',
    'attDeductions.early.days': 'Early check-out: days deducted',
    'attDeductions.early.as': 'Early check-out: taken as',
    'attDeductions.early.grace': 'Early check-out grace (min)',
    'attDeductions.half.on': 'Half day deduction',
    'attDeductions.half.days': 'Half day: days deducted',
    'attDeductions.half.as': 'Half day: taken as',
    'attDeductions.absent.on': 'Absent deduction',
    'attDeductions.absent.days': 'Absent: days deducted',
    'attDeductions.absent.as': 'Absent: taken as',
    'attDeductions.runOut': 'When the leave runs out',
    'attDeductions.sameDay': 'More than one on the same day',
    'leavePolicy.lateOrder': 'Order of leave deductions',
    'punchEdit.in': 'Employees can edit the check-in time',
    'punchEdit.out': 'Employees can edit the check-out time',
    'autoOut.on': 'Auto check-out',
    'autoOut.at': 'Auto check-out time',
    attWindowDays: 'How far back employees can change attendance (days)',
    locations: 'Work locations',
    'level1.attendance': 'Attendance disputes: level 1',
    'level2.attendance': 'Attendance disputes: level 2',
    'level1.timesheet': 'Timesheets: level 1',
    'level2.timesheet': 'Timesheets: level 2',
    'level1.overtime': 'Overtime: level 1',
    'level2.overtime': 'Overtime: level 2',
    // PROTOTYPE-SETUP (Timesheet module): the timesheet rules (from next week), project codes and the Breaks switch.
    breakMinutes: 'Lunch break not logged (min)',
    tsEntry: 'Each timesheet entry has',
    tsOverlap: 'Overlapping times',
    tsRule: 'Check the hours',
    tsHrsFrom: 'Hours each day come from',
    tsFixedMin: 'Fixed hours a day',
    tsWeekMode: 'Weekly total',
    tsWeekMin: 'Hours a week',
    tsDayMinOn: 'Minimum each day',
    tsDayMinMin: 'Minimum hours each day',
    lunchIncl: 'Lunch break',
    projectsOn: 'Project codes',
    projReq: 'Project code on every entry',
    subOn: 'Sub codes',
    breaksOn: 'Employees record their breaks',
    projects: 'Projects',
    nonProj: 'Non-project codes',
    // PROTOTYPE-SETUP (Timesheet update): the two approval switches (timesheetApproval.enabled is derived from them).
    tsApprSubmit: 'Timesheet approval when submitted',
    tsApprChange: 'Timesheet approval for changes',
    tsAuto: 'Timesheet auto-submit',
    'timesheetApproval.submissionWeekday': 'Timesheet submit day',
    'timesheetApproval.submissionTime': 'Timesheet auto-submit time',
    'timesheetFiling.frequency': 'Timesheet submission',
    overtimeMinimumMinutes: 'Suggest overtime from (min extra)',
    // PROTOTYPE-SETUP (Timesheet update, part 2): how far back, reminders and the payroll cycle's week.
    tsWindow: 'How far back employees can log time (days)',
    remDue: 'Reminder before the deadline',
    remDueTime: 'Reminder time',
    remLate: 'Reminder when late',
    remLateDays: 'Late reminder after (days)',
    remAppr: 'Approver reminders',
    remApprDays: 'Approver reminder after (days)',
    weekStart: 'Payroll cycle: weeks start on',
};
(['attendance', 'timesheet', 'overtime'] as ApprovalSetupType[]).forEach(t => {
    const n = { attendance: 'Attendance disputes', timesheet: 'Timesheets', overtime: 'Overtime' }[t];
    SETTING_LABEL[`extraApproval.${t}.on`] = `${n}: extra approval`;
    SETTING_LABEL[`extraApproval.${t}.when`] = `${n}: extra approval when`;
    SETTING_LABEL[`extraApproval.${t}.threshold`] = `${n}: extra approval limit`;
    SETTING_LABEL[`extraApproval.${t}.by`] = `${n}: endorsed by`;
    SETTING_LABEL[`emailCc.${t}.on`] = `${n}: also email these people`;
    SETTING_LABEL[`emailCc.${t}.people`] = `${n}: people copied`;
});
// PROTOTYPE-SETUP (Timesheet update, part 2): timesheets have "Email notifications".
SETTING_LABEL['emailCc.timesheet.on'] = 'Timesheets: email notifications';
SETTING_LABEL['emailCc.timesheet.people'] = 'Timesheets: people emailed';

/** Which settings tab a path belongs to. */
export const settingTab = (path: string): SettingsLogEntry['tab'] => {
    if (path === 'breaksOn') return 'breaks';
    if (/^(projects|nonProj)$/.test(path)) return 'proj';
    if (/^(timesheetOn|breakMinutes|timesheetApproval|timesheetFiling|ts[A-Z]|lunchIncl|projectsOn|projReq|subOn|rem[A-Z]|weekStart$)/.test(path) || /\.timesheet(\.|$)/.test(path)) return 'ts';
    if (/^(overtimeOn|overtimeMinimumMinutes)/.test(path) || /\.overtime(\.|$)/.test(path)) return 'ot';
    if (/^(attendanceOn|mode|attOff|graceMinutes|halfDayThresholdMinutes|attDeductions|leavePolicy\.lateOrder|punchEdit|autoOut|attWindowDays|locations)/.test(path)) return 'att';
    if (/\.attendance(\.|$)/.test(path)) return 'att';
    return 'other';
};

type Flat = Record<string, unknown>;
const flatten = (o: unknown, prefix: string, out: Flat) => {
    if (o && typeof o === 'object' && !Array.isArray(o)) {
        Object.entries(o as Record<string, unknown>).forEach(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k, out));
    } else out[prefix] = o;
    return out;
};

/** A value as the log shows it. */
export const logValue = (path: string, v: unknown, names: { person: (id: number) => string; leaveType: (id: string) => string }): string => {
    if (v === null || v === undefined || v === '') return '—';
    if (path === 'lunchIncl') return v ? 'Included in the hours' : 'Not included';
    if (typeof v === 'boolean') return v ? 'On' : 'Off';
    if (['halfDayThresholdMinutes', 'tsFixedMin', 'tsWeekMin', 'tsDayMinMin'].includes(path)) return `${Number(v) / 60} h`;
    if (path === 'tsWeekMode') return v === 'total' ? 'A fixed total' : 'Hours a day × working days';
    if (path === 'timesheetFiling.frequency') return { DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly' }[String(v)] ?? String(v);
    if (path === 'tsEntry') return v === 'hours' ? 'Hours only' : 'Start and end time';
    if (path === 'tsRule') return v === 'week' ? 'Across the week' : 'Every day';
    if (path === 'tsHrsFrom') return v === 'fixed' ? 'A fixed number' : 'Each employee’s shift';
    if (path === 'projReq') return v === 'optional' ? 'Optional' : 'Required';
    if (path === 'tsWindow') return Number(v) ? `${v} days` : 'No limit';
    if (path === 'weekStart') return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][Number(v)] ?? String(v);
    if ((path === 'projects' || path === 'nonProj') && Array.isArray(v)) {
        return (
            (v as { code: string; name: string; archived?: boolean; subs?: unknown[] }[])
                .map(p => `${p.code} · ${p.name}${p.archived ? ' (archived)' : ''}${p.subs?.length ? ` (${p.subs.length} sub code${p.subs.length === 1 ? '' : 's'})` : ''}`)
                .join(', ') || '—'
        );
    }
    if (/(\.at|Time)$/.test(path) && typeof v === 'string' && /^\d\d:\d\d$/.test(v)) return displayTime(v);
    if (/\.as$/.test(path)) return v === 'lop' ? 'Loss of pay' : 'Leave';
    if (path === 'attDeductions.runOut') return v === 'lop' ? 'Loss of pay' : 'Negative balance';
    if (path === 'attDeductions.sameDay') return v === 'larger' ? 'Only the larger one' : 'All of them';
    if (/\.when$/.test(path)) return v === 'always' ? 'Every request' : 'Only bigger ones';
    if (/\.by$/.test(path)) return v === 'head' ? 'Department head' : names.person(Number(v));
    if (/^level[12]\./.test(path) && typeof v === 'string') {
        if (v === 'MANAGER') return 'Reporting manager';
        if (v === 'NONE') return 'None';
        if (v.startsWith('person:')) return names.person(Number(v.slice(7)));
        return 'Admin / HR';
    }
    if (path === 'leavePolicy.lateOrder' && Array.isArray(v)) return v.map(id => names.leaveType(String(id))).join(', ') || '—';
    if (path === 'timesheetFiling.fields' && typeof v === 'object') {
        const f = v as Record<string, boolean>;
        const fieldNames: Record<string, string> = { projectCode: 'Project code', startTime: 'Start time', endTime: 'End time', duration: 'Duration' };
        return (
            Object.keys(fieldNames)
                .filter(k => f[k])
                .map(k => fieldNames[k])
                .join(', ') || '—'
        );
    }
    if (path === 'locations' && Array.isArray(v)) return (v as WorkLocationSetting[]).map(l => `${l.name}${l.on ? '' : ' (off)'}${l.ask ? ' (asks for a name)' : ''}`).join(', ');
    if (path === 'attOffRanges' && Array.isArray(v)) return (v as DateRange[]).map(r => `${r.from === '0000-01-01' ? 'before' : r.from}–${r.to ?? 'now'}`).join(', ') || '—';
    if (/emailCc\.\w+\.people/.test(path) && Array.isArray(v)) return v.filter(Boolean).map(id => names.person(Number(id))).join(', ') || 'No one';
    if (Array.isArray(v)) return v.map(x => (x && typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ') || '—';
    return String(v);
};

/** Whole-value paths (compared as one setting, not field by field). */
const WHOLE = ['locations', 'attOffRanges', 'leavePolicy.lateOrder', 'timesheetFiling.projectCodes', 'timesheetFiling.fields', 'projects', 'nonProj'];

/** The changes between two settings objects, as log entries (only settings the log names). */
export const settingsChanges = (
    before: Partial<AtsSettings>,
    after: Partial<AtsSettings>,
    meta: { at: string; by: string; names: { person: (id: number) => string; leaveType: (id: string) => string } }
): SettingsLogEntry[] => {
    const pick = (s: Partial<AtsSettings>) => {
        const flat = flatten(s, '', {});
        WHOLE.forEach(w => {
            Object.keys(flat)
                .filter(k => k.startsWith(`${w}.`))
                .forEach(k => delete flat[k]);
            const [a, b] = w.split('.');
            const v = b ? (s as Record<string, Record<string, unknown> | undefined>)[a]?.[b] : (s as Record<string, unknown>)[a];
            if (v !== undefined) flat[w] = v;
        });
        return flat;
    };
    const a = pick(before);
    const b = pick(after);
    return Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
        .filter(k => SETTING_LABEL[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
        .map((key, i) => ({
            id: `SL-${meta.at}-${i}`,
            at: meta.at,
            tab: settingTab(key),
            key,
            label: SETTING_LABEL[key],
            before: logValue(key, a[key], meta.names),
            after: logValue(key, b[key], meta.names),
            by: meta.by,
        }));
};

/**
 * Adds new entries to the log (newest first). Typing in a field makes many small changes: an entry for the same
 * setting by the same person in the same minute updates the last one (and disappears if it's back where it started).
 */
export const mergeLog = (log: SettingsLogEntry[], entries: SettingsLogEntry[], max = 300): SettingsLogEntry[] => {
    let out = log.slice();
    entries.forEach(e => {
        const same = out.findIndex(x => x.key === e.key && x.by === e.by && x.at.slice(0, 16) === e.at.slice(0, 16));
        if (same >= 0 && out.slice(0, same).every(x => x.at.slice(0, 16) === e.at.slice(0, 16))) {
            const merged = { ...out[same], after: e.after, at: e.at };
            out = merged.before === merged.after ? out.filter((_, i) => i !== same) : out.map((x, i) => (i === same ? merged : x));
            return;
        }
        out = [e, ...out];
    });
    return out.slice(0, max);
};

// ---- order of leave deductions ----------------------------------------------------------------------------------

/**
 * PROTOTYPE-SETUP (Attendance module: Payroll settings → Attendance → Order of leave deductions): a numbered list of
 * leave types. Move one up / down, remove one (at least one stays), add a type not in the list.
 */
export const moveInOrder = (order: string[], i: number, by: -1 | 1) => {
    const j = i + by;
    if (i < 0 || i >= order.length || j < 0 || j >= order.length) return order;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
};
export const removeFromOrder = (order: string[], i: number) => (order.length <= 1 ? order : order.filter((_, k) => k !== i));
export const addToOrder = (order: string[], id: string) => (!id || order.includes(id) ? order : [...order, id]);
/** Leave types that can still be added (active, with a balance, not in the list). */
export const addableToOrder = <T extends { id: string; active: boolean; kind?: string }>(order: string[], types: T[]) =>
    types.filter(t => t.active && t.kind !== 'event' && !order.includes(t.id));
