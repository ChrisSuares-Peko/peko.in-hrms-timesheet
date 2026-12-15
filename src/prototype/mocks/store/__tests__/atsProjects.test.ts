// PROTOTYPE-SETUP (Timesheet module): Payroll settings → Projects in the store — saved straight away, logged, and a
// project an entry uses can't be removed.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays, weekStartOf } from '@src/prototype/rules/attendance';

import { findEmployee } from '../../data/employees';
import { addEntry } from '../atsEss';
import { changeProject, createNonProj, createProject, createSub, deleteNonProj, deleteProject, deleteSub, projectsView } from '../atsProjects';
import { getSettings, settingsLogOf, today } from '../atsStore';
import { updateSettings } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const sneha = findEmployee(1002)!;

const M = 'dummy' as const;

beforeEach(() => resetAllCollections());

describe('Payroll settings → Projects', () => {
    it('add, rename, archive and remove a project; each change is logged under Projects', () => {
        createProject(M, { code: 'p-9', name: 'Pilot' });
        expect(getSettings(M).projects.find(p => p.code === 'P-9')).toMatchObject({ name: 'Pilot', archived: false });
        changeProject(M, { code: 'P-9', name: 'Pilot 2' });
        changeProject(M, { code: 'P-9', archived: true });
        expect(getSettings(M).projects.find(p => p.code === 'P-9')).toMatchObject({ name: 'Pilot 2', archived: true });
        expect(getSettings(M).timesheetFiling.projectCodes).not.toContain('P-9');
        deleteProject(M, 'P-9');
        expect(getSettings(M).projects.some(p => p.code === 'P-9')).toBe(false);
        const log = settingsLogOf(M, 'proj');
        expect(log.map(e => e.label)).toEqual(expect.arrayContaining(['Projects', 'Project P-9: name', 'Project P-9']));
        expect(log.find(e => e.label === 'Project P-9')).toMatchObject({ before: 'Active', after: 'Archived' });
    });

    it('a project the seeded entries use can’t be removed', () => {
        const used = projectsView(M).projects.find(p => p.inUse);
        expect(used).toBeDefined();
        expect(() => deleteProject(M, used!.code)).toThrow(/Archive it instead/);
    });

    it('sub codes and non-project codes', () => {
        createSub(M, { project: '12302', code: '00002', name: 'Project management' });
        expect(getSettings(M).projects.find(p => p.code === '12302')?.subs.map(s => s.code)).toContain('00002');
        deleteSub(M, '12302', '00002');
        expect(getSettings(M).projects.find(p => p.code === '12302')?.subs.map(s => s.code)).not.toContain('00002');
        createNonProj(M, { code: 'meet', name: 'Internal meetings' });
        expect(getSettings(M).nonProj.map(x => x.code)).toContain('MEET');
        deleteNonProj(M, 'MEET');
        expect(() => deleteNonProj(M, 'BREAK')).toThrow(/BREAK/);
        expect(() => createNonProj(M, { code: '12301', name: 'x' })).toThrow(/already used/);
    });

    // PROTOTYPE-SETUP (Timesheet module, Project codes page): "Used in" counts, and removal only while unused.
    it('usage counts per project, sub code and non-project code; codes in use can’t be removed', () => {
        updateSettings(M, { projectsOn: true, subOn: true, tsOverlap: true });
        const date = addDays(weekStartOf(today()), -7);
        const before = projectsView(M);
        addEntry(M, sneha, { date, start: '21:00', end: '21:30', description: 'QA', projectCode: '12302', subCode: '00006' });
        addEntry(M, sneha, { date, start: '21:30', end: '22:00', description: 'Admin', projectCode: 'ADMIN' });
        const after = projectsView(M);
        const p = after.projects.find(x => x.code === '12302')!;
        expect(p.uses).toBe(before.projects.find(x => x.code === '12302')!.uses + 1);
        expect(p.subs.find(x => x.code === '00006')!.uses).toBeGreaterThanOrEqual(1);
        expect(after.nonProj.find(x => x.code === 'ADMIN')!.uses).toBeGreaterThanOrEqual(1);
        expect(after.projReq).toBe('required');
        expect(() => deleteSub(M, '12302', '00006')).toThrow(/sub code/);
        expect(() => deleteNonProj(M, 'ADMIN')).toThrow(/can’t be removed/);
        expect(() => deleteProject(M, '12302')).toThrow(/Archive it instead/);
    });
});
