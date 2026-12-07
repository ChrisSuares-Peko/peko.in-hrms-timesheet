// PROTOTYPE-SETUP (Attendance module): attendance disputes (the corrections collection; "dispute" in the UI).
//   chain .......... Level 1 → optional extra approval (endorsement) → Level 2, per Payroll settings → Attendance. The
//                    endorsement applies to every dispute, or only when the times change by more than N minutes (a
//                    missed check-in or check-out always counts); skipped when the endorser is Level 1 or the employee
//   notifications .. the approver at each level (email + in-app; Admin / HR for a team step), the employee when it's
//                    decided or sent back, and email copies to "Also email these people"
//   audit .......... raising, editing (the old request is deleted and a new one starts again at Level 1) and the
//                    decision go into the day's audit trail
import dayjs from 'dayjs';

import type { ApprovalSetupType, ApprovalTrail, AttendanceCorrection, CorrectionTimes } from '@src/domains/attendanceTimesheet/types';
import { pendingStep } from '@src/prototype/rules/attendance';
import { disputeChangeMinutes, extraApplies } from '@src/prototype/rules/attendanceEngine';
import { departmentHead, withEndorsement } from '@src/prototype/rules/leave';

import { atsEmailLog, pushNote } from './atsInbox';
import { employeesFor, getSettings, nowIso, recordOf, saveRecord } from './atsStore';
import { MockEmployee, findEmployee } from '../data/employees';
import type { DataMode } from '../envelope';

const dayDm = (d: string) => dayjs(d).format('ddd D MMM');

/** The endorser for a request type: the employee's department head, or the person set. */
export const endorserOf = (mode: DataMode, e: MockEmployee, type: ApprovalSetupType): { id: number; name: string } | null => {
    const { by } = getSettings(mode).extraApproval[type];
    if (by !== 'head') {
        const p = employeesFor(mode).find(x => x.id === by);
        return p ? { id: p.id, name: p.fullName } : null;
    }
    const people = employeesFor(mode).map(x => ({ id: x.id, department: x.department as string, managerId: x.managerEmployeeId ? findEmployee(x.managerEmployeeId)?.id ?? null : null, name: x.fullName }));
    const head = departmentHead(people, e.department);
    return head ? { id: head.id, name: head.name } : null;
};

/** The endorser for attendance disputes. */
export const attendanceEndorser = (mode: DataMode, e: MockEmployee) => endorserOf(mode, e, 'attendance');

/**
 * PROTOTYPE-SETUP (Attendance module: Payroll settings → Overtime): the overtime chain plus the endorsement for longer
 * overtime (every request, or more than N hours).
 */
export const withOvertimeEndorsement = (mode: DataMode, e: MockEmployee, trail: ApprovalTrail, minutes: number) => {
    const steps = trail.steps.filter(s => !s.endorsement);
    const base = steps.length === trail.steps.length ? trail : { ...trail, steps };
    return extraApplies(getSettings(mode).extraApproval.overtime, minutes / 60) ? withEndorsement(base, endorserOf(mode, e, 'overtime'), e.id) : base;
};

/** The dispute's chain: the attendance approvers, plus the endorsement when the change is big enough. */
export const withDisputeEndorsement = (mode: DataMode, e: MockEmployee, trail: ApprovalTrail, current: CorrectionTimes, requested: CorrectionTimes) => {
    const steps = trail.steps.filter(s => !s.endorsement);
    const base = steps.length === trail.steps.length ? trail : { ...trail, steps };
    const x = getSettings(mode).extraApproval.attendance;
    return extraApplies(x, disputeChangeMinutes(current, requested)) ? withEndorsement(base, attendanceEndorser(mode, e), e.id) : base;
};

/** Email copies to "Also email these people" (email only; never the employee or someone already emailed). */
const copies = (mode: DataMode, subject: string, skip: (number | 'HR')[]) => {
    const cc = getSettings(mode).emailCc.attendance;
    if (!cc.on) return;
    const at = nowIso();
    cc.people
        .filter((p): p is number => p !== null && !skip.includes(p))
        .forEach(to => atsEmailLog.update(mode, list => [...list, { to, subject, at, status: 'sent' as const, copy: true }]));
};

/**
 * Tells whoever the dispute is waiting with (raised, edited, approved at a level), or the employee (approved, rejected,
 * sent back). Email + in-app; copies to "Also email these people".
 */
export const notifyDispute = (mode: DataMode, c: AttendanceCorrection, event: 'waiting' | 'approved' | 'rejected' | 'update') => {
    const e = findEmployee(c.employeeId);
    if (!e) return;
    const d = dayDm(c.date);
    if (event === 'waiting') {
        const step = pendingStep(c.trail);
        if (!step) return;
        const to: number | 'HR' = step.role === 'MANAGER' && step.approverId ? step.approverId : 'HR';
        const title = 'Attendance dispute to review';
        pushNote(mode, { to, kind: 'dispute', title, text: `${e.fullName} disputed their check-in/out for ${d}.`, link: { to: to === 'HR' ? 'payroll-attendance' : 'team-approvals', date: c.date }, email: true });
        copies(mode, title, [to, e.id]);
        return;
    }
    const title = { approved: 'Attendance dispute approved', rejected: 'Attendance dispute rejected', update: 'Attendance dispute needs your update' }[event];
    const text = {
        approved: `Your dispute for ${d} was approved. Your attendance is updated.`,
        rejected: `Your dispute for ${d} was rejected.`,
        update: `Your dispute for ${d}: the approver asked for an update.`,
    }[event];
    pushNote(mode, { to: e.id, kind: 'dispute', title, text, link: { to: 'attendance', date: c.date }, email: true });
    copies(mode, title, [e.id]);
};

/** Adds a line to the day's audit trail (creates no record when there's none — the request keeps its own history). */
export const auditDay = (mode: DataMode, employeeId: number, date: string, field: string, before: string | null, after: string | null, why: string, by: string) => {
    const e = findEmployee(employeeId);
    if (!e) return;
    const rec = recordOf(mode, e, date);
    if (!rec) return;
    saveRecord(mode, { ...rec, audit: [...(rec.audit ?? []), { at: nowIso(), by, field, before, after, why }] });
};
