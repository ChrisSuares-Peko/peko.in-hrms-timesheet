// PROTOTYPE-SETUP (Attendance module): the attendance download — the same popup for the employee (themself), the
// manager (whole team / one / chosen employees) and HR (everyone). Daily records or Monthly summary, for a range.
//   daily ..... one row per person per day employed: shift, check-in, "Edited by employee", check-out (auto), breaks,
//               hours, location, status
//   summary ... one row per person: working days, present, late, left early, missing check-out, auto check-outs, half
//               days, absent, on leave, holidays, worked on off days, leave deducted, loss of pay days, payable days
import type { AttendanceExport, AttendanceExportKind } from '@src/domains/attendanceTimesheet/types';
import { DAY_STATUS_LABEL, RuleError, addDays, displayTime, formatDuration, isWeeklyOff } from '@src/prototype/rules/attendance';
import { monthSummary } from '@src/prototype/rules/attendanceEngine';

import { leaveViewOf } from './atsLeave';
import { lifeOf } from './atsRequests';
import { attendanceDay, getSettings, publicHolidayOn, scheduleOf } from './atsStore';
import { MockEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 370;

export const DAILY_COLUMNS = ['Employee ID', 'Employee', 'Date', 'Shift', 'Check-in', 'Check-in location', 'Edited by employee', 'Check-out', 'Check-out location', 'Breaks', 'Hours', 'Location', 'Status'];
export const SUMMARY_COLUMNS = [
    'Employee ID',
    'Employee',
    'Working days',
    'Present',
    'Late',
    'Left early',
    'Missing check-out',
    'Auto check-outs',
    'Half days',
    'Absent',
    'On leave',
    'Holidays',
    'Worked on off days',
    'Leave deducted',
    'Loss of pay days',
    'Payable days',
];

/** "6:30 PM (+1) (auto)" / "Missing" / "". */
const outText = (a: { checkOut: string | null; outDays: number; auto?: boolean; status: string }) => {
    if (a.checkOut) return `${displayTime(a.checkOut)}${a.outDays ? ` (+${a.outDays})` : ''}${a.auto ? ' (auto)' : ''}`;
    return a.status === 'missing-check-out' ? 'Missing' : '';
};

const datesBetween = (from: string, to: string) => {
    const out: string[] = [];
    for (let d = from; d <= to && out.length < MAX_DAYS; d = addDays(d, 1)) out.push(d);
    return out;
};

/** Employed on the date: joining date … last working day. */
const employedOn = (mode: DataMode, e: MockEmployee, d: string) => {
    const life = lifeOf(mode, e);
    return d >= life.dateOfJoin && (!life.exitDate || d <= life.exitDate);
};

/** The month (or range) for payroll, per person. */
export const summaryRow = (mode: DataMode, e: MockEmployee, from: string, to: string) => {
    const days = datesBetween(from, to).map(d => {
        const a = attendanceDay(mode, e, d);
        const { weeklyOff } = scheduleOf(mode, e, d);
        const employed = employedOn(mode, e, d);
        return { date: d, status: a.status, employed, working: employed && !isWeeklyOff(d, { weeklyOff }) && !publicHolidayOn(mode, d), auto: a.auto, halfLeave: a.halfLeave, earlyMinutes: a.earlyMinutes };
    });
    const deductions = leaveViewOf(mode, e).lateDeductions.filter(x => x.date >= from && x.date <= to && x.state !== 'reversed');
    const leave = deductions.filter(x => x.from !== 'LOP').reduce((s, x) => s + x.days, 0);
    const lop = deductions.filter(x => x.from === 'LOP').reduce((s, x) => s + x.days, 0);
    return monthSummary(days, { leave, lop });
};

export const attendanceExport = (mode: DataMode, people: MockEmployee[], kind: AttendanceExportKind, from: string, to: string): AttendanceExport => {
    if (!DATE.test(from) || !DATE.test(to) || to < from) throw new RuleError('Pick a date range.', 400);
    if (!people.length) throw new RuleError('Pick at least one employee.', 400);
    const settings = getSettings(mode);
    const locName = (id: string) => settings.locations.find(l => l.id === id)?.name ?? id;
    if (kind === 'summary') {
        const rows = people.map(e => {
            const s = summaryRow(mode, e, from, to);
            return [
                e.employeeId,
                e.fullName,
                s.workingDays,
                s.present,
                s.late,
                s.leftEarly,
                s.missingCheckOut,
                s.autoCheckOuts,
                s.halfDays,
                s.absent,
                s.onLeave,
                s.holidays,
                s.workedOffDays,
                s.leaveDeducted,
                s.lopDays,
                s.payableDays,
            ];
        });
        return { kind, from, to, columns: SUMMARY_COLUMNS, rows };
    }
    const rows: (string | number)[][] = [];
    people.forEach(e =>
        datesBetween(from, to)
            .filter(d => employedOn(mode, e, d))
            .forEach(d => {
                const a = attendanceDay(mode, e, d);
                const brk = a.breaks.reduce((s, b) => s + (b.end ? Math.max(0, Number(b.end.slice(0, 2)) * 60 + Number(b.end.slice(3)) - (Number(b.start.slice(0, 2)) * 60 + Number(b.start.slice(3)))) : 0), 0);
                const edited = [a.inEdited ? `Check-in (recorded ${displayTime(a.inEdited)})` : '', a.outEdited ? `Check-out (recorded ${displayTime(a.outEdited)})` : ''].filter(Boolean).join('; ');
                rows.push([
                    e.employeeId,
                    e.fullName,
                    d,
                    a.shiftText ?? '',
                    a.checkIn ? displayTime(a.checkIn) : '',
                    a.inLocationText ?? '',
                    edited,
                    outText(a),
                    a.outLocationText ?? '',
                    brk ? formatDuration(brk) : '',
                    a.checkOut ? formatDuration(a.minutesAtWork) : '',
                    (a.locations ?? []).map(l => `${locName(l.location)}${l.client ? ` (${l.client})` : ''}`).join(' → '),
                    a.label && !['present', 'late'].includes(a.status) ? a.label : DAY_STATUS_LABEL[a.status],
                ]);
            })
    );
    return { kind, from, to, columns: DAILY_COLUMNS, rows };
};
