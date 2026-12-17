// PROTOTYPE-SETUP (Timesheet update): the pure parts of the workspace's day timeline (the prototype's TsTimeline) —
// which hours the grid shows, the blocks (entries, recorded breaks, leave / holiday rows) and their lanes when they
// overlap, the 15-minute snap for a click on empty time, and the times a new entry starts with (a gap, or a 1-hour
// slot). Unit tests: ./__tests__/timeline.test.ts.
import { MINUTES_PER_DAY, clockOf, entryEndMinutes, entryStartMinutes, isTimed } from '@src/prototype/rules/attendance';

import type { TimesheetDay, TimesheetEntry, TsGap } from '../types';

/** Pixels per hour on the grid. */
export const TL_PX = 44;

export type TlKind = 'entry' | 'break' | 'leave';

export interface TlBlock {
    /** The entry id, "break:{index}" or the leave row's id. */
    id: string;
    kind: TlKind;
    /** Minutes from the day's midnight (past 1440 = the next day). */
    from: number;
    to: number;
    entry?: TimesheetEntry;
    breakIndex?: number;
    description: string;
    projectCode?: string;
    subCode?: string;
}

/** The day's timed rows as blocks, by start. Hours-only entries aren't blocks (they sit under the grid as chips). */
export const timelineBlocks = (day: Pick<TimesheetDay, 'entries' | 'breaks' | 'leaveRows'>): TlBlock[] =>
    [
        ...day.entries.filter(isTimed).map(
            (e): TlBlock => ({
                id: e.id,
                kind: 'entry',
                from: entryStartMinutes(e),
                to: entryEndMinutes(e),
                entry: e,
                description: e.description,
                projectCode: e.projectCode,
                subCode: e.subCode,
            })
        ),
        ...day.breaks.map((b): TlBlock => ({ id: `break:${b.index}`, kind: 'break', from: b.startMinutes, to: b.endMinutes, breakIndex: b.index, description: b.description })),
        ...(day.leaveRows ?? []).map((l): TlBlock => ({ id: l.id, kind: 'leave', from: l.startMinutes, to: l.endMinutes, description: l.description })),
    ].sort((a, b) => a.from - b.from || a.to - b.to);

/**
 * The hours the grid shows: 8 AM – 6 PM at least, widened (to whole hours) to fit the blocks and the attendance
 * window; at least 10 hours.
 */
export const timelineRange = (points: number[]) => {
    const all = [8 * 60, 18 * 60, ...points];
    const from = Math.floor(Math.min(...all) / 60) * 60;
    const to = Math.max(from + 10 * 60, Math.ceil(Math.max(...all) / 60) * 60);
    return { from, to };
};

/** Overlapping blocks sit side by side: each block's lane (the first free one) and how many lanes there are. */
export const laneLayout = (blocks: Pick<TlBlock, 'id' | 'from' | 'to'>[]) => {
    const ends: number[] = [];
    const lane = new Map<string, number>();
    [...blocks]
        .sort((a, b) => a.from - b.from || a.to - b.to)
        .forEach(b => {
            let i = ends.findIndex(end => end <= b.from);
            if (i < 0) {
                i = ends.length;
                ends.push(0);
            }
            ends[i] = b.to;
            lane.set(b.id, i);
        });
    return { lane, lanes: Math.max(1, ends.length) };
};

/** A click `offsetPx` below the grid's top, snapped to 15 minutes. */
export const snapMinute = (rangeFrom: number, offsetPx: number) => rangeFrom + Math.round(((offsetPx / TL_PX) * 60) / 15) * 15;

/** What a new entry starts with: its start and end clock times (an end past midnight is the next morning). */
export interface EntryPrefill {
    start: string;
    end: string;
}

const clock = (m: number) => clockOf(((m % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY);

/** Empty time clicked at `minute`: a 1-hour slot from there. */
export const slotAt = (minute: number): EntryPrefill => ({ start: clock(minute), end: clock(minute + 60) });

/** A gap ("Not logged 9:00–9:30 AM · fill"): exactly its times. */
export const slotOfGap = (g: Pick<TsGap, 'from' | 'to'>): EntryPrefill => ({ start: clock(g.from), end: clock(g.to) });
