// PROTOTYPE-SETUP (Timesheet update): the workspace's sticky right panel (the prototype's TsEditPanel). "New entry" with
// the date and the entry form (times filled in from a gap or a click on empty time) and a tip line; "Edit entry" with
// Save / Cancel and "Delete entry"; a Break shows its read-only times and a description; a non-editable day shows
// "Read-only." (or why). The form is the same one as everywhere (the entry's week rules, projects, location default).
import { Button } from 'antd';
import dayjs from 'dayjs';

import type { AtsMode, PeriodFiling, TimesheetDay, TimesheetEntry, TimesheetFields } from '../types';
import { BreakLine, breakEntries, sessionOf } from './EntriesPanel';
import EntryForm, { type EntryFormValue } from './EntryForm';
import type { EntryPrefill } from './timeline';

export interface EntrySidePanelProps {
    day: TimesheetDay;
    mode: AtsMode;
    editable: boolean;
    busy?: boolean;
    /** The entry being edited, or a break (by index). */
    entry: TimesheetEntry | null;
    breakIndex: number | null;
    prefill: EntryPrefill | null;
    fields?: TimesheetFields;
    projectCodes?: string[];
    projects?: PeriodFiling['projects'];
    onSave: (day: TimesheetDay, value: EntryFormValue, id?: string) => Promise<boolean> | boolean;
    onDelete: (day: TimesheetDay, id: string) => void;
    onBreakDescription: (day: TimesheetDay, index: number, description: string) => Promise<boolean> | boolean;
    /** Back to "New entry". */
    onClear: () => void;
}

const Head = ({ title, date, action }: { title: string; date?: string; action?: React.ReactNode }) => (
    <div className="mb-2 flex items-center gap-2">
        <b className="text-sm font-medium text-[var(--peko-text)]">{title}</b>
        {date && <span className="text-xs text-[var(--peko-muted)]">{dayjs(date).format('ddd, D MMM')}</span>}
        <span className="ml-auto">{action}</span>
    </div>
);

const EntrySidePanel = ({
    day,
    mode,
    editable,
    busy,
    entry,
    breakIndex,
    prefill,
    fields: periodFields,
    projectCodes,
    projects,
    onSave,
    onDelete,
    onBreakDescription,
    onClear,
}: EntrySidePanelProps) => {
    const fields = day.fields ?? periodFields;
    const session = sessionOf(day);
    const derived = breakEntries(day);
    const common = {
        date: day.date,
        session,
        fields,
        projectCodes,
        overlapAllowed: day.rules?.tsOverlap ?? true,
        projectSettings: projects,
        busy,
        compact: true,
    };
    let body: React.ReactNode;
    if (!editable) {
        body = (
            <>
                <Head title={dayjs(day.date).format('dddd, D MMM')} />
                <p className="m-0 text-xs text-[var(--peko-muted)]">{day.lockReason ?? 'Read-only.'}</p>
            </>
        );
    } else if (breakIndex !== null && day.breaks.some(b => b.index === breakIndex)) {
        const brk = day.breaks.find(b => b.index === breakIndex)!;
        body = (
            <>
                <Head
                    title="Break"
                    action={
                        <Button size="small" type="text" onClick={onClear}>
                            New entry
                        </Button>
                    }
                />
                <p className="mb-2 mt-0 text-xs text-[var(--peko-muted)]">From Start / End break on the attendance card. The times can’t be changed here; add a description.</p>
                <BreakLine day={day} brk={brk} editable showTimes={day.rules?.tsEntry !== 'hours'} onSave={onBreakDescription} />
            </>
        );
    } else if (entry) {
        const e = entry;
        body = (
            <>
                <Head title="Edit entry" date={day.date} />
                <EntryForm
                    key={e.id}
                    {...common}
                    initial={e}
                    others={[...day.entries.filter(o => o.id !== e.id), ...derived]}
                    onCancel={onClear}
                    onSave={async v => {
                        const ok = await onSave(day, v, e.id);
                        if (ok) onClear();
                        return ok;
                    }}
                />
                <Button size="small" type="text" danger className="mt-2" onClick={() => onDelete(day, e.id)} data-delete-entry>
                    Delete entry
                </Button>
            </>
        );
    } else {
        body = (
            <>
                <Head title="New entry" date={day.date} />
                <EntryForm
                    key={`new${day.date}${prefill ? `${prefill.start}${prefill.end}` : ''}`}
                    {...common}
                    quick
                    prefill={prefill}
                    others={[...day.entries, ...derived]}
                    defaultPlace={mode === 'both' ? day.attendance.inPlace ?? null : null}
                    onSave={v => onSave(day, v)}
                />
                <p className="mb-0 mt-2 text-xs text-[var(--peko-muted)]">
                    Click a block on the timeline to edit it, a striped gap to fill it, or empty time to start an entry there.
                </p>
            </>
        );
    }
    return (
        <aside className="rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white p-3 lg:sticky lg:top-3" data-entry-panel>
            {body}
        </aside>
    );
};

export default EntrySidePanel;
