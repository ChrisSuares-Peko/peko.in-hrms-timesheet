// PROTOTYPE-SETUP (Timesheet update, part 2): the reminder job through the store — what it sends goes once per step;
// the switches turn each kind off; approvers get one grouped notice.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, weekStartOf } from '@src/prototype/rules/attendance';

import { findEmployee, managerOf } from '../../data/employees';
import { submitWeek } from '../atsEss';
import { atsEmailLog, atsInbox } from '../atsInbox';
import { atsSettings, atsWeeks, getSettings, today, weekView } from '../atsStore';
import { runTimesheetReminders } from '../atsTimesheetReminders';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;
const boss = managerOf(sneha)!;

beforeEach(() => resetAllCollections());

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
const titles = () => atsInbox.get(M).map(n => n.title);

describe('the reminder job', () => {
    it('each reminder goes once per step (a second run sends nothing new); each is an email too', () => {
        set({ remDue: true, remDueTime: '00:00', remLate: true, remAppr: true, tsWindow: 0 });
        const first = runTimesheetReminders(M).sent;
        expect(first).toBeGreaterThan(0);
        expect(runTimesheetReminders(M).sent).toBe(0);
        const reminderTitles = ['Timesheet due today', 'Timesheet not submitted', 'Timesheets waiting for you'];
        expect(atsInbox.get(M).filter(n => reminderTitles.includes(n.title))).toHaveLength(first);
        expect(atsEmailLog.get(M).filter(m => reminderTitles.includes(m.subject))).toHaveLength(first);
    });

    it('all three switches off → nothing', () => {
        set({ remDue: false, remLate: false, remAppr: false });
        expect(runTimesheetReminders(M).sent).toBe(0);
    });

    it('approvers: one notice listing everything that has waited N+ days with them', () => {
        set({ remDue: false, remLate: false, remAppr: true, remApprDays: 2, tsApprSubmit: true, level1: { ...getSettings(M).level1, timesheet: 'MANAGER' } });
        const v = Array.from({ length: 8 }, (_, i) => weekView(M, sneha, addDays(weekStartOf(today()), -7 * i))).find(x => x.canSubmit && !x.short.length && x.week.entries.length)!;
        submitWeek(M, sneha, v.week.weekStart);
        const {id} = weekView(M, sneha, v.week.weekStart).week;
        atsWeeks.update(M, all => ({ ...all, [id]: { ...all[id], sentAt: `${addDays(today(), -3)}T10:00:00` } }));
        runTimesheetReminders(M);
        const mine = atsInbox.get(M).filter(n => n.to === boss.id && n.title === 'Timesheets waiting for you');
        expect(mine).toHaveLength(1);
        expect(mine[0].text).toContain(`${sneha.fullName.split(' ')[0]} (`);
        expect(mine[0].text).toMatch(/3 days\)/);
    });

    it('approval off → no approver reminders', () => {
        set({ remDue: false, remLate: false, remAppr: true, tsApprSubmit: false, tsApprChange: false });
        runTimesheetReminders(M);
        expect(titles()).not.toContain('Timesheets waiting for you');
    });
});
