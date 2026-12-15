// PROTOTYPE-SETUP (Timesheet module, step 5): entries follow the rules of their week — start and end or hours only,
// "Overlapping times" — and the project settings as they are now (project / sub-project / non-project codes).
import { beforeEach, describe, expect, it } from 'vitest';

import type { TimesheetEntryInput } from '@src/domains/attendanceTimesheet/types';
import { addDays, entryEndMinutes, isTimed, weekStartOf } from '@src/prototype/rules/attendance';
import { TS_DEFAULT_RULES } from '@src/prototype/rules/timesheetEngine';
import { toCsv } from '@src/prototype/rules/timesheetImport';
import { ENTRY_PROJECT_MESSAGES } from '@src/prototype/rules/timesheetProjects';

import { findEmployee } from '../../data/employees';
import { addEntry, editEntry, previewImport, timesheetExportOf } from '../atsEss';
import { atsSettings, getSettings, today, weekView } from '../atsStore';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;

beforeEach(() => resetAllCollections());

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
const lastMonday = () => addDays(weekStartOf(today()), -7);
/** A weekday last week whose entries all end by 9 PM (so 9:30–10:30 PM is free). */
const freeDay = () =>
    weekView(M, sneha, lastMonday()).days.find(
        d => !d.locked && d.date >= sneha.dateOfJoin && !d.leaveRows?.length && d.entries.every(x => !isTimed(x) || entryEndMinutes(x) <= 21 * 60) && d.breaks.every(b => b.endMinutes <= 21 * 60)
    )!.date;
const entry = (date: string, extra: Partial<TimesheetEntryInput> = {}): TimesheetEntryInput => ({ date, start: '21:30', end: '22:30', description: 'Release checks', ...extra });
const savedOn = (date: string, description: string) => weekView(M, sneha, date).days.find(d => d.date === date)!.entries.find(x => x.description === description);

describe('overlapping times', () => {
    it('off (the default): an entry that overlaps another can’t be saved', () => {
        const date = freeDay();
        addEntry(M, sneha, entry(date));
        expect(() => addEntry(M, sneha, entry(date, { start: '22:00', end: '23:00', description: 'Overlap' }))).toThrow(/^Overlaps with 9:30 PM – 10:30 PM \(Release checks\)\./);
        // Back to back is fine.
        expect(() => addEntry(M, sneha, entry(date, { start: '22:30', end: '23:00', description: 'Next' }))).not.toThrow();
    });

    it('on: tasks can overlap, and the day counts the covered time once', () => {
        set({ tsOverlap: true });
        const date = freeDay();
        const before = weekView(M, sneha, date).days.find(d => d.date === date)!.loggedMinutes;
        addEntry(M, sneha, entry(date));
        addEntry(M, sneha, entry(date, { start: '22:00', end: '23:00', description: 'Overlap' }));
        expect(weekView(M, sneha, date).days.find(d => d.date === date)!.loggedMinutes).toBe(before + 90);
    });

    it('breaks are never overlapped, whatever the setting', () => {
        set({ tsOverlap: true });
        const day = weekView(M, sneha, lastMonday()).days.find(d => d.breaks.length && !d.locked)!;
        const b = day.breaks[0];
        expect(() => addEntry(M, sneha, { date: day.date, start: b.start, end: b.end, description: 'x' })).toThrow(/break/);
    });
});

describe('start and end or hours only, per week', () => {
    it('a week keeps the entry mode it had: last week times, this week hours', () => {
        // Hours only from this week; last week still had start and end times.
        set({ tsEntry: 'hours', tsHist: [{ to: addDays(lastMonday(), 6), at: '', rules: { ...TS_DEFAULT_RULES, tsEntry: 'time' } }] });
        const date = freeDay();
        expect(() => addEntry(M, sneha, { date, mins: 60, description: 'x' })).toThrow('Enter a start and end time.');
        const t = today();
        const v = addEntry(M, sneha, { date: t, mins: 90, description: 'Hours only' });
        expect(v.days.find(d => d.date === t)!.entries.find(x => x.description === 'Hours only')).toMatchObject({ start: null, end: null, mins: 90 });
        expect(v.days.find(d => d.date === t)!.fields).toMatchObject({ startTime: false, endTime: false, duration: true });
    });
});

