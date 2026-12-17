// PROTOTYPE-SETUP (Timesheet module): defaults for the timesheet settings. No imports besides types, so both the
// settings defaults (./attendance.ts) and the timesheet engine (./timesheetEngine.ts) can use them without a cycle.
import type { TsCode, TsProject, TsRules } from '@src/domains/attendanceTimesheet/types';

/**
 * Start and end times, no overlaps, checked every day, hours from the shift, lunch included (60 min when not). Across
 * the week: hours a day × working days (a fixed total defaults to 45h), no daily minimum (8h when turned on).
 */
export const TS_DEFAULT_RULES: TsRules = {
    tsEntry: 'time',
    tsOverlap: false,
    tsRule: 'day',
    tsHrsFrom: 'shift',
    tsFixedMin: 540,
    tsWeekMode: 'perday',
    tsWeekMin: 2700,
    tsDayMinOn: false,
    tsDayMinMin: 480,
    lunchIncl: true,
    breakMinutes: 60,
};

/**
 * PROTOTYPE-SETUP (Timesheet update, part 2): how far back employees can log or change time (30 days), the reminders
 * (before the deadline at 5:00 PM, late and approvers every 2 days) and the payroll cycle's first weekday (Monday).
 */
export const TS_EXTRA_DEFAULTS = {
    tsWindow: 30,
    remDue: true,
    remDueTime: '17:00',
    remLate: true,
    remLateDays: 2,
    remAppr: true,
    remApprDays: 2,
    weekStart: 1,
};

/** The keys that apply from next week (the rest apply straight away). */
export const TS_DATED_KEYS = [
    'tsEntry',
    'tsOverlap',
    'tsRule',
    'tsHrsFrom',
    'tsFixedMin',
    'tsWeekMode',
    'tsWeekMin',
    'tsDayMinOn',
    'tsDayMinMin',
    'lunchIncl',
    'breakMinutes',
] as const;

/** Break · Admin · Training. BREAK can't be removed. */
export const DEFAULT_NON_PROJECT: TsCode[] = [
    { code: 'BREAK', name: 'Break' },
    { code: 'ADMIN', name: 'Admin' },
    { code: 'TRAINING', name: 'Training' },
];

/** The prototype's demo projects (two with sub codes; 00001 / 00005 / 00006 repeat under both). */
export const DEMO_PROJECTS: TsProject[] = [
    {
        code: '12301',
        name: 'Project Peko',
        archived: false,
        subs: [
            { code: '00001', name: 'Product management' },
            { code: '00002', name: 'Project management' },
            { code: '00003', name: 'Bank reconciliation' },
            { code: '00004', name: 'Testing' },
            { code: '00005', name: 'QA testing' },
            { code: '00006', name: 'Developing' },
        ],
    },
    {
        code: '12302',
        name: 'Project Zoho',
        archived: false,
        subs: [
            { code: '00001', name: 'Product management' },
            { code: '00005', name: 'QA testing' },
            { code: '00006', name: 'Developing' },
        ],
    },
    { code: 'PAY-V2', name: 'Payroll v2', archived: false, subs: [] },
    { code: 'ESS-APP', name: 'ESS mobile app', archived: false, subs: [] },
    { code: 'CLIENT-BL', name: 'Brightline integration', archived: false, subs: [] },
    { code: 'INTERNAL', name: 'Internal / meetings', archived: false, subs: [] },
];

/** Readable names for the codes the earlier project-code list (and the seeded entries) used. */
export const LEGACY_PROJECT_NAMES: Record<string, string> = {
    'PAY-101': 'Payments',
    'INV-220': 'Invoicing',
    'NTF-310': 'Notifications',
    'ENG-OPS': 'Engineering operations',
    'SAL-120': 'Sales pipeline',
    'OPS-210': 'Operations',
    'FIN-300': 'Finance close',
    'HR-110': 'People operations',
    'LDR-001': 'Leadership',
};
