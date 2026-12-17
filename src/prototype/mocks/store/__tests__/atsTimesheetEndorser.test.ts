// PROTOTYPE-SETUP (Timesheet update, part 2): the timesheet extra approval — no condition. With it on, every submission
// and every change goes Level 1 → endorser ("With endorser") → Level 2; skipped when the endorser is Level 1 or the
// employee.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, weekStartOf } from '@src/prototype/rules/attendance';
import { timesheetEndorserStep } from '@src/prototype/rules/timesheetEngine';
import { firstStepStatus, nextAfterApproval } from '@src/prototype/rules/timesheetFiling';

import { EMPLOYEES, findEmployee, managerOf } from '../../data/employees';
import { editEntry, submitWeek } from '../atsEss';
import { atsSettings, getSettings, today, weekView } from '../atsStore';
import { approveWeek, payrollApproveWeek, sendBackWeek, timesheetQueue } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;
const boss = managerOf(sneha)!;
const endorser = EMPLOYEES.find(e => e.id !== sneha.id && e.id !== boss.id && e.managerEmployeeId)!;

beforeEach(() => resetAllCollections());

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
/** Extra approval on, endorsed by `by`; the old "long weeks" condition is set to something no week reaches. */
const extraOn = (by: number | 'head') =>
    set({
        tsApprSubmit: true,
        tsApprChange: true,
        extraApproval: { ...getSettings(M).extraApproval, timesheet: { on: true, when: 'over', threshold: 200, by } },
        level1: { ...getSettings(M).level1, timesheet: 'MANAGER' },
        level2: { ...getSettings(M).level2, timesheet: 'HR' },
    });

const recentViews = () =>
    Array.from({ length: 8 }, (_, i) => weekView(M, sneha, addDays(weekStartOf(today()), -7 * i))).filter(
        (v, i, all) => all.findIndex(x => x.week.weekStart === v.week.weekStart) === i
    );
const submittable = () => recentViews().find(x => x.canSubmit && !x.short.length && x.week.entries.length)!;

describe('the extra approval step (rules)', () => {
    const l1 = { role: 'MANAGER' as const, approverId: 7 };
    it('applies with no condition; skipped when off, no endorser, the employee or the Level 1 approver', () => {
        expect(timesheetEndorserStep(true, { id: 9, name: 'Asha' }, 1, l1)).toMatchObject({ approverId: 9, endorsement: true });
        expect(timesheetEndorserStep(false, { id: 9, name: 'Asha' }, 1, l1)).toBeNull();
        expect(timesheetEndorserStep(true, null, 1, l1)).toBeNull();
        expect(timesheetEndorserStep(true, { id: 1, name: 'Self' }, 1, l1)).toBeNull();
        expect(timesheetEndorserStep(true, { id: 7, name: 'Boss' }, 1, l1)).toBeNull();
        // A team at Level 1 (Admin / HR) still gets the endorser after it.
        expect(timesheetEndorserStep(true, { id: 7, name: 'Boss' }, 1, { role: 'HR' })).not.toBeNull();
    });

    it('Level 1 → endorser → Level 2; each step is skipped when it isn’t there', () => {
        const all = { l1: {}, lx: {}, l2: {} };
        expect(firstStepStatus(all)).toBe('SUBMITTED');
        expect(firstStepStatus({ l1: null, lx: {}, l2: {} })).toBe('WITH_ENDORSER');
        expect(nextAfterApproval('SUBMITTED', all)).toBe('WITH_ENDORSER');
        expect(nextAfterApproval('WITH_ENDORSER', all)).toBe('WITH_PAYROLL');
        expect(nextAfterApproval('SUBMITTED', { l1: {}, lx: null, l2: {} })).toBe('WITH_PAYROLL');
        expect(nextAfterApproval('WITH_ENDORSER', { l1: {}, lx: {}, l2: null })).toBe('APPROVED');
        expect(nextAfterApproval('WITH_PAYROLL', all)).toBe('APPROVED');
    });
});

