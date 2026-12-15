// PROTOTYPE-SETUP (Timesheet module): projects, sub-projects, non-project codes and the project on an entry.
import { describe, expect, it } from 'vitest';

import { DEFAULT_NON_PROJECT, DEMO_PROJECTS } from '../timesheetDefaults';
import {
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

    it('sub-project codes are unique within a project but repeat across projects', () => {
        expect(P[0].subs.some(s => s.code === '00005')).toBe(true);
        expect(P[1].subs.some(s => s.code === '00005')).toBe(true);
        expect(() => addSub(P, '12301', { code: '00005', name: 'Again' })).toThrow('This project already has that sub-project code.');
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

    it('a sub-project is required when sub-projects are on and the project has some, and must be one of its own', () => {
        expect(() => checkEntryProject(ON, { projectCode: '12301' })).toThrow('Pick a sub-project.');
        expect(() => checkEntryProject(ON, { projectCode: '12302', subCode: '00002' })).toThrow(/isn’t one of this project’s/);
        expect(checkEntryProject(ON, { projectCode: '12302', subCode: '00005' })).toEqual({ projectCode: '12302', subCode: '00005' });
        expect(checkEntryProject(ON, { projectCode: 'ESS-APP' })).toEqual({ projectCode: 'ESS-APP' });
        // Sub-project codes off: only the project.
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
