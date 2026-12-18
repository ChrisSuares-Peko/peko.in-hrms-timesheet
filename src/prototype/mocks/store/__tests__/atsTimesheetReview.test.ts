// PROTOTYPE-SETUP (Timesheet update, 18 Dec): one review engine for managers (My team → Team timesheets) and Admin / HR
// (Payroll → Timesheet): review flags, Approve n, Approve and next, send back vs ask for update, late weeks and Remind,
// stuck weeks and Nudge, the week board (also with a Sunday week start), reports, and who may do what.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { addDays, setWeekStart, weekStartOf } from '@src/prototype/rules/attendance';

import { EMPLOYEES, findEmployee, managerOf } from '../../data/employees';
import { addEntry, submitWeek } from '../atsEss';
import { notesFor } from '../atsInbox';
import { atsSettings, getSettings, today, weekView } from '../atsStore';
import { teamOf, updateSettings } from '../atsTeam';
import {
    approveMany,
    askForUpdate,
    lateFor,
    nudgeApprover,
    peopleReport,
    remindLate,
    reviewBoard,
    reviewItemOf,
    reviewPeople,
    reviewQueue,
    teamProjectHours,
    type TsViewer,
    waitingFor,
} from '../atsTimesheetReview';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const priya = findEmployee(1002)!;
const boss = managerOf(priya)!;
const MGR: TsViewer = { kind: 'MANAGER', me: boss };
const HR: TsViewer = { kind: 'HR' };
const outsider = EMPLOYEES.find(e => e.managerEmployeeId && e.managerEmployeeId !== boss.employeeId && e.id !== boss.id)!;

beforeEach(() => resetAllCollections());
afterEach(() => setWeekStart(1));

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
const routeL1Manager = () =>
    set({ tsApprSubmit: true, tsApprChange: true, level1: { ...getSettings(M).level1, timesheet: 'MANAGER' }, level2: { ...getSettings(M).level2, timesheet: 'HR' } });

/** A recent week of Priya's that can be submitted as it is. */
const submittable = () =>
    Array.from({ length: 8 }, (_, i) => weekView(M, priya, addDays(weekStartOf(today()), -7 * i))).find(v => v.canSubmit && !v.short.length && v.week.entries.length)!;

const key = (x: { employee: { id: number }; weekStart: string }) => `${x.employee.id}|${x.weekStart}`;

describe('review flags and the queue', () => {
    it('a submitted week waits for the manager with its check; clean → Ready, flagged → Needs a look', () => {
        routeL1Manager();
        const v = submittable();
        submitWeek(M, priya, v.week.weekStart);
        const q = reviewQueue(M, MGR);
        const item = [...q.ready, ...q.look].find(x => x.employee.id === priya.id && x.weekStart === v.week.weekStart)!;
        expect(item).toBeDefined();
        expect(item.clean).toBe(item.flags.length === 0);
        expect(q.ready.every(x => x.clean)).toBe(true);
        expect(q.look.every(x => !x.clean && x.flags.length > 0)).toBe(true);
        expect(item.stepLabel).toBe('Level 1');
        expect(item.final).toBe(false);
    });

    it('2h logged on top of a day flags it (over or overtime not requested), and outside check-in / check-out', () => {
        routeL1Manager();
        const v = submittable();
        const day = v.days.find(d => d.expectedMinutes > 0 && d.attendance.checkOut && !d.locked)!;
        addEntry(M, priya, { date: day.date, start: '05:00', end: '07:00', description: 'Early release prep' });
        submitWeek(M, priya, v.week.weekStart);
        const item = reviewItemOf(M, priya, weekView(M, priya, v.week.weekStart).week);
        expect(item.clean).toBe(false);
        const kinds = item.flags.filter(f => f.date === day.date).map(f => f.kind);
        expect(kinds.some(k => k === 'over' || k === 'overtime')).toBe(true);
        if (getSettings(M).mode === 'both') expect(kinds).toContain('outside');
        expect(reviewQueue(M, MGR).look.map(key)).toContain(`${priya.id}|${v.week.weekStart}`);
    });

    it('the seed’s change after approval is flagged first and isn’t clean', () => {
        const changed = [...waitingFor(M, MGR), ...waitingFor(M, HR)].find(x => x.change);
        expect(changed).toBeDefined();
        expect(changed!.flags[0]).toMatchObject({ kind: 'change', text: 'Changed after it was approved' });
        expect(changed!.edited).toBe(true);
    });

    it('approval off: nothing to approve, late weeks still listed', () => {
        updateSettings(M, { tsApprSubmit: false, tsApprChange: false });
        const q = reviewQueue(M, MGR);
        expect(q).toMatchObject({ approvalOn: false, ready: [], look: [] });
        expect(q.late.length).toBeGreaterThan(0);
    });
});

