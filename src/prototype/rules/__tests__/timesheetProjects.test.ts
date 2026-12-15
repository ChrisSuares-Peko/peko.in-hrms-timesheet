// PROTOTYPE-SETUP (Timesheet module): projects, sub codes, non-project codes and the project on an entry.
import { describe, expect, it } from 'vitest';

import { DEFAULT_NON_PROJECT, DEMO_PROJECTS } from '../timesheetDefaults';
import {
    codeUsage,
    filterProjects,
    projectStats,
    usedText,
    addNonProj,
    addProject,
    addSub,
    checkEntryProject,
    codeNames,
    codeText,
    projectOptions,
    removeNonProj,
    removeProject,
    removeSub,
    renameProject,
    setArchived,
} from '../timesheetProjects';

const P = DEMO_PROJECTS;
const NP = DEFAULT_NON_PROJECT;
const ON = { projectsOn: true, projReq: 'required' as const, subOn: true, projects: P, nonProj: NP };

describe('project codes', () => {
    it('are unique across projects and non-project codes, stored upper-case', () => {
        const next = addProject(P, NP, { code: ' new-1 ', name: ' New project ' });
        expect(next[next.length - 1]).toEqual({ code: 'NEW-1', name: 'New project', archived: false, subs: [] });
        expect(() => addProject(P, NP, { code: '12301', name: 'Again' })).toThrow('That code is already used. Project codes have to be unique.');
        expect(() => addProject(P, NP, { code: 'break', name: 'Break project' })).toThrow(/already used/);
        expect(() => addProject(P, NP, { code: 'X', name: '' })).toThrow('Add a code and a name.');
        expect(() => addNonProj(P, NP, { code: '12302', name: 'Clash' })).toThrow('That code is already used.');
    });

    it('sub codes are unique within a project but repeat across projects', () => {
        expect(P[0].subs.some(s => s.code === '00005')).toBe(true);
        expect(P[1].subs.some(s => s.code === '00005')).toBe(true);
        expect(() => addSub(P, '12301', { code: '00005', name: 'Again' })).toThrow('This project already has that sub code.');
        const next = addSub(P, 'pay-v2', { code: '00005', name: 'QA testing' });
        expect(next.find(p => p.code === 'PAY-V2')?.subs).toEqual([{ code: '00005', name: 'QA testing' }]);
        expect(removeSub(next, 'PAY-V2', '00005').find(p => p.code === 'PAY-V2')?.subs).toEqual([]);
    });

    it('rename, archive / restore; remove only while no entry uses it', () => {
        expect(renameProject(P, '12301', 'Peko').find(p => p.code === '12301')?.name).toBe('Peko');
        expect(() => renameProject(P, '12301', '  ')).toThrow(/name/);
        expect(setArchived(P, '12302', true).find(p => p.code === '12302')?.archived).toBe(true);
        expect(() => removeProject(P, '12301', true)).toThrow(/Archive it instead/);
        expect(removeProject(P, '12301', false).some(p => p.code === '12301')).toBe(false);
        expect(() => removeProject(P, 'NOPE', false)).toThrow(/isn’t in the list/);
    });

    it('BREAK stays', () => {
        expect(() => removeNonProj(NP, 'BREAK')).toThrow('BREAK can’t be removed.');
        expect(removeNonProj(NP, 'admin').map(x => x.code)).toEqual(['BREAK', 'TRAINING']);
    });
});

