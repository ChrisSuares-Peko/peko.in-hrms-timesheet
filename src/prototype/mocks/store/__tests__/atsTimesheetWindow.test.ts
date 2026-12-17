// PROTOTYPE-SETUP (Timesheet update, part 2): how far back employees can log or change time (tsWindow, default 30 days,
// 0 = no limit) — checked on the server for adding, editing, deleting and uploading; older days are read-only in the
// week view, but the period can still be submitted.
import { beforeEach, describe, expect, it } from 'vitest';

import { addDays } from '@src/prototype/rules/attendance';
import { tsEditable, tsExtrasOf, windowRowText, windowText } from '@src/prototype/rules/timesheetEngine';

import { findEmployee } from '../../data/employees';
import { addEntry, deleteEntry, editEntry, previewImport } from '../atsEss';
import { atsPayroll, atsSettings, getSettings, today, weekView } from '../atsStore';
import { updateSettings } from '../atsTeam';
import { resetAllCollections } from '../persistentStore';

const M = 'dummy' as const;
const sneha = findEmployee(1002)!;

beforeEach(() => {
    resetAllCollections();
    atsPayroll.set(M, { processed: {} });
});

const set = (patch: Partial<ReturnType<typeof getSettings>>) => atsSettings.update(M, s => ({ ...s, ...patch }));
/** A day 31–60 days back with an entry of Sneha's. */
const oldDay = () => {
    for (let i = 31; i < 60; i += 1) {
        const d = addDays(today(), -i);
        const entry = weekView(M, sneha, d).week.entries.find(x => x.date === d);
        if (entry) return { d, entry };
    }
    throw new Error('no entry 31–60 days back in the seed');
};

describe('how far back (rules)', () => {
    it('within the window (or no limit); later days are fine', () => {
        expect(tsEditable('2026-11-17', '2026-12-17', 30)).toBe(true);
        expect(tsEditable('2026-11-16', '2026-12-17', 30)).toBe(false);
        expect(tsEditable('2020-01-01', '2026-12-17', 0)).toBe(true);
        expect(tsEditable('2026-12-20', '2026-12-17', 30)).toBe(true);
        expect(windowText(30)).toBe('Time can only be logged or changed for the last 30 days. Contact HR to change this day.');
        expect(windowRowText(30)).toBe('Older than 30 days: can’t be changed');
    });

    it('default 30; invalid values keep the current one', () => {
        expect(tsExtrasOf(undefined).tsWindow).toBe(30);
        expect(tsExtrasOf({ tsWindow: -1 }).tsWindow).toBe(30);
        expect(tsExtrasOf({ tsWindow: 0 }).tsWindow).toBe(0);
    });
});

describe('how far back (server)', () => {
    it('adding, editing and deleting an older day are refused for the employee', () => {
        const { d, entry } = oldDay();
        const msg = windowText(30);
        expect(() => addEntry(M, sneha, { ...entry, date: d, start: '23:00', end: '23:30' })).toThrow(msg);
        expect(() => editEntry(M, sneha, entry.id, { ...entry, description: 'Changed' })).toThrow(msg);
        expect(() => deleteEntry(M, sneha, entry.id)).toThrow(msg);
        // A recent day can't be moved back past the window either.
        const recent = weekView(M, sneha, today()).week.entries[0] ?? weekView(M, sneha, addDays(today(), -7)).week.entries[0];
        expect(() => editEntry(M, sneha, recent.id, { ...recent, date: d })).toThrow();
    });

    it('0 = no limit; a setting saved from Payroll settings applies straight away', () => {
        const { entry } = oldDay();
        updateSettings(M, { tsWindow: 0 });
        expect(getSettings(M).tsWindow).toBe(0);
        expect(() => editEntry(M, sneha, entry.id, { ...entry, description: `${entry.description} (fixed)` })).not.toThrow();
    });

    it('the week view: older days are read-only with the reason; the period can still be submitted', () => {
        set({ tsApprSubmit: true });
        const { d } = oldDay();
        const v = weekView(M, sneha, d);
        expect(v.days.find(x => x.date === d)).toMatchObject({ locked: true, windowLocked: true, lockReason: windowText(30) });
        if (v.week.status === 'DRAFT' && v.days.every(x => x.windowLocked)) expect(v.editMode).not.toBe('locked');
    });

    it('upload: older rows are refused with "Older than 30 days: can’t be changed"', () => {
        const { d } = oldDay();
        const [y, m, day] = d.split('-');
        const csv = `Date,Start time,End time,Hours,Location,Project code,Description\n${day}/${m}/${y},23:00,23:30,,Office,,Late call`;
        const preview = previewImport(M, sneha, { csv });
        expect(preview.rows?.[0]).toMatchObject({ ready: false });
        expect(JSON.stringify(preview.rows?.[0])).toContain('Older than 30 days: can’t be changed');
    });
});
