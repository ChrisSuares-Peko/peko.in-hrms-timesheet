// PROTOTYPE-SETUP: ESS Service 1 (V2) — ESS - Manager copy. The manager's read-only viewer and review use these
// frozen components; the employee's Timesheet tab is redesigned separately (../). Only the entry shape changes here.
// PROTOTYPE-SETUP: ESS Service 1 — the Week view (web only): the seven days as ManagerDayView cards on one shared
// time scale, so the tracks line up. Clicking a date opens it in the Day view.
import ManagerDayView, { DayEditHandlers } from './ManagerDayView';
import type { EntryMark } from './ManagerEntryRow';
import { TimesheetPerspective, trackRange } from './managerHelpers';
import type { AtsMode, PeriodFiling, TimesheetDay, TimesheetFields } from '../../types';

export interface WeekViewProps {
    days: TimesheetDay[];
    today: string;
    atsMode: AtsMode;
    edit?: DayEditHandlers;
    marks?: Map<string, EntryMark>;
    perspective?: TimesheetPerspective;
    onFlagAction?: (day: TimesheetDay) => void;
    onOpenDay?: (date: string) => void;
    /** PROTOTYPE-SETUP (Timesheet filing): the company's task-entry fields. */
    fields?: TimesheetFields;
    /** PROTOTYPE-SETUP (Timesheet module): the project settings (codes and names on entries). */
    projects?: PeriodFiling['projects'];
}

const ManagerWeekView = ({ days, today, atsMode, edit, marks, perspective, onFlagAction, onOpenDay, fields, projects }: WeekViewProps) => {
    const range = trackRange(days);
    return (
        <div className="flex min-w-0 flex-col gap-2.5">
            {days.map(day => (
                <ManagerDayView
                    key={day.date}
                    day={day}
                    today={today}
                    atsMode={atsMode}
                    range={range}
                    compact
                    edit={edit}
                    marks={marks}
                    perspective={perspective}
                    onFlagAction={onFlagAction}
                    onOpen={onOpenDay}
                    fields={fields}
                    projects={projects}
                />
            ))}
        </div>
    );
};

export default ManagerWeekView;