describe('the project on an entry', () => {
    const archived = setArchived(P, 'PAY-V2', true);

    it('archived projects are hidden for new entries, kept on entries that use them', () => {
        const opts = projectOptions({ ...ON, projects: archived });
        expect(opts.projects.some(p => p.code === 'PAY-V2')).toBe(false);
        expect(opts.nonProject.map(x => x.code)).toEqual(['BREAK', 'ADMIN', 'TRAINING']);
        expect(projectOptions({ ...ON, projects: archived }, 'PAY-V2').projects.find(p => p.code === 'PAY-V2')).toMatchObject({ archived: true });
        expect(() => checkEntryProject({ ...ON, projects: archived }, { projectCode: 'PAY-V2' })).toThrow(/archived/);
        expect(checkEntryProject({ ...ON, projects: archived }, { projectCode: 'PAY-V2' }, { projectCode: 'PAY-V2' })).toEqual({ projectCode: 'PAY-V2' });
    });

    it('required vs optional', () => {
        expect(() => checkEntryProject(ON, { projectCode: '' })).toThrow(/Pick a project/);
        expect(checkEntryProject({ ...ON, projReq: 'optional' }, { projectCode: '' })).toEqual({});
        expect(checkEntryProject(ON, { projectCode: 'break' })).toEqual({ projectCode: 'BREAK' });
        expect(() => checkEntryProject(ON, { projectCode: 'XYZ' })).toThrow(/isn’t in the list/);
    });

    it('a sub code is required when sub codes are on and the project has some, and must be one of its own', () => {
        expect(() => checkEntryProject(ON, { projectCode: '12301' })).toThrow('Pick a sub code.');
        expect(() => checkEntryProject(ON, { projectCode: '12302', subCode: '00002' })).toThrow(/isn’t one of this project’s/);
        expect(checkEntryProject(ON, { projectCode: '12302', subCode: '00005' })).toEqual({ projectCode: '12302', subCode: '00005' });
        expect(checkEntryProject(ON, { projectCode: 'ESS-APP' })).toEqual({ projectCode: 'ESS-APP' });
        // Sub codes off: only the project.
        expect(checkEntryProject({ ...ON, subOn: false }, { projectCode: '12301', subCode: '00001' })).toEqual({ projectCode: '12301' });
        expect(projectOptions({ ...ON, subOn: false }).projects[0].subs).toEqual([]);
    });

    it('codes off: nothing asked, a code already on the entry is kept', () => {
        const off = { ...ON, projectsOn: false };
        expect(checkEntryProject(off, { projectCode: '' })).toEqual({});
        expect(checkEntryProject(off, { projectCode: '' }, { projectCode: '12301', subCode: '00001' })).toEqual({ projectCode: '12301', subCode: '00001' });
    });

    it('labels: "12301 · 00005" with the names on hover', () => {
        expect(codeText('12301', '00005')).toBe('12301 · 00005');
        expect(codeText('BREAK')).toBe('BREAK');
        expect(codeNames(ON, '12301', '00005')).toBe('Project Peko · QA testing');
        expect(codeNames(ON, 'ADMIN')).toBe('Admin');
        expect(codeNames(ON, 'OLD-1')).toBe('OLD-1');
    });
});

// PROTOTYPE-SETUP (Timesheet module, Project codes page): usage, removal while unused, search, Show and the tiles.
describe('the Project codes page', () => {
    it('counts each entry once per project and per project + sub code', () => {
        const uses = codeUsage([
            { id: 'a', projectCode: '12301', subCode: '00005' },
            { id: 'b', projectCode: '12301', subCode: '00005' },
            { id: 'b', projectCode: '12301', subCode: '00005' },
            { id: 'c', projectCode: '12302', subCode: '00005' },
            { id: 'd', projectCode: 'BREAK' },
            { id: 'e' },
        ]);
        expect(uses).toEqual({ '12301': 2, '12301|00005': 2, '12302': 1, '12302|00005': 1, BREAK: 1 });
        expect(usedText(0)).toBe('Not used');
        expect(usedText(1)).toBe('1 entry');
        expect(usedText(3)).toBe('3 entries');
    });

    it('sub codes and non-project codes can only be removed while unused; BREAK is built in', () => {
        expect(() => removeSub(P, '12301', '00005', true)).toThrow('Entries use this sub code, so it can’t be removed.');
        expect(removeSub(P, '12301', '00005', false).find(p => p.code === '12301')!.subs.some(x => x.code === '00005')).toBe(false);
        expect(() => removeNonProj(DEFAULT_NON_PROJECT, 'ADMIN', true)).toThrow('Entries use this code, so it can’t be removed.');
        expect(() => removeNonProj(DEFAULT_NON_PROJECT, 'BREAK', false)).toThrow(/BREAK/);
    });

    it('search covers code, project name, sub code and its name; Show filters by status', () => {
        const list = [...P, { code: 'OLD-1', name: 'Old work', archived: true, subs: [] }];
        expect(filterProjects(list, 'zoho', 'active').map(p => p.code)).toEqual(['12302']);
        expect(filterProjects(list, 'qa testing', 'active').map(p => p.code)).toEqual(['12301', '12302']);
        expect(filterProjects(list, '00002', 'active').map(p => p.code)).toEqual(['12301']);
        expect(filterProjects(list, '', 'archived').map(p => p.code)).toEqual(['OLD-1']);
        expect(filterProjects(list, '', 'all')).toHaveLength(list.length);
        expect(filterProjects(list, 'old', 'active')).toEqual([]);
    });

    it('tiles: active, sub codes on active projects, non-project codes, archived', () => {
        const list = [...P, { code: 'OLD-1', name: 'Old work', archived: true, subs: [{ code: 'X', name: 'x' }] }];
        expect(projectStats(list, DEFAULT_NON_PROJECT)).toEqual({ active: P.length, archived: 1, all: P.length + 1, subs: 9, nonProj: 3 });
    });
});
