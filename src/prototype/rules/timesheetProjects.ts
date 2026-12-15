// PROTOTYPE-SETUP (Timesheet module): projects, sub codes and non-project codes (Payroll settings → Timesheet →
// Project codes), and what an entry can pick. Pure: each change returns the new list or throws a RuleError with the
// message to show. Rules: project codes are unique across projects and non-project codes; a sub code is unique within
// its project (it can repeat under another one); codes are stored upper-case; an archived project can't be picked for
// new entries (entries that already use it keep it); a project, sub code or non-project code can only be removed while
// no entry uses it; BREAK is built in. Usage counts: codeUsage.
// Unit tests: ./__tests__/timesheetProjects.test.ts.
import type { AtsSettings, TsCode, TsProject } from '@src/domains/attendanceTimesheet/types';

import { PROJECT_CODE_RE, RuleError } from './attendance';

export const PROJECT_MESSAGES = {
    need: 'Add a code and a name.',
    format: 'Use a code of up to 20 letters, numbers, dots, dashes or slashes.',
    used: 'That code is already used. Project codes have to be unique.',
    subUsed: 'This project already has that sub code.',
    nonProjUsed: 'That code is already used.',
    notFound: 'That project isn’t in the list any more.',
    inUse: 'Entries use this project, so it can’t be removed. Archive it instead.',
    subInUse: 'Entries use this sub code, so it can’t be removed.',
    nonProjInUse: 'Entries use this code, so it can’t be removed.',
    breakStays: 'BREAK can’t be removed.',
    name: 'Give the project a name.',
} as const;

const fail = (message: string) => {
    throw new RuleError(message, 400);
};

/** A code and name as typed: the code upper-case, both trimmed; both needed, the code in the usual format. */
export const cleanCode = (input: { code?: unknown; name?: unknown } | undefined): TsCode => {
    const code = String(input?.code ?? '')
        .trim()
        .toUpperCase();
    const name = String(input?.name ?? '').trim();
    if (!code || !name) fail(PROJECT_MESSAGES.need);
    if (!PROJECT_CODE_RE.test(code)) fail(PROJECT_MESSAGES.format);
    return { code, name: name.slice(0, 80) };
};

const codeTaken = (projects: TsProject[], nonProj: TsCode[], code: string) => projects.some(p => p.code === code) || nonProj.some(x => x.code === code);

const find = (projects: TsProject[], code: string) => {
    const p = projects.find(x => x.code === String(code ?? '').toUpperCase());
    if (!p) fail(PROJECT_MESSAGES.notFound);
    return p!;
};

const update = (projects: TsProject[], code: string, fn: (p: TsProject) => TsProject) => {
    const p = find(projects, code);
    return projects.map(x => (x.code === p.code ? fn(x) : x));
};

export const addProject = (projects: TsProject[], nonProj: TsCode[], input: { code?: unknown; name?: unknown }): TsProject[] => {
    const c = cleanCode(input);
    if (codeTaken(projects, nonProj, c.code)) fail(PROJECT_MESSAGES.used);
    return [...projects, { ...c, archived: false, subs: [] }];
};

export const renameProject = (projects: TsProject[], code: string, name: unknown): TsProject[] => {
    const n = String(name ?? '').trim();
    if (!n) fail(PROJECT_MESSAGES.name);
    return update(projects, code, p => ({ ...p, name: n.slice(0, 80) }));
};

export const setArchived = (projects: TsProject[], code: string, archived: boolean): TsProject[] => update(projects, code, p => ({ ...p, archived }));

/** Only while no entry uses it (`inUse`); otherwise archive it. */
export const removeProject = (projects: TsProject[], code: string, inUse: boolean): TsProject[] => {
    const p = find(projects, code);
    if (inUse) fail(PROJECT_MESSAGES.inUse);
    return projects.filter(x => x.code !== p.code);
};

export const addSub = (projects: TsProject[], code: string, input: { code?: unknown; name?: unknown }): TsProject[] => {
    const c = cleanCode(input);
    return update(projects, code, p => {
        if (p.subs.some(s => s.code === c.code)) fail(PROJECT_MESSAGES.subUsed);
        return { ...p, subs: [...p.subs, c] };
    });
};

