// PROTOTYPE-SETUP (Attendance module): work days, weekly offs and shift timings ("payroll cycle settings"),
// effective-dated. The company has a schedule from a date; an employee can have their own changes from a date. A
// change applies from today or later, so earlier days keep the shift they had (never recalculated). Only changes that
// haven't started yet can be removed.
import { RuleError, WEEKDAYS, shiftText } from '@src/prototype/rules/attendance';
import { type ShiftEntry, addShiftEntry, shiftChangeProblem } from '@src/prototype/rules/attendanceEngine';

import { lifeOf } from './atsRequests';
import { atsSettings, atsWorkSchedule, employeesFor, getSettings, nowIso, personRef, pushSettingsLog, scheduleOf, today, workScheduleOf } from './atsStore';
import { findEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

const entryFrom = (b: Partial<ShiftEntry> | undefined): ShiftEntry => ({
    from: String(b?.from ?? ''),
    shift: { start: String(b?.shift?.start ?? ''), end: String(b?.shift?.end ?? '') },
    weeklyOff: Array.isArray(b?.weeklyOff) ? WEEKDAYS.filter(d => b!.weeklyOff!.includes(d)) : [],
});

/** The schedule for the settings card and Payroll → Attendance → Shift schedule. */
export const workScheduleView = (mode: DataMode) => {
    const t = today();
    const ws = workScheduleOf(mode);
    const employees = employeesFor(mode)
        .filter(e => {
            const exit = lifeOf(mode, e).exitDate;
            return !exit || exit >= t;
        })
        .map(e => {
            const on = scheduleOf(mode, e, t);
            const own = ws.employees[e.id] ?? [];
            const since = [...own, ...ws.company].filter(h => h.from <= t).sort((a, b) => a.from.localeCompare(b.from)).pop()?.from ?? null;
            return {
                employee: personRef(e),
                shift: on.shift,
                shiftText: shiftText(on.shift),
                weeklyOff: on.weeklyOff,
                since: since && since > '0000-01-01' ? since : null,
                own,
                upcoming: [...own.filter(h => h.from > t)],
            };
        });
    return { company: ws.company, employees, today: t };
};

const entryText = (e: ShiftEntry) => `${shiftText(e.shift)}, off ${e.weeklyOff.map(d => d.charAt(0) + d.slice(1, 3).toLowerCase()).join(', ') || 'none'}, from ${e.from}`;

/** Saves the schedule and logs the change (Attendance tab's change log: shifts decide every attendance day). */
const save = (mode: DataMode, next: { company: ShiftEntry[]; employees: Record<number, ShiftEntry[]> }, label: string, before: string, after: string) => {
    atsWorkSchedule.set(mode, next);
    // The company shift in force today stays in the settings too, for the readers that use it.
    const t = today();
    const cur = [...next.company].filter(h => h.from <= t).sort((a, b) => a.from.localeCompare(b.from)).pop();
    if (cur) atsSettings.update(mode, s => ({ ...s, shift: cur.shift, weeklyOff: cur.weeklyOff }));
    const at = nowIso();
    pushSettingsLog(mode, [{ id: `SL-${at}-shift`, at, tab: 'att', key: `shift.${label}`, label: label === 'company' ? 'Company shift' : `Shift: ${label}`, before: before || '—', after: after || 'Removed', by: 'Admin / HR' }]);
    return workScheduleView(mode);
};

/** The company's work days and shift, from a date (today or later). */
export const addCompanyShift = (mode: DataMode, body: Partial<ShiftEntry> | undefined) => {
    const e = entryFrom(body);
    const problem = shiftChangeProblem(e, today());
    if (problem) throw new RuleError(problem, 400);
    const ws = workScheduleOf(mode);
    getSettings(mode);
    return save(mode, { ...ws, company: addShiftEntry(ws.company, e) }, 'company', '', entryText(e));
};

/** An employee's own shift, from a date (today or later). */
export const addEmployeeShift = (mode: DataMode, employeeId: string, body: Partial<ShiftEntry> | undefined) => {
    const emp = findEmployee(employeeId) ?? employeesFor(mode).find(x => String(x.id) === employeeId);
    if (!emp) throw new RuleError('Employee not found.', 404);
    const e = entryFrom(body);
    const problem = shiftChangeProblem(e, today());
    if (problem) throw new RuleError(problem, 400);
    const ws = workScheduleOf(mode);
    return save(mode, { ...ws, employees: { ...ws.employees, [emp.id]: addShiftEntry(ws.employees[emp.id] ?? [], e) } }, emp.fullName, '', entryText(e));
};

/** Removes a change that hasn't started yet (company, or one employee's). */
export const removeShiftChange = (mode: DataMode, body: { employeeId?: number | null; from?: string } | undefined) => {
    const from = String(body?.from ?? '');
    if (!from || from <= today()) throw new RuleError('Only a change that hasn’t started yet can be removed.', 400);
    const ws = workScheduleOf(mode);
    if (body?.employeeId) {
        const id = body.employeeId;
        const old = (ws.employees[id] ?? []).find(h => h.from === from);
        const list = (ws.employees[id] ?? []).filter(h => h.from !== from);
        const name = employeesFor(mode).find(x => x.id === id)?.fullName ?? `#${id}`;
        return save(mode, { ...ws, employees: { ...ws.employees, [id]: list } }, name, old ? entryText(old) : from, '');
    }
    const old = ws.company.find(h => h.from === from);
    return save(mode, { ...ws, company: ws.company.filter(h => h.from !== from) }, 'company', old ? entryText(old) : from, '');
};
