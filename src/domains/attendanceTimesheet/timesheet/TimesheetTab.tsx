// PROTOTYPE-SETUP: ESS Service 1 — the employee's Timesheet tab (modes 'both' and 'timesheet').
//   1. top area  — three-month calendar (65%); the Notices panel (35%, same height, scrolls inside): the focused
//                  period, "Needs your action" across all periods, unlogged hours, history (HR rules, Slice 3)
//   2. workspace — PROTOTYPE-SETUP (Timesheet update, design option 5): ‹ week › with Timeline / List, Copy previous
//                  day, Download, Upload; the week's day cards with the submit block; the selected day's timeline (or
//                  list); the entry panel (TimesheetWorkspace).
// Every change saves straight away (PROTOTYPE-SETUP: Final batch, Slice 1); editing a period that's with the manager,
// with Payroll or approved moves it back to Draft. 'both' mode flags time logged outside check-in hours and offers a
// correction; past days with extra time offer overtime.
// PROTOTYPE-SETUP (Timesheet update): Submit day / week / month sends the selected day's filing period through one
// popup (SubmitPeriodModal): nothing due yet, short ("Log the missing time to submit"), missing details, already
// submitted, or the confirmation ("Submit for approval" / "Submit" per the approval switches). The toast only shows
// once the server has accepted it; a second click can't submit twice.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Skeleton } from 'antd';

import { ESS_CARD } from '@src/components/ess/essTokens';
import { useAppDispatch } from '@src/hooks/store';
import { DEFAULT_SETTINGS, addDays, displayTime, isDerivedRow } from '@src/prototype/rules/attendance';
import { reviewPeriod } from '@src/prototype/rules/timesheetFiling';
import { exampleCode } from '@src/prototype/rules/timesheetProjects';
import { showToast } from '@src/slices/apiSlice';

import {
    addEntry,
    deleteEntry,
    editEntry,
    getAtsSettings,
    getOvertime,
    getTimesheetMonth,
    getTimesheetNotices,
    getTimesheetPeriods,
    submitWeek,
    updateBreakDescription,
} from '../api';
import { dayOvertime } from './dayModel';
import CorrectionModal from '../components/CorrectionModal';
import OvertimeRequestModal from '../components/OvertimeRequestModal';
import { useAtsScope } from '../hooks/useAtsScope';
import type { AtsTab, CorrectionTimes, FilingFrequency, OvertimeView, TimesheetDay, TimesheetNotices, TimesheetWeekView } from '../types';
import Calendar3, { inRangeFor } from './Calendar3';
import type { EntryFormValue } from './EntryForm';
import { DownloadModal, UploadModal } from './ImportModals';
import NoticesPanel from './NoticesPanel';
import SubmitPeriodModal from './SubmitPeriodModal';
import { submitPopupOf } from './submitPopup';
import './timesheet.css';
import TimesheetWorkspace from './TimesheetWorkspace';
import { useCalendarMonths } from './useCalendarMonths';
import { isListedDay, useTimesheetNav } from './useTimesheetNav';
import WeekStatusCard from './WeekStatusCard';
import { fmtDay } from '../components/format';

export interface TimesheetTabProps {
    /** Called after anything changes (entries, upload, submit, correction) so the section can refresh counts. */
    onChanged?: () => void;
    /** PROTOTYPE-SETUP (Overview, Slice 2): open on this day (Week view, the day's panel open). */
    initialDate?: string;
    /** PROTOTYPE-SETUP (HR rules, Slice 3): Notices' "Go to attendance" / "Review overtime" switch tabs. */
    onGoTab?: (tab: AtsTab) => void;
}

interface CorrectionTarget {
    date: string;
    initial: CorrectionTimes;
    current: CorrectionTimes & { open?: boolean };
}


