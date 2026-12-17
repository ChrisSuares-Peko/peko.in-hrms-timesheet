// PROTOTYPE-SETUP (Timesheet update): the Submit day / week / month popup and the workspace's submit block — per
// frequency, short, already sent, approval switches (submit / change / both / none).
import { describe, expect, it } from 'vitest';

import { TS_DEFAULT_RULES } from '@src/prototype/rules/timesheetDefaults';

import type { ShortItem, TimesheetDay, TimesheetWeekView } from '../../types';
import { submitBlockOf, submitPopupOf } from '../submitPopup';

const day = (date: string, logged: number, extra: Partial<TimesheetDay> = {}): TimesheetDay =>
    ({
        date,
        expectedMinutes: 540,
        loggedMinutes: logged,
        gaps: [],
        due: true,
        rules: TS_DEFAULT_RULES,
        fields: { projectCode: false, startTime: true, endTime: true, duration: true },
        entries: [],
        attendance: { status: 'present' },
        ...extra,
    }) as unknown as TimesheetDay;

const view = (days: TimesheetDay[], extra: { start?: string; end?: string; freq?: 'DAILY' | 'WEEKLY' | 'MONTHLY'; short?: ShortItem[]; status?: string; edited?: boolean; submit?: boolean; change?: boolean; canSubmit?: boolean } = {}) =>
    ({
        employee: { managerName: 'Priya Nair' },
        mode: 'both',
        canSubmit: extra.canSubmit ?? true,
        short: extra.short ?? [],
        days,
        week: { status: extra.status ?? 'DRAFT', ...(extra.edited ? { editedAfter: 'APPROVED', baselineEntries: [] } : {}) },
        filing: {
            frequency: extra.freq ?? 'WEEKLY',
            fields: { projectCode: false, startTime: true, endTime: true, duration: true },
            period: { start: extra.start ?? '2026-12-14', end: extra.end ?? '2026-12-20', label: '' },
            autoText: 'Auto-submits every Friday at 11:00 PM.',
            approval: { submit: extra.submit ?? true, change: extra.change ?? true },
        },
    }) as unknown as TimesheetWeekView;

const week = [day('2026-12-14', 540), day('2026-12-15', 540), day('2026-12-16', 0, { due: false })];

describe('submit popup', () => {
    it('weekly: "Submit the week of 14–20 Dec?", the due days and who it goes to', () => {
        const p = submitPopupOf(view(week));
        expect(p).toMatchObject({ kind: 'confirm', word: 'week', title: 'Submit the week of 14–20 Dec?', summary: '2 days · 18h logged.', button: 'Submit for approval' });
        expect(p.note).toBe('It goes to Priya Nair for approval.');
        expect(p.toast).toBe('Sent to Priya Nair for approval');
    });

    it('daily and monthly: the day, or the month', () => {
        expect(submitPopupOf(view([day('2026-12-14', 540)], { start: '2026-12-14', end: '2026-12-14', freq: 'DAILY' }))).toMatchObject({ word: 'day', title: 'Submit Mon 14 Dec?', summary: '1 day · 9h logged.' });
        expect(submitPopupOf(view(week, { start: '2026-12-01', end: '2026-12-31', freq: 'MONTHLY' }))).toMatchObject({ word: 'month', title: 'Submit December 2026?' });
    });

    it('short: blocked ("Log the missing time to submit"); nothing due; already sent', () => {
        const short: ShortItem[] = [{ kind: 'day', date: '2026-12-15', target: 540, logged: 420, gap: 120, gaps: [] }];
        expect(submitPopupOf(view(week, { short })).kind).toBe('short');
        const none = submitPopupOf(view([day('2026-12-16', 0, { due: false })]));
        expect(none.kind).toBe('nothing');
        expect(none.nothingText).toBe('Nothing to submit for the week of 14–20 Dec yet. Days are submitted once they’ve happened and you’ve checked out.');
        const sent = submitPopupOf(view(week, { status: 'SUBMITTED', canSubmit: false }));
        expect(sent.kind).toBe('sent');
        expect(sent.sentText).toBe('The week of 14–20 Dec is already submitted. Editing an entry in it means submitting it again.');
    });

    it('missing details come before short', () => {
        const bad = day('2026-12-14', 540, { entries: [{ id: 'x', date: '2026-12-14', start: '09:00', end: '18:00', mins: 540, description: '' }] });
        const short: ShortItem[] = [{ kind: 'day', date: '2026-12-15', target: 540, logged: 420, gap: 120, gaps: [] }];
        expect(submitPopupOf(view([bad], { short })).kind).toBe('issues');
    });

    it('approval switches: none → "Submit", approved straight away; a change with changes off is kept in the history', () => {
        const off = submitPopupOf(view(week, { submit: false, change: false }));
        expect(off).toMatchObject({ button: 'Submit', note: 'Approval is off, so it’s recorded as approved straight away.', toast: 'Submitted. No approval needed.' });
        const changeOff = submitPopupOf(view(week, { edited: true, submit: true, change: false }));
        expect(changeOff).toMatchObject({ button: 'Submit', note: 'Changes don’t need approval: they’re saved and kept in the history.' });
        const changeOn = submitPopupOf(view(week, { edited: true, submit: false, change: true }));
        expect(changeOn).toMatchObject({ button: 'Submit for approval', toast: 'Changes sent to Priya Nair for approval' });
    });
});

describe('submit block', () => {
    it('"Week of 14 Dec", logged of target over due days, and the auto-submit line', () => {
        expect(submitBlockOf(view(week))).toMatchObject({ title: 'Week of 14 Dec', word: 'week', logged: 1080, target: 1080, line: 'Auto-submits every Friday at 11:00 PM.', short: false });
    });
    it('short: "Log 2h more to submit"', () => {
        const short: ShortItem[] = [{ kind: 'day', date: '2026-12-15', target: 540, logged: 420, gap: 120, gaps: [] }];
        expect(submitBlockOf(view(week, { short })).line).toBe('Log 2h more to submit');
    });
});
