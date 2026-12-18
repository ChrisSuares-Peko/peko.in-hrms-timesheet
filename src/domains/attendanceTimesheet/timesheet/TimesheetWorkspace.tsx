// PROTOTYPE-SETUP (Timesheet update): the workspace under the three-month calendar (the prototype's TsWorkspace,
// design option 5). A bar — ‹ week ›, "Show the day as" Timeline / List, Copy previous day (editable days), Download,
// Upload — then three columns: the week's day cards with the submit block (DayCards), the selected day (DayTimeline,
// or the inline EntriesPanel in List view) and the entry panel (EntrySidePanel, Timeline view only).
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { DownloadOutlined, LeftOutlined, RightOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Segmented } from 'antd';
import dayjs from 'dayjs';

import { formatDuration } from '@src/prototype/rules/attendance';

import { fmtWeekRange } from '../components/format';
import type { AtsMode, OvertimeRequest, TimesheetDay, TimesheetEntry, TimesheetWeekView, TsGap } from '../types';
import DayCards from './DayCards';
import DayTimeline from './DayTimeline';
import EntriesPanel from './EntriesPanel';
import type { EntryFormValue } from './EntryForm';
import EntrySidePanel from './EntrySidePanel';
import { type EntryPrefill, slotAt, slotOfGap } from './timeline';

export type DayView = 'timeline' | 'list';

export interface TimesheetWorkspaceProps {
    weekStart: string;
    /** The selected day. */
    date: string;
    today: string;
    mode: AtsMode;
    shiftText: string;
    busy: boolean;
    dayOf: (date: string) => TimesheetDay | null;
    viewOf: (date: string) => TimesheetWeekView | null;
    editable: (day: TimesheetDay) => boolean;
    onPick: (date: string) => void;
    onStepWeek: (dir: 1 | -1) => void;
    onSave: (day: TimesheetDay, value: EntryFormValue, id?: string) => Promise<boolean> | boolean;
    onDelete: (day: TimesheetDay, id: string) => void;
    onBreakDescription: (day: TimesheetDay, index: number, description: string) => Promise<boolean> | boolean;
    onCopyPrevious: (day: TimesheetDay) => void;
    onDownload: () => void;
    onUpload: () => void;
    onSubmit: (view: TimesheetWeekView) => void;
    onFix: (day: TimesheetDay) => void;
    onOvertime: (day: TimesheetDay, minutes: number) => void;
    overtimeOf: (day: TimesheetDay) => number;
    overtimeRequestOf: (date: string) => (OvertimeRequest & { statusLabel: string }) | null;
    /** Entries outlined after "Review entries". */
    highlight?: Set<string>;
    /** Shown while the selected day isn't loaded. */
    loading: ReactNode;
}

