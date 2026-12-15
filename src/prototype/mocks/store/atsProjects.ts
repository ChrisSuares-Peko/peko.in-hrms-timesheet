// PROTOTYPE-SETUP (Timesheet module): Payroll settings → Timesheet → Project codes. Projects (with sub codes, archive /
// restore, remove while unused) and non-project codes, with how many entries use each. Every change saves straight away (no Save button, as in the prototype)
// and is written to the settings change log under Projects. Rules: src/prototype/rules/timesheetProjects.ts.
import type { AtsSettings, ProjectsView, SettingsLogEntry, TsCode, TsProject } from '@src/domains/attendanceTimesheet/types';
import { activeProjectCodes } from '@src/prototype/rules/timesheetEngine';
import { addNonProj, addProject, addSub, codeUsage, removeNonProj, removeProject, removeSub, renameProject, setArchived } from '@src/prototype/rules/timesheetProjects';

import { atsSettings, atsWeeks, getSettings, nowIso, pushSettingsLog } from './atsStore';
import type { DataMode } from '../envelope';

/**
 * How many saved entries use each code (current, approved or the baseline reviewers compare with; an entry in more
 * than one counts once).
 */
const usageOf = (mode: DataMode) =>
    codeUsage(Object.values(atsWeeks.get(mode)).flatMap(w => [...w.entries, ...(w.approvedEntries ?? []), ...(w.baselineEntries ?? [])]));

export const projectsView = (mode: DataMode): ProjectsView => {
    const s = getSettings(mode);
    const uses = usageOf(mode);
    return {
        projectsOn: s.projectsOn,
        projReq: s.projReq,
        subOn: s.subOn,
        projects: s.projects.map(p => ({ ...p, inUse: Boolean(uses[p.code]), uses: uses[p.code] ?? 0, subs: p.subs.map(x => ({ ...x, uses: uses[`${p.code}|${x.code}`] ?? 0 })) })),
        nonProj: s.nonProj.map(x => ({ ...x, uses: uses[x.code] ?? 0 })),
    };
};

const log = (mode: DataMode, key: string, label: string, before: string | null, after: string | null) => {
    const at = nowIso();
    const entry: SettingsLogEntry = { id: `SL-${at}-${key}`, at, tab: 'proj', key, label, before: before ?? '—', after: after ?? '—', by: 'Admin / HR' };
    pushSettingsLog(mode, [entry]);
};

const save = (mode: DataMode, patch: Partial<Pick<AtsSettings, 'projects' | 'nonProj'>>) => {
    const cur = getSettings(mode);
    const next = { ...cur, ...patch, updatedAt: nowIso() };
    next.timesheetFiling = { ...next.timesheetFiling, projectCodes: activeProjectCodes(next.projects) };
    atsSettings.set(mode, next);
    return projectsView(mode);
};

const findOf = (mode: DataMode, code: unknown) => getSettings(mode).projects.find(p => p.code === String(code ?? '').toUpperCase());
const label = (p: Pick<TsProject, 'code' | 'name'> | TsCode) => `${p.code} · ${p.name}`;

export const createProject = (mode: DataMode, body: { code?: string; name?: string } | undefined) => {
    const s = getSettings(mode);
    const projects = addProject(s.projects, s.nonProj, body ?? {});
    const added = projects[projects.length - 1];
    log(mode, `projects.${added.code}`, 'Projects', null, `Added ${label(added)}`);
    return save(mode, { projects });
};

/** Rename, archive or restore (whichever the body has). */
export const changeProject = (mode: DataMode, body: { code?: string; name?: string; archived?: boolean } | undefined) => {
    const s = getSettings(mode);
    const before = findOf(mode, body?.code);
    let { projects } = s;
    if (typeof body?.name === 'string') projects = renameProject(projects, String(body?.code ?? ''), body.name);
    if (typeof body?.archived === 'boolean') projects = setArchived(projects, String(body?.code ?? ''), body.archived);
    const after = projects.find(p => p.code === before?.code);
    if (before && after && before.name !== after.name) log(mode, `projects.${after.code}.name`, `Project ${after.code}: name`, before.name, after.name);
    if (before && after && before.archived !== after.archived) log(mode, `projects.${after.code}.archived`, `Project ${after.code}`, before.archived ? 'Archived' : 'Active', after.archived ? 'Archived' : 'Active');
    return save(mode, { projects });
};

export const deleteProject = (mode: DataMode, code: string) => {
    const s = getSettings(mode);
    const p = findOf(mode, code);
    const projects = removeProject(s.projects, code, Boolean(p && usageOf(mode)[p.code]));
    if (p) log(mode, `projects.${p.code}`, 'Projects', label(p), `Removed ${p.code}`);
    return save(mode, { projects });
};

export const createSub = (mode: DataMode, body: { project?: string; code?: string; name?: string } | undefined) => {
    const projects = addSub(getSettings(mode).projects, String(body?.project ?? ''), body ?? {});
    const p = projects.find(x => x.code === String(body?.project ?? '').toUpperCase())!;
    const sub = p.subs[p.subs.length - 1];
    log(mode, `projects.${p.code}.subs.${sub.code}`, `Project ${p.code}: sub codes`, null, `Added ${label(sub)}`);
    return save(mode, { projects });
};

export const deleteSub = (mode: DataMode, project: string, sub: string) => {
    const before = findOf(mode, project);
    const subCode = String(sub ?? '').toUpperCase();
    const projects = removeSub(getSettings(mode).projects, project, sub, Boolean(before && usageOf(mode)[`${before.code}|${subCode}`]));
    const gone = before?.subs.find(x => x.code === subCode);
    if (before && gone) log(mode, `projects.${before.code}.subs.${gone.code}`, `Project ${before.code}: sub codes`, label(gone), `Removed ${gone.code}`);
    return save(mode, { projects });
};

export const createNonProj = (mode: DataMode, body: { code?: string; name?: string } | undefined) => {
    const s = getSettings(mode);
    const nonProj = addNonProj(s.projects, s.nonProj, body ?? {});
    const added = nonProj[nonProj.length - 1];
    log(mode, `nonProj.${added.code}`, 'Non-project codes', null, `Added ${label(added)}`);
    return save(mode, { nonProj });
};

export const deleteNonProj = (mode: DataMode, code: string) => {
    const s = getSettings(mode);
    const gone = s.nonProj.find(x => x.code === String(code ?? '').toUpperCase());
    const nonProj = removeNonProj(s.nonProj, code, Boolean(gone && usageOf(mode)[gone.code]));
    if (gone) log(mode, `nonProj.${gone.code}`, 'Non-project codes', label(gone), `Removed ${gone.code}`);
    return save(mode, { nonProj });
};
