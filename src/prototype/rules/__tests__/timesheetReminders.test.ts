// PROTOTYPE-SETUP (Timesheet update, part 2): reminders — due today (last working day, from the reminder time), late
// (every N days until submitted, inside the how-far-back window) and approvers (every N days, grouped); each once per
// step.
import { describe, expect, it } from 'vitest';

import { addDays } from '../attendance';
import { type ReminderPeriod, approverReminders, dueReminder, lateReminders } from '../timesheetReminders';

const week = (start: string): ReminderPeriod => ({
    start,
    end: addDays(start, 6),
    days: Array.from({ length: 7 }, (_, i) => addDays(start, i)),
    phrase: `the week of ${start}`,
});
const weekOfDate = (d: string) => {
    // Monday weeks for these tests.
    const day = new Date(`${d}T00:00:00`).getDay();
    return week(addDays(d, -((day + 6) % 7)));
};
const weekday = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00`).getDay());
const never = () => false;

describe('before the deadline', () => {
    const base = { employeeId: 1, nowMinutes: 17 * 60, time: '17:00', period: week('2026-12-14'), working: weekday, owed: () => true, sent: never };

    it('on the last working day, from the reminder time, while something is owed', () => {
        expect(dueReminder({ ...base, today: '2026-12-18', autoAt: '23:00' })).toMatchObject({
            keys: ['due|1|2026-12-18'],
            to: 1,
            title: 'Timesheet due today',
            text: 'Your timesheet for the week of 2026-12-14 is due today (auto-submit at 11:00 PM). Log any missing time and submit it.',
        });
        expect(dueReminder({ ...base, today: '2026-12-17' })).toBeNull();
        expect(dueReminder({ ...base, today: '2026-12-18', nowMinutes: 16 * 60 + 59 })).toBeNull();
        expect(dueReminder({ ...base, today: '2026-12-18', owed: () => false })).toBeNull();
        expect(dueReminder({ ...base, today: '2026-12-18', sent: () => true })).toBeNull();
    });

    it('days off and leave don’t count: on leave Friday → Thursday is the last working day', () => {
        const working = (d: string) => weekday(d) && d !== '2026-12-18';
        expect(dueReminder({ ...base, today: '2026-12-17', working })?.keys).toEqual(['due|1|2026-12-17']);
        expect(dueReminder({ ...base, today: '2026-12-18', working })).toBeNull();
    });
});

describe('when it’s late', () => {
    const base = { employeeId: 1, step: 2, window: 30, periodOf: weekOfDate, owed: (d: string) => weekday(d) && d >= '2026-12-14' && d <= '2026-12-20' };

    it('N days after the period ends, then every N days until submitted (once per step)', () => {
        const sent = new Set<string>();
        const run = (today: string) => {
            const out = lateReminders({ ...base, today, sent: k => sent.has(k) });
            out.forEach(n => n.keys.forEach(k => sent.add(k)));
            return out;
        };
        expect(run('2026-12-21')).toEqual([]);
        expect(run('2026-12-22')).toMatchObject([{ title: 'Timesheet not submitted', text: 'Your timesheet for the week of 2026-12-14 still isn’t submitted (2 days late). Submit it so it can be approved for payroll.' }]);
        expect(run('2026-12-22')).toEqual([]);
        expect(run('2026-12-23')).toEqual([]);
        expect(run('2026-12-24')[0].text).toMatch(/\(4 days late\)/);
    });

    it('not once it’s submitted, nor once the whole period is past the how-far-back window', () => {
        expect(lateReminders({ ...base, today: '2026-12-22', owed: () => false, sent: never })).toEqual([]);
        expect(lateReminders({ ...base, today: '2027-01-25', window: 30, sent: never })).toEqual([]);
        expect(lateReminders({ ...base, today: '2027-01-25', window: 0, sent: never })).toHaveLength(1);
    });
});

describe('approvers', () => {
    const w = (periodId: string, to: number | 'HR', firstName: string, since: string) => ({ periodId, to, firstName, label: '7–13 Dec 2026', since });

    it('one notice per approver for what has waited N+ days; each timesheet once per step', () => {
        const waiting = [w('1:2026-12-07', 7, 'Ananya', '2026-12-11'), w('2:2026-12-07', 7, 'Rohan', '2026-12-15'), w('3:2026-12-07', 7, 'Ira', '2026-12-16'), w('4:2026-12-07', 'HR', 'Dev', '2026-12-10')];
        const out = approverReminders({ today: '2026-12-17', step: 2, waiting, sent: never });
        expect(out).toEqual([
            {
                keys: ['appr|1:2026-12-07|3', 'appr|2:2026-12-07|1'],
                to: 7,
                title: 'Timesheets waiting for you',
                text: '2 timesheets have waited 2+ days for your approval: Ananya (7–13 Dec 2026, 6 days), Rohan (7–13 Dec 2026, 2 days).',
            },
            { keys: ['appr|4:2026-12-07|3'], to: 'HR', title: 'Timesheets waiting for you', text: '1 timesheet has waited 2+ days for your approval: Dev (7–13 Dec 2026, 7 days).' },
        ]);
        const sent = new Set(out.flatMap(n => n.keys));
        expect(approverReminders({ today: '2026-12-17', step: 2, waiting, sent: k => sent.has(k) })).toEqual([]);
        // The next day: Ira's reaches 2 days and Dev's 8 (a new step of 2); two days later every one has a new step.
        expect(approverReminders({ today: '2026-12-18', step: 2, waiting, sent: k => sent.has(k) }).map(n => n.keys)).toEqual([['appr|3:2026-12-07|1'], ['appr|4:2026-12-07|4']]);
        expect(approverReminders({ today: '2026-12-19', step: 2, waiting, sent: k => sent.has(k) }).map(n => n.keys)).toEqual([
            ['appr|1:2026-12-07|4', 'appr|2:2026-12-07|2', 'appr|3:2026-12-07|1'],
            ['appr|4:2026-12-07|4'],
        ]);
    });
});
