// PROTOTYPE-SETUP (Attendance module): Payroll → Attendance (HR / Admin).
//   daily log ....... one day for everyone employed on it: shift, check-in / out (edited, auto, missing), breaks, hours,
//                     location, status; counts for the filters (All · Present · Late · Half day · Absent · On leave ·
//                     Yet to check in · Left early · Missing check-out · Auto checked out); by department
//   monthly summary . everyone employed some day in the month: the month grid (codes, auto / edited markers, Late ·
//                     Early · Missing) and the payroll table (working days … payable days)
//   day record ...... times, breaks, locations, disputes and the day's audit trail
//   export .......... the shared download, for everyone / a department / chosen people
// HR can't mark or edit attendance here: only disputes (Requests) and the bulk upload change it.
import type { AdminAttendanceDay, AdminAttendanceMonth, AdminDayRecord, AttendanceExportKind } from '@src/domains/attendanceTimesheet/types';
import { RuleError, monthDates, trailLabel } from '@src/prototype/rules/attendance';

import { attendanceExport, summaryRow } from './atsAttendanceExport';
import { lifeOf } from './atsRequests';
import { attendanceDay, correctionsOf, employeesFor, getSettings, personRef, recordOf, today } from './atsStore';
import { MockEmployee, findEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

const employedOn = (mode: DataMode, e: MockEmployee, d: string) => {
    const life = lifeOf(mode, e);
    return d >= life.dateOfJoin && (!life.exitDate || d <= life.exitDate);
};

const inDept = (e: MockEmployee, dept?: string) => !dept || e.department === dept;

const FILTERS = ['present', 'late', 'half', 'absent', 'leave', 'yet', 'early', 'missing', 'auto'] as const;
type Filter = (typeof FILTERS)[number];

/** Which daily-log filters a day falls under. */
const filtersOf = (d: ReturnType<typeof attendanceDay>): Filter[] => {
    const out: Filter[] = [];
    if (['present', 'late', 'left-early', 'worked-off-day'].includes(d.status) || (d.checkIn && d.status !== 'missing-check-out' && d.status !== 'on-leave' && d.status !== 'half-day')) out.push('present');
    if (d.status === 'late') out.push('late');
    if (d.status === 'half-day') out.push('half');
    if (d.status === 'absent') out.push('absent');
    if (d.status === 'on-leave') out.push('leave');
    if (d.status === 'not-checked-in') out.push('yet');
    if (d.status === 'left-early' || (d.earlyMinutes ?? 0) > 0) out.push('early');
    if (d.status === 'missing-check-out') out.push('missing');
    if (d.auto) out.push('auto');
    return [...new Set(out)];
};

export const adminAttendanceDay = (mode: DataMode, date: string, dept?: string): AdminAttendanceDay => {
    const settings = getSettings(mode);
    const people = employeesFor(mode).filter(e => inDept(e, dept) && employedOn(mode, e, date));
    const rows = people.map(e => {
        const d = attendanceDay(mode, e, date);
        return {
            employee: personRef(e),
            shiftText: d.shiftText ?? '',
            status: d.status,
            label: d.label ?? '',
            checkIn: d.checkIn,
            checkOut: d.checkOut,
            outDays: d.outDays,
            inEdited: d.inEdited ?? null,
            outEdited: d.outEdited ?? null,
            auto: Boolean(d.auto),
            breakMinutes: d.breakMinutes,
            minutesAtWork: d.checkOut ? d.minutesAtWork : 0,
            location: (d.locations ?? []).map(l => `${settings.locations.find(x => x.id === l.location)?.name ?? l.location}${l.client ? ` (${l.client})` : ''}`).join(' → '),
            filters: filtersOf(d),
        };
    });
    const counts = Object.fromEntries(FILTERS.map(f => [f, rows.filter(r => r.filters.includes(f)).length])) as Record<Filter, number>;
    return { date, today: today(), rows, counts: { all: rows.length, ...counts }, departments: [...new Set(employeesFor(mode).map(e => e.department as string))].sort() };
};

/**
 * The month for payroll. `only` limits it to some people (My team → Team attendance reuses this view for the manager's
 * team, with no department filter).
 */
export const adminAttendanceMonth = (mode: DataMode, month: string, dept?: string, only?: number[]): AdminAttendanceMonth => {
    const dates = monthDates(month);
    const t = today();
    const people = employeesFor(mode).filter(e => (!only || only.includes(e.id)) && inDept(e, dept) && dates.some(d => employedOn(mode, e, d)));
    const to = dates[dates.length - 1] < t ? dates[dates.length - 1] : t;
    return {
        month,
        today: t,
        dates,
        monthToDate: month === t.slice(0, 7),
        departments: only ? [] : [...new Set(employeesFor(mode).map(e => e.department as string))].sort(),
        rows: people.map(e => {
            const days = dates.map(d => {
                const a = attendanceDay(mode, e, d);
                return { date: d, status: a.status, label: a.label ?? '', auto: Boolean(a.auto), edited: Boolean(a.inEdited || a.outEdited), open: a.open, early: (a.earlyMinutes ?? 0) > 0 };
            });
            const upTo = days.filter(d => d.date <= t);
            return {
                employee: personRef(e),
                shiftText: attendanceDay(mode, e, to).shiftText ?? '',
                days,
                late: upTo.filter(d => d.status === 'late').length,
                early: upTo.filter(d => d.early).length,
                missing: upTo.filter(d => d.status === 'missing-check-out').length,
                summary: summaryRow(mode, e, dates[0], to < dates[0] ? dates[0] : to),
            };
        }),
    };
};

export const adminDayRecord = (mode: DataMode, employeeId: string, date: string): AdminDayRecord => {
    const e = findEmployee(employeeId) ?? employeesFor(mode).find(x => String(x.id) === employeeId);
    if (!e) throw new RuleError('Employee not found.', 404);
    const d = attendanceDay(mode, e, date);
    const rec = recordOf(mode, e, date);
    const settings = getSettings(mode);
    return {
        employee: personRef(e),
        date,
        day: d,
        source: rec?.source ?? null,
        uploadFile: rec?.uploadFile ?? null,
        locations: (d.locations ?? []).map(l => ({ at: l.at, name: settings.locations.find(x => x.id === l.location)?.name ?? l.location, ...(l.client ? { client: l.client } : {}) })),
        disputes: correctionsOf(mode, e)
            .filter(c => c.date === date)
            .map(c => ({ id: c.id, requested: c.requested, recorded: c.current, reason: c.reason, statusLabel: trailLabel(c.trail), at: c.createdAt })),
        audit: [...(rec?.audit ?? [])].reverse(),
    };
};

/** HR's download: everyone, a department, or chosen people. */
export const adminAttendanceExport = (mode: DataMode, q: { kind: AttendanceExportKind; from: string; to: string; dept?: string; ids?: number[] }) => {
    const people = employeesFor(mode).filter(e => inDept(e, q.dept) && (!q.ids?.length || q.ids.includes(e.id)));
    return attendanceExport(mode, people, q.kind, q.from, q.to);
};

/** Everyone who has joined, for HR's download picker. */
export const adminAttendancePeople = (mode: DataMode) => employeesFor(mode).filter(e => lifeOf(mode, e).dateOfJoin <= today()).map(personRef);
