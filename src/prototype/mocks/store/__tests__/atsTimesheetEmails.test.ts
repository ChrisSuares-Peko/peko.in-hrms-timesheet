// PROTOTYPE-SETUP (Timesheet update, part 2): "Timesheet submitted" / "Timesheet changed" — an email with the in-app
// notice on every submit and resubmit, to the step it's waiting at (or the reporting manager when no approval is
// needed), plus the "Email notifications" people; never the employee.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, weekStartOf } from '@src/prototype/rules/attendance';
import { submitNoticeList, submitNoticeTarget, submitNoticeText } from '@src/prototype/rules/timesheetNotify';

import { EMPLOYEES, findEmployee, managerOf } from '../../data/employees';
import { editEntry, submitWeek } from '../atsEss';
import { atsEmailLog, atsInbox } from '../atsInbox';
import { atsSettings, getSettings, today, weekView } from '../atsStore';
import { runSubmissionDay } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;
const boss = managerOf(sneha)!;
const other = EMPLOYEES.find(e => e.id !== sneha.id && e.id !== boss.id)!;

beforeEach(() => resetAllCollections());

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
const route = (s: ReturnType<typeof getSettings>) => ({ ...s, level1: { ...s.level1, timesheet: 'MANAGER' as const }, level2: { ...s.level2, timesheet: 'HR' as const } });
const recentViews = () =>
    Array.from({ length: 8 }, (_, i) => weekView(M, sneha, addDays(weekStartOf(today()), -7 * i))).filter(
        (v, i, all) => all.findIndex(x => x.week.weekStart === v.week.weekStart) === i
    );
const submittable = () => recentViews().find(x => x.canSubmit && !x.short.length && x.week.entries.length)!;
const notes = (title: string) => atsInbox.get(M).filter(n => n.title === title);

describe('who is told (rules)', () => {
    const r = { l1: { level: 1 as const, role: 'MANAGER' as const, approverId: 7 }, lx: { level: 1 as const, role: 'MANAGER' as const, approverId: 9, endorsement: true }, l2: { level: 2 as const, role: 'HR' as const } };
    it('the step it waits at; the manager (or HR) when approved straight away', () => {
        expect(submitNoticeTarget({ status: 'SUBMITTED', route: r, managerId: 7 })).toBe(7);
        expect(submitNoticeTarget({ status: 'WITH_ENDORSER', route: r, managerId: 7 })).toBe(9);
        expect(submitNoticeTarget({ status: 'WITH_PAYROLL', route: r, managerId: 7 })).toBe('HR');
        expect(submitNoticeTarget({ status: 'APPROVED', route: r, managerId: 7 })).toBe(7);
        expect(submitNoticeTarget({ status: 'APPROVED', route: r, managerId: null })).toBe('HR');
    });

    it('plus the chosen people, no repeats, never the employee', () => {
        expect(submitNoticeList(7, [7, 12, null, 1], 1)).toEqual([
            { to: 7, copy: false },
            { to: 12, copy: true },
        ]);
    });

    it('wording', () => {
        expect(submitNoticeText('Rohan Mehta', 'the week of 14–20 Dec', false, false)).toEqual({
            title: 'Timesheet submitted',
            text: 'Rohan Mehta submitted their timesheet for the week of 14–20 Dec. It’s waiting for approval.',
        });
        expect(submitNoticeText('Rohan Mehta', 'Mon 14 Dec', true, true).text).toBe('Rohan Mehta changed their timesheet for Mon 14 Dec. No approval needed.');
    });
});

describe('emails on submit and resubmit (store)', () => {
    it('submitted: the Level 1 approver gets the email and the notice; the employee doesn’t', () => {
        set({ ...route(getSettings(M)), tsApprSubmit: true, tsApprChange: true });
        submitWeek(M, sneha, submittable().week.weekStart);
        const sent = notes('Timesheet submitted');
        expect(sent.map(n => n.to)).toEqual([boss.id]);
        expect(sent[0]).toMatchObject({ email: true, text: expect.stringMatching(/^.+ submitted their timesheet for .+\. It’s waiting for approval\.$/) });
        expect(atsEmailLog.get(M).filter(m => m.subject === 'Timesheet submitted').map(m => m.to)).toEqual([boss.id]);
    });

    it('a change: "Timesheet changed"; approval off → the reporting manager, "No approval needed."', () => {
        set({ tsApprSubmit: false, tsApprChange: false });
        const v = submittable();
        submitWeek(M, sneha, v.week.weekStart);
        expect(notes('Timesheet submitted')[0]).toMatchObject({ to: boss.id, text: expect.stringMatching(/No approval needed\.$/) });
        const e = weekView(M, sneha, v.week.weekStart).week.entries[0];
        editEntry(M, sneha, e.id, { ...e, description: `${e.description} (changed)` });
        submitWeek(M, sneha, v.week.weekStart);
        expect(notes('Timesheet changed')).toHaveLength(1);
        expect(notes('Timesheet changed')[0].to).toBe(boss.id);
    });

    it('"Email notifications" people get it too (even with approval off); not twice, never the employee', () => {
        set({ tsApprSubmit: false, tsApprChange: false, emailCc: { ...getSettings(M).emailCc, timesheet: { on: true, people: [other.id, boss.id, sneha.id, null] } } });
        submitWeek(M, sneha, submittable().week.weekStart);
        expect(notes('Timesheet submitted').map(n => n.to).sort()).toEqual([boss.id, other.id].sort());
        expect(atsEmailLog.get(M).find(m => m.to === other.id)).toMatchObject({ subject: 'Timesheet submitted', copy: true });
    });

    it('auto-submit sends the same email', () => {
        set({ tsAuto: true, tsApprSubmit: true });
        const res = runSubmissionDay(M);
        expect(res.submitted.length).toBeGreaterThan(0);
        expect(notes('Timesheet submitted').length).toBeGreaterThanOrEqual(res.submitted.length);
    });
});