/** Only while no entry uses it (`inUse`). */
export const removeSub = (projects: TsProject[], code: string, sub: string, inUse = false): TsProject[] => {
    if (inUse) fail(PROJECT_MESSAGES.subInUse);
    return update(projects, code, p => ({ ...p, subs: p.subs.filter(s => s.code !== String(sub ?? '').toUpperCase()) }));
};

export const addNonProj = (projects: TsProject[], nonProj: TsCode[], input: { code?: unknown; name?: unknown }): TsCode[] => {
    const c = cleanCode(input);
    if (codeTaken(projects, nonProj, c.code)) fail(PROJECT_MESSAGES.nonProjUsed);
    return [...nonProj, c];
};

/** Not BREAK (built in), and only while no entry uses it (`inUse`). */
export const removeNonProj = (nonProj: TsCode[], code: string, inUse = false): TsCode[] => {
    const c = String(code ?? '').toUpperCase();
    if (c === 'BREAK') fail(PROJECT_MESSAGES.breakStays);
    if (inUse) fail(PROJECT_MESSAGES.nonProjInUse);
    return nonProj.filter(x => x.code !== c);
};

// ---- usage and the Project codes page ------------------------------------------------------------------------------

/** How many entries use each code: `uses[code]` and, for a sub code, `uses['12301|00005']`. Each entry counts once. */
export const codeUsage = (entries: { id: string; projectCode?: string; subCode?: string }[]): Record<string, number> => {
    const seen = new Set<string>();
    const uses: Record<string, number> = {};
    entries.forEach(e => {
        if (!e.projectCode || seen.has(e.id)) return;
        seen.add(e.id);
        uses[e.projectCode] = (uses[e.projectCode] ?? 0) + 1;
        if (e.subCode) uses[`${e.projectCode}|${e.subCode}`] = (uses[`${e.projectCode}|${e.subCode}`] ?? 0) + 1;
    });
    return uses;
};

/** "3 entries" · "1 entry" · "Not used". */
export const usedText = (n: number) => (n ? `${n} ${n === 1 ? 'entry' : 'entries'}` : 'Not used');

export type ProjectShow = 'active' | 'archived' | 'all';

/** The projects table: Show (Active / Archived / All) and search (code, project name, sub code or its name). */
export const filterProjects = <P extends TsProject>(projects: P[], q: string, show: ProjectShow): P[] => {
    const qq = q.trim().toLowerCase();
    const match = (p: P) =>
        !qq || p.code.toLowerCase().includes(qq) || p.name.toLowerCase().includes(qq) || p.subs.some(x => x.code.toLowerCase().includes(qq) || x.name.toLowerCase().includes(qq));
    return projects.filter(p => (show === 'all' || (show === 'archived') === Boolean(p.archived)) && match(p));
};

/** The four tiles and the Show counts. Sub codes count on active projects only. */
export const projectStats = (projects: TsProject[], nonProj: TsCode[]) => {
    const active = projects.filter(p => !p.archived);
    return { active: active.length, archived: projects.length - active.length, all: projects.length, subs: active.reduce((t, p) => t + p.subs.length, 0), nonProj: nonProj.length };
};

// ---- on entries ---------------------------------------------------------------------------------------------------

export type ProjectSettings = Pick<AtsSettings, 'projectsOn' | 'projReq' | 'subOn' | 'projects' | 'nonProj'>;

export interface ProjectOption {
    code: string;
    name: string;
    /** The project's sub codes (empty for non-project codes, or while sub codes are off). */
    subs: TsCode[];
    archived?: boolean;
}

/**
 * The entry form's dropdown: Projects (active ones, plus an archived one the entry already uses) and Non-project
 * (Break, Admin, Training …).
 */
export const projectOptions = (s: ProjectSettings, current?: string | null): { projects: ProjectOption[]; nonProject: ProjectOption[] } => ({
    projects: s.projects
        .filter(p => !p.archived || p.code === current)
        .map(p => ({ code: p.code, name: p.name, subs: s.subOn ? p.subs : [], ...(p.archived ? { archived: true } : {}) })),
    nonProject: s.nonProj.map(x => ({ code: x.code, name: x.name, subs: [] })),
});