const TimesheetTab = ({ onChanged, initialDate, onGoTab }: TimesheetTabProps) => {
    const scope = useAtsScope();
    const dispatch = useAppDispatch();
    const loadRange = useCallback((from: string, to: string) => getTimesheetPeriods(scope, from, to), [scope]);
    const loadMonth = useCallback((m: string) => getTimesheetMonth(scope, m), [scope]);
    const [frequency, setFrequency] = useState<FilingFrequency | undefined>();
    const nav = useTimesheetNav({ loadRange, initialDate, frequency, weekOnly: true });
    const { today, focusWeek, setWeek, reload } = nav;

    const [busy, setBusy] = useState(false);
    const [correction, setCorrection] = useState<CorrectionTarget | null>(null);
    const [overtimeAsk, setOvertimeAsk] = useState<{ date: string; minutes: number } | null>(null);
    /** Bumped after every change so the calendar colours and overtime refresh. */
    const [changeKey, setChangeKey] = useState(0);
    const [overtime, setOvertime] = useState<OvertimeView | null>(null);
    const [notices, setNotices] = useState<TimesheetNotices | null>(null);
    const [shift, setShift] = useState(DEFAULT_SETTINGS.shift);
    /** "Review entries": the entries outlined in their day's panel. */
    const [highlight, setHighlight] = useState<Set<string>>(new Set());
    /** PROTOTYPE-SETUP (Final batch, Slice 3): the template / upload modals. */
    const [fileModal, setFileModal] = useState<'download' | 'upload' | null>(null);
    /** PROTOTYPE-SETUP (Timesheet update): the Submit day / week / month popup (the period it is for). */
    const [submitFor, setSubmitFor] = useState<TimesheetWeekView | null>(null);
    const submitting = useRef(false);

    useEffect(() => {
        getAtsSettings(scope).then(s => {
            if (!s) return;
            setShift(s.shift);
            setFrequency(s.timesheetFiling?.frequency ?? 'WEEKLY');
        });
    }, [scope]);
    useEffect(() => {
        getOvertime(scope).then(v => v && setOvertime(v));
        getTimesheetNotices(scope).then(v => v && setNotices(v));
    }, [scope, changeKey]);

    const calendarMonths = useCalendarMonths(nav.month, loadMonth, changeKey);

    const toast = useCallback((description: string) => dispatch(showToast({ description, variant: 'success' })), [dispatch]);

    const changed = useCallback(() => {
        setChangeKey(k => k + 1);
        onChanged?.();
    }, [onChanged]);

    /** Run a mutation; on success show the returned week and tell the section. */
    const apply = useCallback(
        async (req: () => Promise<TimesheetWeekView | false>, done?: string) => {
            setBusy(true);
            const res = await req();
            setBusy(false);
            if (!res) return false;
            setWeek(res);
            if (done) toast(done);
            changed();
            return true;
        },
        [setWeek, toast, changed]
    );

    // ---- the week's days ---------------------------------------------------------------------------------

    const atsMode = focusWeek?.mode ?? nav.periodWeeks[0]?.mode ?? 'both';
    /** The selected day (the workspace's day; the cursor until a day is picked). */
    const date = nav.selected ?? nav.date;
    const dayOf = useCallback((d: string) => nav.viewFor(d)?.days.find(x => x.date === d) ?? null, [nav]);
    /** The week's listed days (Notices' unlogged hours). */
    const weekDays = useMemo(() => {
        if (!nav.periodReady) return null;
        const { from, to } = nav.range;
        return nav.periodWeeks
            .flatMap(w => w.days.map(d => ({ d, join: w.employee.dateOfJoin })))
            .filter(x => x.d.date >= from && x.d.date <= to && isListedDay(x.d, x.join))
            .map(x => x.d);
    }, [nav.periodReady, nav.periodWeeks, nav.range]);

    // ---- editing --------------------------------------------------------------------------------------

    const isEditable = (day: TimesheetDay) => {
        const w = nav.viewFor(day.date);
        if (!w || day.locked) return false;
        return w.editMode === 'direct';
    };

    /** Every change saves straight away (PROTOTYPE-SETUP: Final batch, Slice 1 — no Save / draft button). */
    const save = async (_day: TimesheetDay, value: EntryFormValue, id?: string) =>
        id ? apply(() => editEntry(scope, id, value)) : apply(() => addEntry(scope, value));

    const remove = (_day: TimesheetDay, id: string) => {
        apply(() => deleteEntry(scope, id));
    };

    /** PROTOTYPE-SETUP (HR rules, Slice 3): a recorded break's description. */
    const saveBreakDescription = (day: TimesheetDay, index: number, description: string) =>
        apply(() => updateBreakDescription(scope, day.date, index, description), 'Break description saved');

    /** PROTOTYPE-SETUP (Timesheet update): Copy previous day — the day before's own entries (not breaks or leave). */
    const copyPrevious = async (day: TimesheetDay) => {
        const prev = addDays(day.date, -1);
        let source = dayOf(prev);
        if (!source) {
            const res = await getTimesheetPeriods(scope, prev, prev);
            source = res ? res.flatMap(v => v.days).find(d => d.date === prev) ?? null : null;
        }
        const list = (source?.entries ?? []).filter(e => !isDerivedRow(e.id));
        if (!list.length) {
            toast(`Nothing to copy from ${fmtDay(prev)}`);
            return;
        }
        let copied = 0;
        setBusy(true);
        // eslint-disable-next-line no-restricted-syntax -- one at a time: each is checked against the ones before it
        for (const e of list) {
            const copy = { date: day.date, start: e.start, end: e.end, startNext: e.startNext, endNext: e.endNext, mins: e.mins, description: e.description, projectCode: e.projectCode, subCode: e.subCode, location: e.location, client: e.client };
            // eslint-disable-next-line no-await-in-loop
            const res = await addEntry(scope, copy);
            if (!res) break;
            setWeek(res);
            copied += 1;
        }
        setBusy(false);
        if (copied) {
            toast(`${copied} ${copied === 1 ? 'entry' : 'entries'} copied from ${fmtDay(prev)}`);
            changed();
        }
    };

    /** Notices: open another filing period (its first day). */
    const openWeek = (weekStart: string) => nav.pick(weekStart);

    // ---- submission (PROTOTYPE-SETUP: Timesheet update) ---------------------------------------------------

    const reviewOf = (v: TimesheetWeekView | null | undefined) => (v ? { ...reviewPeriod({ days: v.days, fields: v.filing.fields, mode: v.mode, today }), short: v.short } : null);
    /** The focused period's checks (the Notices card's warnings). */
    const focusReview = useMemo(() => reviewOf(focusWeek), [focusWeek, today]); // eslint-disable-line react-hooks/exhaustive-deps

    /** The popup confirmed: send the period (once), then show the fresh view. */
    const confirmSubmit = async (v: TimesheetWeekView) => {
        if (submitting.current) return;
        submitting.current = true;
        const { toast: done } = submitPopupOf(v);
        setBusy(true);
        const res = await submitWeek(scope, v.week.weekStart);
        setBusy(false);
        submitting.current = false;
        if (!res) return;
        setSubmitFor(null);
        setWeek(res);
        toast(done);
        changed();
    };

    /** "Review entries": open the day with the entries outlined. */
    const reviewEntries = (d: string, ids: string[]) => {
        setSubmitFor(null);
        setHighlight(new Set(ids));
        nav.pick(d);
    };

    /** The Notices card's warnings link: the first thing to look at. */
    const reviewFirst = () => {
        if (!focusReview) return;
        const issue = focusReview.issues[0];
        const overlap = focusReview.overlaps[0];
        const gap = focusReview.gaps[0];
        if (issue) reviewEntries(issue.date, focusReview.issues.filter(i => i.date === issue.date).map(i => i.entryId));
        else if (overlap) reviewEntries(overlap.date, focusReview.overlaps.filter(o => o.date === overlap.date).flatMap(o => [o.a, o.b]));
        else if (gap) reviewEntries(gap.date, []);
    };

    const onFix = (day: TimesheetDay) => {
        const flag = day.outsideCheckIn;
        if (!flag) return;
        setCorrection({
            date: day.date,
            initial: flag.suggested,
            current: { checkIn: day.attendance.checkIn, checkOut: day.attendance.checkOut, outDays: day.attendance.outDays, open: day.attendance.open },
        });
    };

    const minimum = overtime?.minimumMinutes ?? DEFAULT_SETTINGS.overtimeMinimumMinutes;
    const overtimeOf = (day: TimesheetDay) => dayOvertime(day, today, minimum);
    const overtimeRequestOn = (d: string) =>
        overtime?.requests.find(r => r.date === d && r.trail.status !== 'REJECTED' && r.trail.status !== 'CANCELLED') ?? null;

    /** Unlogged / Notices' "Go to day": open the day in the workspace. */
    const openDay = (d: string) => nav.pick(d);

    return (
        <div className="flex w-full min-w-0 flex-col gap-4">
            {/* 1. calendar (65%) + the Notices panel (35%, as tall as the calendar; stacked below 1200px) */}
            <div className="ts-top min-w-0">
                <Calendar3
                    month={nav.month}
                    months={calendarMonths}
                    today={today}
                    selected={date}
                    inRange={inRangeFor('week', date)}
                    approvalEnabled={focusWeek?.approvalEnabled ?? true}
                    onPick={nav.pick}
                    onShift={nav.shiftMonths}
                    onToday={nav.goToday}
                />
                <NoticesPanel
                    focusWeekStart={nav.focusWeekStart}
                    notices={notices}
                    unlogged={weekDays}
                    today={today}
                    period="week"
                    history={focusWeek?.approvalEnabled ? focusWeek.week.history : null}
                    onOpenWeek={openWeek}
                    onGoTab={onGoTab}
                    onPickDay={openDay}
                    onGoDay={openDay}
                    week={<WeekStatusCard bare view={focusWeek} today={today} review={focusReview} onStepPeriod={nav.stepPeriod} onReview={reviewFirst} />}
                />
            </div>

            {/* 2. the workspace */}
            <TimesheetWorkspace
                weekStart={nav.weekStart}
                date={date}
                today={today}
                mode={atsMode}
                shiftText={`Shift ${displayTime(shift.start)} – ${displayTime(shift.end)}`}
                busy={busy}
                dayOf={dayOf}
                viewOf={nav.viewFor}
                editable={isEditable}
                onPick={nav.pick}
                onStepWeek={nav.step}
                onSave={save}
                onDelete={remove}
                onBreakDescription={saveBreakDescription}
                onCopyPrevious={copyPrevious}
                onDownload={() => setFileModal('download')}
                onUpload={() => setFileModal('upload')}
                onSubmit={setSubmitFor}
                onFix={onFix}
                onOvertime={(d, minutes) => setOvertimeAsk({ date: d.date, minutes })}
                overtimeOf={overtimeOf}
                overtimeRequestOf={overtimeRequestOn}
                highlight={highlight}
                loading={
                    <div className={ESS_CARD}>
                        <Skeleton active paragraph={{ rows: 6 }} />
                    </div>
                }
            />

            <SubmitPeriodModal view={submitFor} busy={busy} onConfirm={confirmSubmit} onReview={d => reviewEntries(d, [])} onClose={() => setSubmitFor(null)} />
            <DownloadModal open={fileModal === 'download'} today={today} onClose={() => setFileModal(null)} />
            <UploadModal
                open={fileModal === 'upload'}
                today={today}
                projectsOn={Boolean(focusWeek?.filing.projects.projectsOn)}
                projectCode={focusWeek ? exampleCode(focusWeek.filing.projects) : undefined}
                fields={focusWeek?.filing.fields}
                onClose={() => setFileModal(null)}
                onImported={() => {
                    setFileModal(null);
                    reload();
                    changed();
                }}
            />
            <CorrectionModal
                open={!!correction}
                date={correction?.date ?? null}
                initial={correction?.initial}
                current={correction?.current}
                fromTimesheet
                shiftEnd={shift.end}
                shiftStart={shift.start}
                onClose={() => setCorrection(null)}
                onSubmitted={() => {
                    setCorrection(null);
                    reload();
                    changed();
                }}
            />
            <OvertimeRequestModal
                open={!!overtimeAsk}
                kind="worked"
                initial={overtimeAsk ? { date: overtimeAsk.date, minutes: overtimeAsk.minutes } : undefined}
                onClose={() => setOvertimeAsk(null)}
                onSubmitted={() => {
                    setOvertimeAsk(null);
                    changed();
                }}
            />
        </div>
    );
};

export default TimesheetTab;