describe('Approve n and Approve and next', () => {
    it('Approve n approves each one with the reviewer’s name and reports what failed', () => {
        routeL1Manager();
        const v = submittable();
        submitWeek(M, priya, v.week.weekStart);
        const before = waitingFor(M, MGR);
        const res = approveMany(M, MGR, [...before.map(x => ({ employeeId: x.employee.id, weekStart: x.weekStart })), { employeeId: priya.id, weekStart: addDays(v.week.weekStart, -70) }]);
        expect(res.approved).toBe(before.length);
        expect(res.failed).toHaveLength(1);
        expect(res.failed[0].reason).toMatch(/no longer waiting/);
        const after = weekView(M, priya, v.week.weekStart).week;
        expect(after.status).toBe('WITH_PAYROLL');
        expect(after.managerDecision?.by.name).toBe(boss.fullName);
        expect(waitingFor(M, MGR)).toEqual([]);
        expect(() => approveMany(M, MGR, [])).toThrow(/at least one/);
    });

    it('Approve and next walks the queue in order until it’s empty', () => {
        routeL1Manager();
        submitWeek(M, priya, submittable().week.weekStart);
        let list = waitingFor(M, MGR);
        const seen: string[] = [];
        while (list.length) {
            const [first, next] = list;
            seen.push(key(first));
            approveMany(M, MGR, [{ employeeId: first.employee.id, weekStart: first.weekStart }]);
            list = waitingFor(M, MGR);
            // The one after it is now first: that's what "Approve and next" opens.
            if (next) expect(key(list[0])).toBe(key(next));
        }
        expect(seen.length).toBeGreaterThanOrEqual(2);
        expect(new Set(seen).size).toBe(seen.length);
    });

    it('Payroll approves at its level (Level 2): final', () => {
        const item = waitingFor(M, HR)[0];
        expect(item.final).toBe(true);
        expect(approveMany(M, HR, [{ employeeId: item.employee.id, weekStart: item.weekStart }]).approved).toBe(1);
        expect(weekView(M, findEmployee(item.employee.id)!, item.weekStart).week.status).toBe('APPROVED');
    });
});

describe('send back vs ask for update', () => {
    it('on a week waiting for you it sends it back (status Sent back) and tells the employee', () => {
        const item = waitingFor(M, MGR)[0];
        const e = findEmployee(item.employee.id)!;
        expect(askForUpdate(M, MGR, e.id, item.weekStart, 'Split Tuesday by project.')).toEqual({ sentBack: true });
        const w = weekView(M, e, item.weekStart).week;
        expect(w.status).toBe('SENT_BACK');
        expect(w.history.at(-1)).toMatchObject({ action: 'SENT_BACK', detail: 'Update requested: Split Tuesday by project.' });
        expect(notesFor(M, e.id)[0]).toMatchObject({ title: 'Timesheet sent back', email: true });
        expect(notesFor(M, e.id)[0].text).toMatch(/^Arjun Mehta asked you to update your timesheet for .*: Split Tuesday by project\.$/);
    });

    it('on any other past week it adds a note and a history line; the status doesn’t change', () => {
        const ws = addDays(weekStartOf(today()), -14);
        const before = weekView(M, priya, ws).week;
        expect(askForUpdate(M, MGR, priya.id, ws, 'Add the client name to Monday.')).toEqual({ sentBack: false });
        const after = weekView(M, priya, ws).week;
        expect(after.status).toBe(before.status);
        expect(after.history.at(-1)).toMatchObject({ action: 'UPDATE_REQUESTED', detail: 'Update requested: Add the client name to Monday.' });
        expect(notesFor(M, priya.id)[0]).toMatchObject({ title: 'Update requested on your timesheet', email: true });
    });

    it('a note is required; a week that hasn’t started is refused', () => {
        expect(() => askForUpdate(M, MGR, priya.id, addDays(weekStartOf(today()), -7), '  ')).toThrow(/short note/);
        expect(() => askForUpdate(M, MGR, priya.id, addDays(weekStartOf(today()), 14), 'x')).toThrow(/hasn’t started/);
    });
});

