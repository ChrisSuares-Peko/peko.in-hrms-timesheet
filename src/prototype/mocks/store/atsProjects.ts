// PROTOTYPE-SETUP (Timesheet module): Payroll settings → Projects. Projects (with sub-projects, archive / restore,
// remove while unused) and non-project codes. Every change saves straight away (no Save button, as in the prototype)
// and is written to the settings change log under Projects. Rules: src/prototype/rules/timesheetProjects.ts.
import type { AtsSettings, ProjectsView, SettingsLogEntry, TsCode, TsProject } from '@src/domains/attendanceTimesheet/types';
import { activeProjectCodes } from '@src/prototype/rules/timesheetEngine';
import { addNonProj, addProject, addSub, removeNonProj, removeProject, removeSub, renameProject, setArchived } from '@src/prototype/rules/timesheetProjects';

import { atsSettings, atsWeeks, getSettings, nowIso, pushSettingsLog } from './atsStore';
import type { DataMode } from '../envelope';

/** Project codes used on any saved entry (current, approved or the baseline reviewers compare with). */
const codesInUse = (mode: DataMode) => {
    const used = new Set<string>();
    Object.values(atsWeeks.get(mode)).forEach(w =>
        [w.entries, w.approvedEntries ?? [], w.baselineEntries ?? []].forEach(list => list.forEach(x => x.projectCode && used.add(x.projectCode)))
    );
    return used;
};

export const projectsView = (mode: DataMode): ProjectsView => {
    const s = getSettings(mode);
    const used = codesInUse(mode);
    return { projectsOn: s.projectsOn, subOn: s.subOn, projects: s.projects.map(p => ({ ...p, inUse: used.has(p.code) })), nonProj: s.nonProj };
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
    const projects = removeProject(s.projects, code, Boolean(p && codesInUse(mode).has(p.code)));
    if (p) log(mode, `projects.${p.code}`, 'Projects', label(p), `Removed ${p.code}`);
    return save(mode, { projects });
};

export const createSub = (mode: DataMode, body: { project?: string; code?: string; name?: string } | undefined) => {
    const projects = addSub(getSettings(mode).projects, String(body?.project ?? ''), body ?? {});
    const p = projects.find(x => x.code === String(body?.project ?? '').toUpperCase())!;
    const sub = p.subs[p.subs.length - 1];
    log(mode, `projects.${p.code}.subs.${sub.code}`, `Project ${p.code}: sub-projects`, null, `Added ${label(sub)}`);
    return save(mode, { projects });
};

export const deleteSub = (mode: DataMode, project: string, sub: string) => {
    const before = findOf(mode, project);
    const projects = removeSub(getSettings(mode).projects, project, sub);
    const gone = before?.subs.find(x => x.code === String(sub ?? '').toUpperCase());
    if (before && gone) log(mode, `projects.${before.code}.subs.${gone.code}`, `Project ${before.code}: sub-projects`, label(gone), `Removed ${gone.code}`);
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
    const nonProj = removeNonProj(s.nonProj, code);
    if (gone) log(mode, `nonProj.${gone.code}`, 'Non-project codes', label(gone), `Removed ${gone.code}`);
    return save(mode, { nonProj });
};
