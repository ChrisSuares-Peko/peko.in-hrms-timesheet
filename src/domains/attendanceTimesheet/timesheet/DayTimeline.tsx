// PROTOTYPE-SETUP (Timesheet update): the selected day as a timeline (the prototype's TsTimeline). An hour grid (44px
// an hour, 8 AM – 6 PM at least, widened to fit); in attendance + timesheet the check-in → check-out window is a light
// band with "In 9:00 AM" / "Out 6:00 PM (auto)" marks. Entries are blocks coloured by project (Break grey, Leave
// purple), overlapping ones side by side; gaps are striped amber blocks ("Not logged 9:00–9:30 AM · click to fill").
// Clicking a block edits it (leave can't be edited); a gap, or empty time (15-minute snap, a 1-hour slot), starts a
// new entry with those times. Hours-only entries sit under the grid as chips ("No set time: 1h 30m · Report").
import type { MouseEvent } from 'react';

import { clockOf, displayTime, entryMins, formatDuration, isTimed, MINUTES_PER_DAY } from '@src/prototype/rules/attendance';
import { codeNames } from '@src/prototype/rules/timesheetProjects';

import type { AtsMode, PeriodFiling, TimesheetDay, TimesheetEntry, TsGap } from '../types';
import { TL_PX, type TlBlock, laneLayout, snapMinute, timelineBlocks, timelineRange } from './timeline';

const PROJECT_COLORS = ['#2E62E8', '#0E9384', '#7A5AF8', '#C11574', '#B54708', '#155EEF'];

/** A block's colour: Break grey, Leave purple, a non-project code grey, else by project (default blue). */
export const blockColor = (b: Pick<TlBlock, 'kind' | 'projectCode'>, projects?: PeriodFiling['projects']) => {
    if (b.kind === 'leave') return '#7A5AF8';
    if (b.kind === 'break' || !b.projectCode) return b.kind === 'break' ? '#667085' : '#2E62E8';
    if (projects?.nonProj.some(p => p.code === b.projectCode)) return '#667085';
    const i = projects?.projects.findIndex(p => p.code === b.projectCode) ?? -1;
    return i < 0 ? '#475467' : PROJECT_COLORS[i % PROJECT_COLORS.length];
};