describe('late weeks, Remind, stuck and Nudge', () => {
    it('late = past weeks with working days not sent, inside the window; Remind tells the employee what’s left', () => {
        const late = lateFor(M, reviewPeople(M, MGR));
        expect(late.length).toBeGreaterThan(0);
        late.forEach(l => {
            expect(l.weekStart < weekStartOf(today())).toBe(true);
            expect(l.daysLate).toBeGreaterThan(0);
        });
        const l = late[0];
        expect(remindLate(M, MGR, [{ employeeId: l.employee.id, weekStart: l.weekStart }])).toEqual({ sent: 1, failed: [] });
        const n = notesFor(M, l.employee.id)[0];
        expect(n).toMatchObject({ title: 'Please submit your timesheet', email: true, link: { to: 'timesheet', date: l.weekStart } });
        expect(n.text).toContain(`${boss.fullName} asked you to submit your timesheet for the week of`);
        if (l.leftMinutes) expect(n.text).toMatch(/still to log\)\.$/);
    });

    it('Remind on a week that isn’t late is skipped with the reason', () => {
        const res = remindLate(M, MGR, [{ employeeId: priya.id, weekStart: addDays(weekStartOf(today()), 7) }]);
        expect(res).toEqual({ sent: 0, failed: [expect.objectContaining({ reason: 'Nothing left to submit for that week.' })] });
    });

    it('a window of 3 days hides older late weeks', () => {
        expect(lateFor(M, reviewPeople(M, MGR)).length).toBeGreaterThan(0);
        set({ tsWindow: 3 });
        expect(lateFor(M, reviewPeople(M, MGR))).toEqual([]);
    });

    it('stuck: 2+ days with a person, grouped, for Admin / HR only; Nudge sends one notice listing them', () => {
        const q = reviewQueue(M, HR);
        expect(reviewQueue(M, MGR).stuck).toBeUndefined();
        expect(q.stuck!.length).toBeGreaterThan(0);
        const g = q.stuck![0];
        g.items.forEach(x => expect(x.waited).toBeGreaterThanOrEqual(2));
        expect(nudgeApprover(M, g.approver.id)).toEqual({ sent: g.items.length });
        const n = notesFor(M, g.approver.id)[0];
        expect(n).toMatchObject({ title: 'Timesheets waiting for you', email: true, link: { to: 'team-approvals' } });
        expect(n.text).toMatch(new RegExp(`^Admin / HR asked you to review ${g.items.length} timesheets?: `));
        expect(() => nudgeApprover(M, priya.id)).toThrow(/2 days or more/);
    });
});