const TimesheetWorkspace = ({
    weekStart,
    date,
    today,
    mode,
    shiftText,
    busy,
    dayOf,
    viewOf,
    editable: canEdit,
    onPick,
    onStepWeek,
    onSave,
    onDelete,
    onBreakDescription,
    onCopyPrevious,
    onDownload,
    onUpload,
    onSubmit,
    onFix,
    onOvertime,
    overtimeOf,
    overtimeRequestOf,
    highlight,
    loading,
}: TimesheetWorkspaceProps) => {
    const day = dayOf(date);
    const period = viewOf(date);
    // Hours-only weeks open in List view (no times to place on a timeline).
    const [view, setView] = useState<DayView>('timeline');
    const sized = useRef(false);
    useEffect(() => {
        if (sized.current || !day) return;
        sized.current = true;
        if (day.rules.tsEntry === 'hours') setView('list');
    }, [day]);
    const [selected, setSelected] = useState<{ id: string; entry?: TimesheetEntry; breakIndex?: number } | null>(null);
    const [prefill, setPrefill] = useState<EntryPrefill | null>(null);
    // Another day: back to "New entry".
    useEffect(() => {
        setSelected(null);
        setPrefill(null);
    }, [date]);
    const clear = () => {
        setSelected(null);
        setPrefill(null);
    };
    const fillGap = (d: string, g: TsGap) => {
        setSelected(null);
        setPrefill(slotOfGap(g));
        if (d !== date) onPick(d);
    };
    const weekDates = Array.from({ length: 7 }, (_, i) => dayjs(weekStart).add(i, 'day').format('YYYY-MM-DD'));
    const editable = day ? canEdit(day) : false;
    // The entry being edited, kept fresh after saves.
    const entry = selected?.entry && day ? day.entries.find(e => e.id === selected.id) ?? null : null;
    const filing = period?.filing;
    return (
        <div className="flex min-w-0 flex-col gap-3" data-timesheet-workspace>
            <div className="flex flex-wrap items-center gap-2 rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white px-3 py-2">
                <Button size="small" icon={<LeftOutlined />} aria-label="Previous week" onClick={() => onStepWeek(-1)} />
                <span className="min-w-[150px] text-center text-sm font-medium" data-week-range>
                    {fmtWeekRange(weekStart)}
                </span>
                <Button size="small" icon={<RightOutlined />} aria-label="Next week" onClick={() => onStepWeek(1)} />
                <span className="flex-1" />
                <span className="text-xs text-[var(--peko-muted)]">Show the day as</span>
                <Segmented
                    size="small"
                    value={view}
                    onChange={v => setView(v as DayView)}
                    options={[
                        { value: 'timeline', label: 'Timeline' },
                        { value: 'list', label: 'List' },
                    ]}
                    aria-label="Show the day as"
                />
                {day && editable && (
                    <Button size="small" onClick={() => onCopyPrevious(day)} loading={busy}>
                        Copy previous day
                    </Button>
                )}
                <Button size="small" icon={<DownloadOutlined />} onClick={onDownload}>
                    Download
                </Button>
                <Button size="small" icon={<UploadOutlined />} onClick={onUpload}>
                    Upload
                </Button>
            </div>
            <div className={`tsw-grid ${view === 'list' ? 'tsw-list' : ''}`}>
                <DayCards
                    weekDates={weekDates}
                    dayOf={dayOf}
                    viewOf={viewOf}
                    selected={date}
                    today={today}
                    mode={mode}
                    shiftText={shiftText}
                    overtimeOf={overtimeOf}
                    overtimeRequestOf={overtimeRequestOf}
                    onPick={onPick}
                    onGap={fillGap}
                    onFix={onFix}
                    onOvertime={onOvertime}
                    onSubmit={onSubmit}
                    busy={busy}
                />
                {day ? (
                    <div className="min-w-0 rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white p-3" data-workspace-day>
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                            <b className="text-sm font-medium">{dayjs(day.date).format('dddd, D MMMM')}</b>
                            <span className="ml-auto text-xs text-[var(--peko-muted)]">
                                {day.loggedMinutes ? `Logged ${formatDuration(day.loggedMinutes)} of ${formatDuration(day.expectedMinutes)}` : ''}
                            </span>
                        </div>
                        {view === 'timeline' ? (
                            <DayTimeline
                                day={day}
                                mode={mode}
                                today={today}
                                editable={editable}
                                projects={filing?.projects}
                                selectedId={selected?.id ?? null}
                                onSelect={b => {
                                    setPrefill(null);
                                    setSelected(b);
                                }}
                                onEmpty={m => {
                                    setSelected(null);
                                    setPrefill(slotAt(m));
                                }}
                                onGap={g => fillGap(day.date, g)}
                            />
                        ) : (
                            <EntriesPanel
                                day={day}
                                mode={mode}
                                today={today}
                                editable={editable}
                                busy={busy}
                                overtime={overtimeOf(day)}
                                overtimeRequest={overtimeRequestOf(day.date)}
                                onSave={onSave}
                                onDelete={onDelete}
                                onRequestOvertime={onOvertime}
                                onFix={onFix}
                                onBreakDescription={onBreakDescription}
                                fields={filing?.fields}
                                projectCodes={filing?.projectCodes}
                                projects={filing?.projects}
                                highlight={highlight}
                            />
                        )}
                    </div>
                ) : (
                    loading
                )}
                {view === 'timeline' && day && (
                    <EntrySidePanel
                        day={day}
                        mode={mode}
                        editable={editable}
                        busy={busy}
                        entry={entry}
                        breakIndex={selected?.breakIndex ?? null}
                        prefill={prefill}
                        fields={filing?.fields}
                        projectCodes={filing?.projectCodes}
                        projects={filing?.projects}
                        onSave={async (d, v, id) => {
                            const ok = await onSave(d, v, id);
                            if (ok) setPrefill(null);
                            return ok;
                        }}
                        onDelete={(d, id) => {
                            onDelete(d, id);
                            clear();
                        }}
                        onBreakDescription={onBreakDescription}
                        onClear={clear}
                    />
                )}
            </div>
        </div>
    );
};

export default TimesheetWorkspace;