const clock = (m: number) => displayTime(clockOf(((m % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY));
const hourLabel = (m: number) => clock(m).replace(':00', '');

export interface DayTimelineProps {
    day: TimesheetDay;
    mode: AtsMode;
    today: string;
    editable: boolean;
    projects?: PeriodFiling['projects'];
    /** The block (or chip) being edited. */
    selectedId: string | null;
    onSelect: (b: { entry?: TimesheetEntry; breakIndex?: number; id: string }) => void;
    onEmpty: (minute: number) => void;
    onGap: (gap: TsGap) => void;
}

const DayTimeline = ({ day, mode, today, editable, projects, selectedId, onSelect, onEmpty, onGap }: DayTimelineProps) => {
    const blocks = timelineBlocks(day);
    const w = day.window;
    const band = mode === 'both' && w.kind === 'attendance' && w.startMinutes !== undefined ? { from: w.startMinutes, to: w.endMinutes ?? w.startMinutes } : null;
    const range = timelineRange([...blocks.flatMap(b => [b.from, b.to]), ...(band ? [band.from, band.to] : [])]);
    const y = (m: number) => ((m - range.from) / 60) * TL_PX;
    const height = y(range.to);
    const { lane, lanes } = laneLayout(blocks);
    const gaps = day.date <= today ? day.gaps : [];
    const untimed = day.entries.filter(e => !isTimed(e));
    const hours: number[] = [];
    for (let m = range.from; m <= range.to; m += 60) hours.push(m);
    const a = day.attendance;
    const click = (ev: MouseEvent<HTMLDivElement>) => {
        if (!editable || ev.target !== ev.currentTarget) return;
        const r = ev.currentTarget.getBoundingClientRect();
        onEmpty(snapMinute(range.from, ev.clientY - r.top));
    };
    return (
        <div className="flex min-w-0 flex-col gap-2" data-day-timeline>
            <div className="relative ml-[52px]" style={{ height }}>
                {hours.map(m => (
                    <div key={m} className="pointer-events-none absolute left-0 right-0 border-0 border-t border-solid border-[#EAECF0]" style={{ top: y(m) }}>
                        <span className="absolute -left-[52px] -top-2 w-[46px] text-right text-[11px] text-[var(--peko-muted)]">{hourLabel(m)}</span>
                    </div>
                ))}
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the add row in the side panel is the keyboard path */}
                <div
                    className={`absolute inset-0 ${editable ? 'cursor-copy' : ''}`}
                    onClick={click}
                    title={editable ? 'Click empty time to add an entry' : undefined}
                    data-timeline-area
                >
                    {band && <div className="pointer-events-none absolute left-0 right-0 bg-[#EFF4FF]/70" style={{ top: y(band.from), height: Math.max(2, y(band.to) - y(band.from)) }} data-attendance-band />}
                    {band && a.checkIn && (
                        <span className="pointer-events-none absolute right-1 text-[10px] text-[#175CD3]" style={{ top: Math.max(0, y(band.from) - 14) }}>
                            In {displayTime(a.checkIn)}
                        </span>
                    )}
                    {band && a.checkOut && (
                        <span className="pointer-events-none absolute right-1 text-[10px] text-[#175CD3]" style={{ top: y(band.to) + 2 }}>
                            Out {displayTime(a.checkOut)}
                            {a.auto ? ' (auto)' : ''}
                        </span>
                    )}
                    {blocks.map(b => {
                        const top = y(b.from) + 1;
                        const h = Math.max(18, y(b.to) - y(b.from) - 2);
                        const l = lane.get(b.id) ?? 0;
                        const color = blockColor(b, projects);
                        let label = b.description || 'No description';
                        if (b.kind === 'break') label = `Break${b.description ? ` · ${b.description}` : ''}`;
                        const code = b.projectCode ? `${b.projectCode}${b.subCode ? ` · ${b.subCode}` : ''}` : '';
                        const title = [`${clock(b.from)} – ${clock(b.to)}`, label, projects && b.projectCode ? codeNames(projects, b.projectCode, b.subCode) : code].filter(Boolean).join(' · ');
                        return (
                            <button
                                key={b.id}
                                type="button"
                                disabled={b.kind === 'leave'}
                                onClick={() => onSelect({ id: b.id, entry: b.entry, breakIndex: b.breakIndex })}
                                className={`absolute flex cursor-pointer flex-col overflow-hidden rounded-md border-0 px-2 py-0.5 text-left text-[11px] leading-4 disabled:cursor-default ${selectedId === b.id ? 'ring-2 ring-[#101828]' : ''}`}
                                style={{
                                    top,
                                    height: h,
                                    left: `calc(${(l / lanes) * 100}% + 6px)`,
                                    width: `calc(${100 / lanes}% - 12px)`,
                                    background: `${color}1F`,
                                    borderLeft: `3px solid ${color}`,
                                    color: '#101828',
                                }}
                                title={title}
                                aria-label={title}
                                data-block={b.kind}
                            >
                                <b className="font-medium">
                                    {clock(b.from)} – {clock(b.to)}
                                </b>
                                {h > 18 && <span className="truncate">{label}</span>}
                                {h > 34 && code && <span className="truncate text-[var(--peko-muted)]">{code}</span>}
                            </button>
                        );
                    })}
                    {gaps.map(g => {
                        const gh = Math.max(8, y(g.to) - y(g.from));
                        return (
                            <button
                                key={`gap${g.from}`}
                                type="button"
                                onClick={() => editable && onGap(g)}
                                className="absolute left-1.5 right-1.5 cursor-pointer overflow-hidden rounded-md border border-dashed border-[#F79009] px-2 text-left text-[11px] text-[#B54708]"
                                style={{
                                    top: y(g.from),
                                    height: gh,
                                    background: 'repeating-linear-gradient(45deg, #FFFAEB, #FFFAEB 6px, #FEF0C7 6px, #FEF0C7 12px)',
                                }}
                                aria-label={`Not logged ${g.text}`}
                                data-gap-block
                            >
                                {gh >= 18 ? `Not logged ${g.text}${editable ? ' · click to fill' : ''}` : ''}
                            </button>
                        );
                    })}
                </div>
            </div>
            {untimed.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs" data-untimed>
                    <span className="text-[var(--peko-muted)]">No set time:</span>
                    {untimed.map(e => (
                        <button
                            key={e.id}
                            type="button"
                            onClick={() => onSelect({ id: e.id, entry: e })}
                            className={`cursor-pointer rounded-full border border-solid px-2 py-0.5 text-xs ${selectedId === e.id ? 'border-[#2E62E8] bg-[#EFF4FF] text-[#175CD3]' : 'border-[var(--peko-border)] bg-white text-[var(--peko-text)]'}`}
                        >
                            {formatDuration(entryMins(e))} · {e.description || 'No description'}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default DayTimeline;