describe('manager vs HR scope', () => {
    it('the manager sees their direct reports and what waits for them; Admin / HR sees everyone and what waits with a team', () => {
        const team = teamOf(M, boss).map(e => e.id).sort();
        expect(reviewBoard(M, MGR, '').rows.map(r => r.employee.id).sort()).toEqual(team);
        expect(reviewBoard(M, HR, '').rows.length).toBe(reviewPeople(M, HR).length);
        expect(reviewPeople(M, HR).length).toBeGreaterThan(team.length);
        const mine = waitingFor(M, MGR);
        const hr = waitingFor(M, HR);
        mine.forEach(x => expect(['SUBMITTED', 'WITH_ENDORSER', 'WITH_PAYROLL']).toContain(x.status));
        hr.forEach(x => expect(mine.map(key)).not.toContain(key(x)));
    });

    it('a manager can’t remind or ask someone outside their team; Admin / HR can', () => {
        const ws = addDays(weekStartOf(today()), -14);
        expect(() => remindLate(M, MGR, [{ employeeId: outsider.id, weekStart: ws }])).toThrow(/direct reports/);
        expect(() => askForUpdate(M, MGR, outsider.id, ws, 'Check Monday.')).toThrow(/direct reports/);
        expect(askForUpdate(M, HR, outsider.id, ws, 'Check Monday.')).toEqual({ sentBack: false });
    });

    it('a manager can’t approve what isn’t waiting for them', () => {
        const hrItem = waitingFor(M, HR)[0];
        const res = approveMany(M, MGR, [{ employeeId: hrItem.employee.id, weekStart: hrItem.weekStart }]);
        expect(res.approved).toBe(0);
        expect(res.failed[0].reason).toMatch(/direct reports|no longer waiting/);
    });

    it('the board: department and search filters (Admin / HR)', () => {
        const dept = reviewPeople(M, HR)[0].department;
        expect(reviewBoard(M, HR, '', { department: dept }).rows.every(r => r.employee.department === dept)).toBe(true);
        expect(reviewBoard(M, HR, '', { q: priya.fullName.split(' ')[0].toLowerCase() }).rows.map(r => r.employee.id)).toContain(priya.id);
    });
});

describe('the board', () => {
    it('defaults to last week; one cell per day; the action fits the week', () => {
        const b = reviewBoard(M, MGR, '');
        expect(b.weekStart).toBe(addDays(weekStartOf(today()), -7));
        b.rows.forEach(r => {
            expect(r.cells).toHaveLength(7);
            if (r.item) expect(r.action).toBe('review');
            else if (r.late) expect(r.action).toBe('remind');
            else expect(r.action).toBe('ask');
        });
        // This week: nothing to ask about yet.
        reviewBoard(M, MGR, today()).rows.filter(r => !r.item && !r.late).forEach(r => expect(r.action).toBeNull());
    });

    it('with a Sunday week start the board runs Sunday to Saturday', () => {
        updateSettings(M, { weekStart: 0 });
        const b = reviewBoard(M, MGR, today());
        expect(new Date(`${b.weekStart}T00:00:00`).getDay()).toBe(0);
        expect(new Date(`${b.days[6]}T00:00:00`).getDay()).toBe(6);
    });
});

describe('reports', () => {
    it('by person: the month up to today for the team; totals add up', () => {
        const month = today().slice(0, 7);
        const r = peopleReport(M, MGR, month);
        expect(r.rows.map(x => x.employee.id).sort()).toEqual(teamOf(M, boss).map(e => e.id).sort());
        expect(r.totals.loggedMinutes).toBe(r.rows.reduce((n, x) => n + x.loggedMinutes, 0));
        expect(r.totals.withShortDays).toBe(r.rows.filter(x => x.shortDays).length);
        r.rows.forEach(x => expect(x.weeksApproved).toBeLessThanOrEqual(x.weeks));
        expect(() => peopleReport(M, MGR, 'bad')).toThrow(/month/);
        const dept = r.rows[0].employee.department;
        expect(peopleReport(M, HR, month, dept).rows.every(x => x.employee.department === dept)).toBe(true);
    });

    it('by project and sub code: only the team’s people', () => {
        const team = new Set(teamOf(M, boss).map(e => e.id));
        const r = teamProjectHours(M, MGR, today().slice(0, 7));
        r.rows.forEach(row => row.people.forEach(p => expect(team.has(p.employee.id)).toBe(true)));
    });
});