/** PROTOTYPE-SETUP (Timesheet module): the code as a file cell — "12301 / 00005" with a sub code. */
export const fileCode = (project?: string | null, sub?: string | null) => (project ? `${project}${sub ? ` / ${sub}` : ''}` : '');

/**
 * A file's Project code cell (and the optional Sub code cell) → project and sub code. "12301 / 00005" (the
 * download's form; spaces around the slash, as codes may contain "/") splits; a separate sub code cell wins.
 */
export const parseFileCode = (cell: string, subCell = ''): { projectCode: string; subCode: string } => {
    const both = /^(.+?)\s+\/\s+(.+)$/.exec(cell.trim());
    const projectCode = (both ? both[1] : cell).trim().toUpperCase();
    const subCode = (subCell.trim() || (both ? both[2] : '')).trim().toUpperCase();
    return { projectCode, subCode };
};

/** A code for the template's examples: the first active project (with its first sub code when they're on). */
export const exampleCode = (s: ProjectSettings) => {
    const p = s.projects.find(x => !x.archived);
    if (!s.projectsOn || !p) return '';
    return fileCode(p.code, s.subOn ? p.subs[0]?.code : null);
};

/** "12301 · 00005" (or just the code). */
export const codeText = (project?: string | null, sub?: string | null) => (project ? `${project}${sub ? ` · ${sub}` : ''}` : '');

/** "Project Peko · QA testing" (the names on hover); the code itself when it isn't in the lists. */
export const codeNames = (s: Pick<AtsSettings, 'projects' | 'nonProj'>, project?: string | null, sub?: string | null) => {
    if (!project) return '';
    const p = s.projects.find(x => x.code === project) ?? s.nonProj.find(x => x.code === project);
    if (!p) return project;
    const sb = sub ? (p as TsProject).subs?.find(x => x.code === sub) : undefined;
    const subName = sb?.name ?? sub;
    return `${p.name}${subName ? ` · ${subName}` : ''}`;
};

export const ENTRY_PROJECT_MESSAGES = {
    required: 'Pick a project, or a non-project code such as Break.',
    unknown: 'That project code isn’t in the list.',
    archived: 'That project is archived. Pick another one.',
    sub: 'Pick a sub code.',
    subUnknown: 'That sub code isn’t one of this project’s.',
} as const;

/**
 * An entry's project and sub code per the settings (straight away). Off: nothing is asked (a code already on the
 * entry is kept). On: required or optional; the code must be a project or a non-project code; an archived project only
 * if the entry already had it (`before`); with sub codes on, a project that has sub codes needs one of them.
 * Returns what to store.
 */
export const checkEntryProject = (
    s: ProjectSettings,
    input: { projectCode?: string | null; subCode?: string | null },
    before?: { projectCode?: string; subCode?: string }
): { projectCode?: string; subCode?: string } => {
    const code = String(input.projectCode ?? '')
        .trim()
        .toUpperCase();
    const sub = String(input.subCode ?? '')
        .trim()
        .toUpperCase();
    if (!s.projectsOn) return before?.projectCode ? { projectCode: before.projectCode, ...(before.subCode ? { subCode: before.subCode } : {}) } : {};
    if (!code) {
        if (s.projReq === 'required') fail(ENTRY_PROJECT_MESSAGES.required);
        return {};
    }
    if (s.nonProj.some(x => x.code === code)) return { projectCode: code };
    const p = s.projects.find(x => x.code === code);
    if (!p) fail(ENTRY_PROJECT_MESSAGES.unknown);
    if (p!.archived && before?.projectCode !== code) fail(ENTRY_PROJECT_MESSAGES.archived);
    if (!s.subOn || !p!.subs.length) return { projectCode: code };
    if (!sub) fail(ENTRY_PROJECT_MESSAGES.sub);
    if (!p!.subs.some(x => x.code === sub)) fail(ENTRY_PROJECT_MESSAGES.subUnknown);
    return { projectCode: code, subCode: sub };
};
