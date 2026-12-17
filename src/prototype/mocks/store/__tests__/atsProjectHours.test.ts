// PROTOTYPE-SETUP (Timesheet update, part 2): Payroll → Timesheet → Hours by project through the store — the month's
// logged entries (no breaks or leave), approved only, by department.
import { beforeEach, describe, expect, it } from 'vitest';

import { EMPLOYEES } from '../../data/employees';
import { adminProjectHours } from '../atsAdmin';
import { currentMonth } from '../atsStore';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;

beforeEach(() => resetAllCollections());

describe('hours by project (store)', () => {
    it('the totals add up; each row’s people add up to the row', () => {
        const r = adminProjectHours(M, currentMonth(), { by: 'project' });
        expect(r.rows.length).toBeGreaterThan(0);
        expect(r.rows.reduce((n, x) => n + x.minutes, 0)).toBe(r.totals.minutes);
        expect(r.totals.onProjects + r.totals.other).toBe(r.totals.minutes);
        r.rows.forEach(x => expect(x.people.reduce((n, p) => n + p.minutes, 0)).toBe(x.minutes));
        // Sorted by hours.
        expect([...r.rows].sort((a, b) => b.minutes - a.minutes).map(x => x.key)).toEqual(r.rows.map(x => x.key));
    });

    it('by sub code splits the same hours; approved only is a part of them; a department only its people', () => {
        const all = adminProjectHours(M, currentMonth(), { by: 'project' });
        const sub = adminProjectHours(M, currentMonth(), { by: 'sub' });
        expect(sub.totals.minutes).toBe(all.totals.minutes);
        expect(adminProjectHours(M, currentMonth(), { approved: true }).totals.minutes).toBeLessThanOrEqual(all.totals.minutes);
        const dept = EMPLOYEES[0].department;
        const d = adminProjectHours(M, currentMonth(), { department: dept });
        d.rows.forEach(x => x.people.forEach(p => expect(p.employee.department).toBe(dept)));
    });

    it('a bad month is refused', () => {
        expect(() => adminProjectHours(M, 'nope')).toThrow('Pick a month.');
    });
});