describe('the extra approval step (store)', () => {
    it('every submission: Level 1 → With endorser → Level 2 → approved, even a small week (no "long weeks" rule)', () => {
        extraOn(endorser.id);
        const v = submittable();
        const sent = submitWeek(M, sneha, v.week.weekStart);
        expect(sent.week.status).toBe('SUBMITTED');
        expect(sent.week.route?.lx).toMatchObject({ approverId: endorser.id, endorsement: true });
        expect(sent.nextApprover).toBe(`${endorser.fullName} (endorsement)`);

        approveWeek(M, boss, String(sneha.id), v.week.weekStart);
        const atX = weekView(M, sneha, v.week.weekStart);
        expect(atX.week.status).toBe('WITH_ENDORSER');
        expect(atX.waitingWith).toBe(`${endorser.fullName} (endorsement)`);
        expect(atX.week.history.at(-1)!.detail).toBe(`Approved, sent to ${endorser.fullName} (endorsement)`);
        // It waits in the endorser's My team → Approvals, not the manager's.
        expect(timesheetQueue(M, endorser, 'waiting').map(x => x.weekId)).toContain(v.week.id);
        expect(timesheetQueue(M, boss, 'waiting').map(x => x.weekId)).not.toContain(v.week.id);
        expect(() => approveWeek(M, boss, String(sneha.id), v.week.weekStart)).toThrow(/no longer waiting/);

        approveWeek(M, endorser, String(sneha.id), v.week.weekStart);
        const atL2 = weekView(M, sneha, v.week.weekStart);
        expect(atL2.week.status).toBe('WITH_PAYROLL');
        expect(atL2.week.history.at(-1)!.detail).toMatch(/^Endorsed, sent to Admin/);
        // The manager's decision stays the Level 1 one.
        expect(atL2.week.managerDecision?.by.name).toBe(boss.fullName);

        payrollApproveWeek(M, String(sneha.id), v.week.weekStart);
        expect(weekView(M, sneha, v.week.weekStart).week.status).toBe('APPROVED');
    });

    it('a change after submission goes through the endorser too', () => {
        extraOn(endorser.id);
        const v = submittable();
        submitWeek(M, sneha, v.week.weekStart);
        const e = weekView(M, sneha, v.week.weekStart).week.entries[0];
        editEntry(M, sneha, e.id, { ...e, description: `${e.description} (changed)` });
        expect(submitWeek(M, sneha, v.week.weekStart).week.status).toBe('SUBMITTED');
        approveWeek(M, boss, String(sneha.id), v.week.weekStart);
        expect(weekView(M, sneha, v.week.weekStart).week.status).toBe('WITH_ENDORSER');
    });

    it('the endorser can ask for an update; editing while with the endorser moves it back to draft', () => {
        extraOn(endorser.id);
        const v = submittable();
        submitWeek(M, sneha, v.week.weekStart);
        approveWeek(M, boss, String(sneha.id), v.week.weekStart);
        sendBackWeek(M, endorser, String(sneha.id), v.week.weekStart, 'Split the meeting time.');
        expect(weekView(M, sneha, v.week.weekStart).week.status).toBe('SENT_BACK');

        submitWeek(M, sneha, v.week.weekStart);
        approveWeek(M, boss, String(sneha.id), v.week.weekStart);
        const e = weekView(M, sneha, v.week.weekStart).week.entries[0];
        editEntry(M, sneha, e.id, { ...e, description: `${e.description} (again)` });
        expect(weekView(M, sneha, v.week.weekStart).week).toMatchObject({ status: 'DRAFT', editedAfter: 'WITH_ENDORSER' });
    });

    it('skipped when the endorser is the Level 1 approver or the employee; off → Level 1 then Level 2', () => {
        extraOn(boss.id);
        const v = submittable();
        expect(submitWeek(M, sneha, v.week.weekStart).week.route?.lx ?? null).toBeNull();
        approveWeek(M, boss, String(sneha.id), v.week.weekStart);
        expect(weekView(M, sneha, v.week.weekStart).week.status).toBe('WITH_PAYROLL');

        resetAllCollections();
        extraOn(sneha.id);
        expect(submitWeek(M, sneha, submittable().week.weekStart).week.route?.lx ?? null).toBeNull();

        resetAllCollections();
        set({ tsApprSubmit: true, extraApproval: { ...getSettings(M).extraApproval, timesheet: { on: false, when: 'always', threshold: 0, by: endorser.id } } });
        expect(submitWeek(M, sneha, submittable().week.weekStart).week.route?.lx ?? null).toBeNull();
    });
});
