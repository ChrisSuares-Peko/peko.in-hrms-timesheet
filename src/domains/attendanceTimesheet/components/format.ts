// PROTOTYPE-SETUP: ESS Service 1 — display helpers shared by every Attendance & Timesheet screen. Durations and
// times come from the rules module so labels match the rules everywhere.
import dayjs from 'dayjs';

import { periodLabel } from '@src/prototype/rules/timesheetFiling';

import type { DayStatus, TimesheetStatus } from '../types';

export { DAY_STATUS_LABEL, displayTime, displayTimeOn, entryTimeText, formatDuration, shortTime } from '@src/prototype/rules/attendance';

/** "Wed, 23 Sep" */
export const fmtDay = (iso: string) => dayjs(iso).format('ddd, D MMM');
/** "23 Sep 2026" */
export const fmtDate = (iso: string) => dayjs(iso).format('D MMM YYYY');
/** "Week of 21 Sep" */
export const fmtWeek = (weekStart: string) => `Week of ${dayjs(weekStart).format('D MMM')}`;
/**
 * PROTOTYPE-SETUP (Timesheet filing): a filing period — "12–18 Oct 2026", "Thu, 15 Oct 2026", "October 2026". Without
 * an end, the Monday–Sunday week.
 */
export const fmtPeriod = (start: string, end?: string) => periodLabel(start, end ?? dayjs(start).add(6, 'day').format('YYYY-MM-DD'));
/** "21–27 Sep 2026" */
export const fmtWeekRange = (weekStart: string) => {
    const s = dayjs(weekStart);
    const e = s.add(6, 'day');
    return s.month() === e.month()
        ? `${s.format('D')}–${e.format('D MMM YYYY')}`
        : `${s.format('D MMM')} – ${e.format('D MMM YYYY')}`;
};
/** "7 Oct, 10:42 AM" for ISO timestamps (12-hour — HR rules, Slice 5) */
export const fmtStamp = (iso: string) => dayjs(iso).format('D MMM, h:mm A');

/** Status tag colours per day status (antd preset names, mapped onto the Peko pairs by StatusTag). */
export const DAY_STATUS_COLOR: Record<DayStatus, string> = {
    present: 'success',
    late: 'warning',
    'half-day': 'orange',
    absent: 'error',
    'on-leave': 'purple',
    holiday: 'purple',
    'weekly-off': 'default',
    'worked-off-day': 'geekblue',
    'not-checked-in': 'default',
    upcoming: 'default',
    'left-early': 'warning',
    'missing-check-out': 'error',
    'not-on-ess': 'default',
    none: 'default',
};

/**
 * Period status label + antd Tag colour. PROTOTYPE-SETUP (Final batch, Slice 1): Draft → With manager → With Payroll →
 * Approved; Update requested.
 */
export const WEEK_STATUS: Record<TimesheetStatus, { label: string; color: string }> = {
    DRAFT: { label: 'Draft', color: 'default' },
    SUBMITTED: { label: 'With manager', color: 'processing' },
    // PROTOTYPE-SETUP (Timesheet update, part 2): the extra approval step.
    WITH_ENDORSER: { label: 'With endorser', color: 'processing' },
    WITH_PAYROLL: { label: 'With Payroll', color: 'processing' },
    APPROVED: { label: 'Approved', color: 'success' },
    // PROTOTYPE-SETUP (My team, Slice 1): "Ask for update" — back with the employee (either level).
    // PROTOTYPE-SETUP (Design update): update requested is the warning pair.
    SENT_BACK: { label: 'Update requested', color: 'warning' },
};
