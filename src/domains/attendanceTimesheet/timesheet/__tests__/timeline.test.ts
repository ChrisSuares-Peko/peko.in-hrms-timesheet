// PROTOTYPE-SETUP (Timesheet update): the workspace timeline — clicking a gap or empty time pre-fills the entry times
// (15-minute snap), overlapping blocks sit side by side, the grid widens to fit.
import { describe, expect, it } from 'vitest';

import type { TimesheetEntry } from '../../types';
import { TL_PX, laneLayout, slotAt, slotOfGap, snapMinute, timelineBlocks, timelineRange } from '../timeline';

const entry = (id: string, start: string | null, end: string | null, extra: Partial<TimesheetEntry> = {}): TimesheetEntry => ({
    id,
    date: '2026-12-14',
    start,
    end,
    mins: 60,
    description: id,
    ...extra,
});

describe('timeline', () => {
    it('blocks: timed entries, breaks and leave rows by start; hours-only entries are not blocks', () => {
        const blocks = timelineBlocks({
            entries: [entry('b', '13:00', '17:00', { projectCode: '12301', subCode: '00005' }), entry('a', '09:00', '12:00'), entry('h', null, null)],
            breaks: [{ index: 0, start: '12:00', end: '13:00', startMinutes: 720, endMinutes: 780, minutes: 60, description: 'Lunch', running: false }],
            leaveRows: [],
        });
        expect(blocks.map(b => [b.id, b.kind, b.from, b.to])).toEqual([
            ['a', 'entry', 540, 720],
            ['break:0', 'break', 720, 780],
            ['b', 'entry', 780, 1020],
        ]);
        expect(blocks[2]).toMatchObject({ projectCode: '12301', subCode: '00005' });
    });

    it('range: 8 AM – 6 PM at least, widened to whole hours to fit', () => {
        expect(timelineRange([])).toEqual({ from: 480, to: 1080 });
        expect(timelineRange([7 * 60 + 30, 19 * 60 + 10])).toEqual({ from: 420, to: 1200 });
        // An overnight entry runs past midnight.
        expect(timelineRange([22 * 60, 26 * 60])).toEqual({ from: 480, to: 1560 });
    });

    it('overlapping blocks sit side by side; touching ones share a lane', () => {
        const { lane, lanes } = laneLayout([
            { id: 'a', from: 540, to: 720 },
            { id: 'b', from: 690, to: 1020 },
            { id: 'c', from: 720, to: 780 },
        ]);
        expect(lanes).toBe(2);
        expect([lane.get('a'), lane.get('b'), lane.get('c')]).toEqual([0, 1, 0]);
        expect(laneLayout([{ id: 'x', from: 540, to: 600 }]).lanes).toBe(1);
    });

    it('a click on empty time snaps to 15 minutes and starts a 1-hour entry there', () => {
        // 1h 20m below an 8 AM top → 9:20 → snapped to 9:15.
        expect(snapMinute(480, (80 / 60) * TL_PX)).toBe(555);
        expect(slotAt(555)).toEqual({ start: '09:15', end: '10:15' });
        expect(slotAt(23 * 60 + 30)).toEqual({ start: '23:30', end: '00:30' });
    });

    it('a gap fills with exactly its times', () => {
        expect(slotOfGap({ from: 540, to: 570 })).toEqual({ start: '09:00', end: '09:30' });
    });
});
