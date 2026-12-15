// PROTOTYPE-SETUP (Timesheet module, step 8): upload / download with the timesheet rules — project, non-project and
// sub-project codes ("12301 / 00005"), each date's entry mode, overlaps only refused when "Overlapping times" is off.
import { describe, expect, it } from 'vitest';

import type { TimesheetEntry, TimesheetFields } from '@src/domains/attendanceTimesheet/types';

import { DEFAULT_FILING, DEFAULT_SETTINGS } from '../attendance';
import { ImportContext, analyseImport, exportEntryRow } from '../timesheetImport';
import { ENTRY_PROJECT_MESSAGES, exampleCode, fileCode, parseFileCode } from '../timesheetProjects';

const TODAY = '2026-10-21';
const TIMES: TimesheetFields = { ...DEFAULT_FILING.fields, projectCode: false };
const HOURS: TimesheetFields = { startTime: false, endTime: false, duration: true, projectCode: false };
const PROJECTS = { projectsOn: true, projReq: 'required' as const, subOn: true, projects: DEFAULT_SETTINGS.projects, nonProj: DEFAULT_SETTINGS.nonProj };

const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
    today: TODAY,
    fields: TIMES,
    projectCodes: [],
    isLocked: () => false,
    dateOfJoin: '2024-01-01',
    existingOn: () => [],
    projects: PROJECTS,
    rulesOn: () => ({ fields: TIMES, overlap: false }),
    ...over,
});
const HEADER = 'Date,Start time,End time,Hours,Location,Project code,Description';
const file = (...rows: string[]) => [HEADER, ...rows].join('\n');

describe('codes in a file', () => {
    it('"12301 / 00005" splits; a code with a slash and no spaces stays whole; a Sub-project code column wins', () => {
        expect(parseFileCode('12301 / 00005')).toEqual({ projectCode: '12301', subCode: '00005' });
        expect(parseFileCode('ab/12')).toEqual({ projectCode: 'AB/12', subCode: '' });
        expect(parseFileCode('12301', '00002')).toEqual({ projectCode: '12301', subCode: '00002' });
        expect(fileCode('12301', '00005')).toBe('12301 / 00005');
        expect(fileCode('BREAK')).toBe('BREAK');
    });

    it('the download writes "12301 / 00005" in the Project code column', () => {
        const x: TimesheetEntry = { id: 'a', date: '2026-10-19', start: '09:00', end: '10:00', mins: 60, description: 'QA', projectCode: '12301', subCode: '00005' };
        expect(exportEntryRow(x, 'Saved', true)[5]).toBe('12301 / 00005');
    });

    it('the template example uses an active project and its first sub-project', () => {
        expect(exampleCode(PROJECTS)).toBe('12301 / 00001');
        expect(exampleCode({ ...PROJECTS, subOn: false })).toBe('12301');
        expect(exampleCode({ ...PROJECTS, projectsOn: false })).toBe('');
    });
});

describe('upload rules', () => {
    it('project codes: required, non-project accepted, unknown / archived refused, sub-project required and must belong', () => {
        const archived = { ...PROJECTS, projects: PROJECTS.projects.map(p => (p.code === 'PAY-V2' ? { ...p, archived: true } : p)) };
        const p = analyseImport(
            file(
                '2026-10-19,09:00,10:00,,Office,,No code',
                '2026-10-19,10:00,11:00,,Office,BREAK,Lunch',
                '2026-10-19,11:00,12:00,,Office,NOPE,Unknown',
                '2026-10-19,12:00,13:00,,Office,PAY-V2,Archived',
                '2026-10-19,13:00,14:00,,Office,12301,No sub',
                '2026-10-19,14:00,15:00,,Office,12302 / 00002,Wrong sub',
                '2026-10-19,15:00,16:00,,Office,12301 / 00005,QA'
            ),
            ctx({ projects: archived })
        );
        expect(p.rows!.map(r => r.reason ?? 'ready')).toEqual([
            ENTRY_PROJECT_MESSAGES.required.replace(/\.$/, ''),
            'ready',
            ENTRY_PROJECT_MESSAGES.unknown.replace(/\.$/, ''),
            ENTRY_PROJECT_MESSAGES.archived.replace(/\.$/, ''),
            ENTRY_PROJECT_MESSAGES.sub.replace(/\.$/, ''),
            ENTRY_PROJECT_MESSAGES.subUnknown.replace(/\.$/, ''),
            'ready',
        ]);
        expect(p.rows![6].entry).toMatchObject({ projectCode: '12301', subCode: '00005' });
    });

    it('optional codes: a row with none is ready; codes off: the column is ignored', () => {
        expect(analyseImport(file('2026-10-19,09:00,10:00,,Office,,Work'), ctx({ projects: { ...PROJECTS, projReq: 'optional' } })).ready).toBe(1);
        const off = analyseImport(file('2026-10-19,09:00,10:00,,Office,12301,Work'), ctx({ projects: { ...PROJECTS, projectsOn: false } }));
        expect(off.ready).toBe(1);
        expect(off.rows![0].entry!.projectCode).toBeUndefined();
    });

    it('a Sub-project code column is read', () => {
        const p = analyseImport(['Date,Start time,End time,Location,Project code,Sub-project code,Description', '2026-10-19,09:00,10:00,Office,12301,00003,Design'].join('\n'), ctx());
        expect(p.rows![0].entry).toMatchObject({ projectCode: '12301', subCode: '00003' });
    });

    it('overlaps: refused when off, ready with a note when on', () => {
        const rows = file('2026-10-19,09:00,11:00,,Office,BREAK,One', '2026-10-19,10:00,12:00,,Office,BREAK,Two');
        expect(analyseImport(rows, ctx()).rows![1]).toMatchObject({ ready: false, reason: expect.stringMatching(/^Overlaps 9:00 AM – 11:00 AM/) });
        expect(analyseImport(rows, ctx({ rulesOn: () => ({ fields: TIMES, overlap: true }) })).rows![1]).toMatchObject({ ready: true, note: expect.stringMatching(/^Overlaps/) });
    });

    it('each date follows its week: times one week, hours only the next', () => {
        const rulesOn = (d: string) => (d >= '2026-10-26' ? { fields: HOURS, overlap: true } : { fields: TIMES, overlap: false });
        const p = analyseImport(file('2026-10-23,,,2,Office,BREAK,Needs times', '2026-10-26,,,2,Office,BREAK,Hours ok'), ctx({ rulesOn }));
        expect(p.rows![0]).toMatchObject({ ready: false });
        expect(p.rows![1]).toMatchObject({ ready: true, entry: { start: null, end: null, mins: 120 } });
    });
});
