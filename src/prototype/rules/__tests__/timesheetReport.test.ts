// PROTOTYPE-SETUP (Timesheet update, part 2): Hours by project — by project and by project + sub code; non-project and
// no-code time in its own tile.
import { describe, expect, it } from 'vitest';

import { projectHours } from '../timesheetReport';

const rows = [
    { employeeId: 1, project: '12301', sub: '00005', minutes: 180 },
    { employeeId: 2, project: '12301', sub: '00006', minutes: 240 },
    { employeeId: 1, project: '12301', sub: '00005', minutes: 60 },
    { employeeId: 1, project: 'ADMIN', sub: null, minutes: 30 },
    { employeeId: 3, project: null, sub: null, minutes: 45 },
    { employeeId: 3, project: 'PAY-V2', sub: null, minutes: 0 },
];
const isNon = (c: string) => ['BREAK', 'ADMIN', 'TRAINING'].includes(c);

describe('hours by project', () => {
    it('by project: summed, most first, people with their minutes', () => {
        const r = projectHours(rows, 'project', isNon);
        expect(r.rows.map(x => [x.project, x.minutes, x.entries])).toEqual([
            ['12301', 480, 3],
            [null, 45, 1],
            ['ADMIN', 30, 1],
        ]);
        // Equal minutes: by employee id.
        expect(r.rows[0].people).toEqual([
            { employeeId: 1, minutes: 240 },
            { employeeId: 2, minutes: 240 },
        ]);
        expect(r.totals).toEqual({ minutes: 555, onProjects: 480, onProjectsCount: 1, other: 75 });
    });

    it('by sub code: project + sub code pairs', () => {
        const r = projectHours(rows, 'sub', isNon);
        expect(r.rows.filter(x => x.project === '12301').map(x => [x.sub, x.minutes])).toEqual([
            ['00005', 240],
            ['00006', 240],
        ]);
        expect(r.totals.onProjectsCount).toBe(2);
    });

    it('nothing logged → no rows', () => {
        expect(projectHours([], 'project', isNon)).toEqual({ rows: [], totals: { minutes: 0, onProjects: 0, onProjectsCount: 0, other: 0 } });
    });
});