describe('project codes', () => {
    it('off: nothing is asked for, and a code already on an entry is kept', () => {
        const date = freeDay();
        addEntry(M, sneha, entry(date, { projectCode: '12301' }));
        expect(savedOn(date, 'Release checks')!.projectCode).toBeUndefined();
    });

    it('required: a project or a non-project code; unknown and archived codes are refused', () => {
        set({ projectsOn: true, projReq: 'required' });
        const date = freeDay();
        expect(() => addEntry(M, sneha, entry(date))).toThrow(ENTRY_PROJECT_MESSAGES.required);
        expect(() => addEntry(M, sneha, entry(date, { projectCode: 'NOPE' }))).toThrow(ENTRY_PROJECT_MESSAGES.unknown);
        set({ projects: getSettings(M).projects.map(p => (p.code === 'PAY-V2' ? { ...p, archived: true } : p)) });
        expect(() => addEntry(M, sneha, entry(date, { projectCode: 'PAY-V2' }))).toThrow(ENTRY_PROJECT_MESSAGES.archived);
        addEntry(M, sneha, entry(date, { projectCode: ' break ', description: 'Lunch' }));
        expect(savedOn(date, 'Lunch')!.projectCode).toBe('BREAK');
    });

    it('optional: an entry can have no project', () => {
        set({ projectsOn: true, projReq: 'optional' });
        const date = freeDay();
        expect(() => addEntry(M, sneha, entry(date))).not.toThrow();
    });

    it('sub-project codes: required when the project has some, and must be one of its', () => {
        set({ projectsOn: true, subOn: true });
        const date = freeDay();
        expect(() => addEntry(M, sneha, entry(date, { projectCode: '12301' }))).toThrow(ENTRY_PROJECT_MESSAGES.sub);
        expect(() => addEntry(M, sneha, entry(date, { projectCode: '12302', subCode: '00002' }))).toThrow(ENTRY_PROJECT_MESSAGES.subUnknown);
        addEntry(M, sneha, entry(date, { projectCode: '12301', subCode: '00005' }));
        expect(savedOn(date, 'Release checks')).toMatchObject({ projectCode: '12301', subCode: '00005' });
        // A project with no sub-projects needs none.
        expect(() => addEntry(M, sneha, entry(date, { start: '23:00', end: '23:30', description: 'Other', projectCode: 'ESS-APP' }))).not.toThrow();
    });

    it('an entry on a project archived later can still be edited and keeps it', () => {
        set({ projectsOn: true });
        const date = freeDay();
        addEntry(M, sneha, entry(date, { projectCode: 'PAY-V2' }));
        const saved = savedOn(date, 'Release checks')!;
        set({ projects: getSettings(M).projects.map(p => (p.code === 'PAY-V2' ? { ...p, archived: true } : p)) });
        editEntry(M, sneha, saved.id, entry(date, { projectCode: 'PAY-V2', description: 'Release checks, edited' }));
        expect(savedOn(date, 'Release checks, edited')!.projectCode).toBe('PAY-V2');
    });
});

describe('the week view gives the form what it needs', () => {
    it('project settings, each day’s fields and rules, and where the employee checked in', () => {
        set({ projectsOn: true, subOn: true });
        const v = weekView(M, sneha, lastMonday());
        expect(v.filing.projects).toMatchObject({ projectsOn: true, subOn: true, projReq: 'required' });
        expect(v.filing.projects.nonProj.map(x => x.code)).toContain('BREAK');
        const worked = v.days.find(d => d.attendance.checkIn)!;
        expect(worked.fields).toMatchObject({ startTime: true, endTime: true, projectCode: true });
        expect(worked.rules.tsOverlap).toBe(false);
        expect(worked.attendance.inPlace?.location).toMatch(/OFFICE|HOME|CLIENT/);
    });
});

// PROTOTYPE-SETUP (Timesheet module, step 7): break rows come from attendance — only with attendance + timesheet and
// Breaks on; they count as logged only while lunch is included.
describe('break rows', () => {
    const dayWithBreak = () => weekView(M, sneha, lastMonday()).days.find(d => d.breaks.length && !d.locked)!;

    it('attendance + timesheet, Breaks on: each recorded break is a row, counted while lunch is included', () => {
        const day = dayWithBreak();
        expect(day.breaks[0]).toMatchObject({ start: expect.any(String), end: expect.any(String), minutes: expect.any(Number) });
        set({ lunchIncl: false });
        const after = weekView(M, sneha, day.date).days.find(d => d.date === day.date)!;
        expect(after.breaks).toHaveLength(day.breaks.length);
        expect(after.loggedMinutes).toBe(day.loggedMinutes - day.breaks.reduce((n, b) => n + b.minutes, 0));
    });

    it('Breaks off: no rows, and the time can be logged as an entry', () => {
        const day = dayWithBreak();
        const b = day.breaks[0];
        set({ breaksOn: false });
        const after = weekView(M, sneha, day.date).days.find(d => d.date === day.date)!;
        expect(after.breaks).toEqual([]);
        expect(() => addEntry(M, sneha, { date: day.date, start: b.start, end: b.end, description: 'Lunch', projectCode: 'BREAK' })).not.toThrow();
    });

    it('timesheet only: no break rows (a break is an entry with the BREAK code)', () => {
        set({ attendanceOn: false, timesheetOn: true });
        expect(weekView(M, sneha, lastMonday()).days.every(d => d.breaks.length === 0)).toBe(true);
    });
});

// PROTOTYPE-SETUP (Timesheet module, step 8): a downloaded file uploads back cleanly, sub-project codes included.
describe('download → upload', () => {
    it('round-trips with "12301 / 00005"', () => {
        set({ projectsOn: true, subOn: true, tsOverlap: true });
        const date = freeDay();
        addEntry(M, sneha, entry(date, { projectCode: '12301', subCode: '00005' }));
        const out = timesheetExportOf(M, sneha, date, date);
        const row = out.rows.find(r => r[6] === 'Release checks')!;
        expect(row[5]).toBe('12301 / 00005');
        const preview = previewImport(M, sneha, { csv: toCsv(out.rows) });
        expect(preview.rows!.filter(r => !r.skipped && !r.ready)).toEqual([]);
        expect(preview.rows!.find(r => r.description === 'Release checks')!.skipped).toBe('Already saved');
    });
});
