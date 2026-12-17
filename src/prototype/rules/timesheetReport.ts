// PROTOTYPE-SETUP (Timesheet update, part 2): Payroll → Timesheet → Hours by project (pure). Logged entry time only:
// timed or hours-only entries (breaks and leave rows are never entries). Archived projects are included; an entry with
// no code is its own row ("No project code").
export type ProjectHoursBy = 'project' | 'sub';

export interface ProjectHoursInput {
    employeeId: number;
    project: string | null;
    sub: string | null;
    minutes: number;
}

export interface ProjectHoursGroup {
    key: string;
    project: string | null;
    sub: string | null;
    minutes: number;
    entries: number;
    /** Each person's minutes, most first. */
    people: { employeeId: number; minutes: number }[];
}

/** Rows (most hours first) and the tiles: all logged time, on projects (and how many rows), non-project or no code. */
export const projectHours = (entries: ProjectHoursInput[], by: ProjectHoursBy, isNonProject: (code: string) => boolean) => {
    const groups = new Map<string, ProjectHoursGroup & { byPerson: Map<number, number> }>();
    entries
        .filter(x => x.minutes > 0)
        .forEach(x => {
            const project = x.project || null;
            const sub = by === 'sub' ? x.sub || null : null;
            const key = `${project ?? ''}|${sub ?? ''}`;
            const g = groups.get(key) ?? { key, project, sub, minutes: 0, entries: 0, people: [], byPerson: new Map<number, number>() };
            g.minutes += x.minutes;
            g.entries += 1;
            g.byPerson.set(x.employeeId, (g.byPerson.get(x.employeeId) ?? 0) + x.minutes);
            groups.set(key, g);
        });
    const rows: ProjectHoursGroup[] = [...groups.values()]
        .map(({ byPerson, ...g }) => ({ ...g, people: [...byPerson.entries()].map(([employeeId, minutes]) => ({ employeeId, minutes })).sort((a, b) => b.minutes - a.minutes || a.employeeId - b.employeeId) }))
        .sort((a, b) => b.minutes - a.minutes || (a.project ?? '').localeCompare(b.project ?? '') || (a.sub ?? '').localeCompare(b.sub ?? ''));
    const onProject = (r: ProjectHoursGroup) => Boolean(r.project && !isNonProject(r.project));
    const sum = (list: ProjectHoursGroup[]) => list.reduce((n, r) => n + r.minutes, 0);
    return {
        rows,
        totals: {
            minutes: sum(rows),
            onProjects: sum(rows.filter(onProject)),
            onProjectsCount: rows.filter(onProject).length,
            other: sum(rows.filter(r => !onProject(r))),
        },
    };
};
