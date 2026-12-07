// PROTOTYPE-SETUP (Attendance module): ESS → Attendance & Timesheet → Attendance. Header: "Your shift: …" (tooltip:
// the page and the late rule), Download my attendance, Raise dispute. Row 1: Today · {Month} totals · Notes. Row 2:
// Attendance calendar (two columns) · My disputes. Row 3: My attendance (every day of the month). Tablet: two columns;
// phone: one, in that order. Notes and My disputes scroll inside their boxes.
// PROTOTYPE-SETUP: ESS Service 1, Slice 3 — the employee's Attendance tab: today (check-in / check-out with a
// live timer), the month calendar back to the joining month, a day detail drawer with corrections, monthly
// totals and "My correction requests".
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import { LockOutlined } from '@ant-design/icons';
import { Alert, Button, Segmented, Tooltip } from 'antd';
import dayjs from 'dayjs';

import { EssCard, EssSectionHeading } from '@src/components/ess/EssUi';
import InfoTip from '@src/components/peko/InfoTip';

import {
    cancelCorrection,
    CorrectionWithStatus,
    getAttendanceMonth,
    getCorrections,
    getMyAttendanceExport,
} from '../api';
import MyAttendanceTable from './MyAttendanceTable';
import AttendanceDownloadModal from '../components/AttendanceDownloadModal';
import CorrectionModal from '../components/CorrectionModal';
import { formatDuration } from '../components/format';
import './attendance.css';
import { useAtsScope } from '../hooks/useAtsScope';
import { AttendancePunch } from '../overview/OvAttendanceCard';
import type { AtsOverview, AttendanceDay, AttendanceMonthView, CorrectionTimes } from '../types';
import AttendanceCalendar, { CalendarMonthNav } from './AttendanceCalendar';
import CorrectionsList, { CorrectionsFilter, isPending } from './CorrectionsList';
import DayDetailDrawer from './DayDetailDrawer';
import LateNotesPanel from './LateNotesPanel';
import { Panel, todayIso } from './ui';

export interface AttendanceTabProps {
    overview: AtsOverview;
    /** Check-in / check-out answer with a fresh overview. */
    onOverview: (next: AtsOverview) => void;
    /** Something changed (correction raised or cancelled) — the section refreshes its counts. */
    onChanged?: () => void;
    /** PROTOTYPE-SETUP (Overview, Slice 2): open on this day (its month, with the day's details open). */
    initialDate?: string;
}

interface TotalTileProps {
    label: string;
    value: ReactNode;
    tone?: string;
    /** Shown on hover. */
    hint?: string;
}

/** PROTOTYPE-SETUP (Attendance layout, Slice 2): a compact month-total tile — 18px value, 12px label. */
const TotalTile = ({ label, value, tone = 'bg-[var(--peko-track)]', hint }: TotalTileProps) => {
    const tile = (
        <div data-total-tile className={`flex min-w-0 flex-col justify-center rounded-lg px-3 py-2 ${tone}`}>
            <span className="text-[18px] font-semibold leading-tight text-[var(--peko-text)] tabular-nums">{value}</span>
            <span className="text-xs leading-snug text-[var(--peko-muted)]">{label}</span>
        </div>
    );
    return hint ? <Tooltip title={hint}>{tile}</Tooltip> : tile;
};

interface ModalState {
    /** PROTOTYPE-SETUP (Attendance tab, Slice 2): null = the employee picks the day in the popup. */
    date: string | null;
    current?: CorrectionTimes & { open?: boolean };
    /** PROTOTYPE-SETUP (Attendance module): editing an open dispute. */
    editing?: { id: string; requested: CorrectionTimes; reason: string; levelOneApproved: boolean };
}

const AttendanceTab = ({ overview, onOverview, onChanged, initialDate }: AttendanceTabProps) => {
    const scope = useAtsScope();
    const today = todayIso();
    const [month, setMonth] = useState((initialDate ?? today).slice(0, 7));
    const [view, setView] = useState<AttendanceMonthView | null>(null);
    const [loading, setLoading] = useState(true);
    const [corrections, setCorrections] = useState<CorrectionWithStatus[] | null>(null);
    const [reqFilter, setReqFilter] = useState<CorrectionsFilter>('pending');
    const [selected, setSelected] = useState<string | null>(initialDate ?? null);
    const [modal, setModal] = useState<ModalState | null>(null);
    const [cancelling, setCancelling] = useState(false);
    // PROTOTYPE-SETUP (Leave module): the Notes panel reloads after a dispute is raised or cancelled.
    const [notesKey, setNotesKey] = useState(0);
    const [downloading, setDownloading] = useState(false);

    const loadMonth = useCallback(
        async (m: string, quiet = false) => {
            if (!quiet) setLoading(true);
            const res = await getAttendanceMonth(scope, m);
            if (res) setView(res);
            setLoading(false);
        },
        [scope]
    );

    const loadCorrections = useCallback(async () => {
        const res = await getCorrections(scope);
        setCorrections(res || []);
    }, [scope]);

    useEffect(() => {
        loadMonth(month);
    }, [loadMonth, month]);

    useEffect(() => {
        loadCorrections();
    }, [loadCorrections]);

    const refreshAll = () => {
        loadMonth(month, true);
        loadCorrections();
        setNotesKey(k => k + 1);
        onChanged?.();
    };

    const selectedDay: AttendanceDay | null = useMemo(
        () => (selected && view?.days.find(d => d.date === selected)) || null,
        [selected, view]
    );
    const selectedCorrection = useMemo(
        () =>
            selectedDay?.correction
                ? corrections?.find(c => c.id === selectedDay.correction?.id)
                : undefined,
        [selectedDay, corrections]
    );

    const openDay = (date: string) => {
        if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7));
        setSelected(date);
    };

    const onPunch = (next: AtsOverview) => {
        onOverview(next);
        if (month === today.slice(0, 7)) loadMonth(month, true);
    };

    const onCancelCorrection = async (id: string) => {
        setCancelling(true);
        const res = await cancelCorrection(scope, id);
        setCancelling(false);
        if (res) {
            setCorrections(res);
            loadMonth(month, true);
            onChanged?.();
        }
    };

    const requestCorrection = () => setModal({ date: null });
    /** Edit the day's open dispute (its requested times and reason come from My disputes). */
    const editDispute = (day: AttendanceDay) => {
        const c = corrections?.find(x => x.id === day.correction?.id);
        if (!c) return;
        setModal({
            date: day.date,
            current: { checkIn: day.checkIn, checkOut: day.checkOut, outDays: day.outDays, open: day.open },
            editing: { id: c.id, requested: c.requested, reason: c.reason, levelOneApproved: c.trail.steps.some(s => s.level === 1 && !s.endorsement && s.decision === 'APPROVED') },
        });
    };
    const locationName = (id: string) => overview.punch?.locations.find(l => l.id === id)?.name ?? ({ OFFICE: 'Office', HOME: 'WFH', CLIENT: 'Client site' } as Record<string, string>)[id] ?? id;
    const pendingCount = (corrections ?? []).filter(isPending).length;
    const allCount = corrections?.length ?? 0;
    const changeMonth = (m: string) => {
        setSelected(null);
        setMonth(m);
    };

    const totals = view?.month === month ? view.totals : null;
    // PROTOTYPE-SETUP (Attendance final, Slice 2; HR rules, Slice 2): 9 compact tiles, 3 × 3, tinted by type (the
    // reference's totals). Holidays are weekday holidays; Break time is the month's recorded breaks. The last tile
    // merges time at work (check-in to check-out, breaks included; days still checked in aren't counted yet) with
    // overtime from qualifying days only (the HR minimum).
    const tiles: TotalTileProps[] = totals
        ? [
              { label: 'Present', value: totals.present, tone: 'bg-[var(--peko-success-bg)]' },
              { label: 'Late', value: totals.late, tone: 'bg-[var(--peko-warning-bg)]' },
              { label: 'Left early', value: totals.leftEarly, tone: 'bg-[var(--peko-warning-bg)]' },
              { label: 'Half day', value: totals.halfDay, tone: 'bg-[var(--peko-warning-bg)]' },
              { label: 'Absent', value: totals.absent, tone: 'bg-[var(--peko-error-bg)]' },
              { label: 'Missing check-out', value: totals.missingCheckOut, tone: 'bg-[var(--peko-error-bg)]' },
              { label: 'On leave', value: totals.onLeave, tone: 'bg-[var(--peko-leave-bg)]' },
              { label: 'Holidays', value: totals.holidays, tone: 'bg-[var(--peko-leave-bg)]' },
              {
                  label: `worked, ${totals.overtimeMinutes ? `${formatDuration(totals.overtimeMinutes)} overtime` : 'no overtime'}`,
                  value: formatDuration(totals.minutesAtWork),
                  tone: 'bg-[var(--peko-track)] ring-1 ring-inset ring-[#e6e6e6]',
                  hint: 'Check-in to check-out, breaks included. Days you’re still checked in aren’t counted yet.',
              },
          ]
        : [];

    return (
        <div className="flex flex-col gap-4 sm:gap-6 min-w-0">
            {/* PROTOTYPE-SETUP (Attendance module): "Your shift: …", Download my attendance and Raise dispute (opens the
                popup with no date). Full-width buttons on phones. */}
            <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center text-sm text-[var(--peko-text)]" data-your-shift>
                    Your shift: {overview.today.shiftText ?? ''}
                    <InfoTip
                        label="About your attendance"
                        title={`Check in and out each day, see your month, and raise a dispute if a record is wrong. A check-in after the shift start plus ${overview.graceMinutes} minutes is late.`}
                    />
                </span>
                <span className="hidden flex-1 md:block" />
                <Button className="w-full font-medium md:w-auto" onClick={() => setDownloading(true)} data-download-my-attendance>
                    Download my attendance
                </Button>
                <Button type="primary" className="w-full font-medium md:w-auto" onClick={requestCorrection}>
                    Raise dispute
                </Button>
            </div>

            {/* PROTOTYPE-SETUP (Attendance final, Slice 1): the grid (attendance.css) — ≥1200px: [Today] [Totals] [Requests]
                over [Calendar (columns 1–2)] [Requests, continued]; 768–1199px: Today | Totals, calendar, requests;
                phones: one column. */}
            <div className="att-grid">
                <EssCard label="Today" heading={<EssSectionHeading title="Today" />} className="att-today">
                    <AttendancePunch overview={overview} onOverview={onPunch} pinActions />
                </EssCard>
                <Panel
                    className="att-totals flex flex-col"
                    title={`${view?.month === month ? view.monthLabel : dayjs(`${month}-01`).format('MMMM YYYY')} totals`}
                    subtitle={month === today.slice(0, 7) ? 'So far this month' : 'Whole month'}
                >
                    {/* 3 × 3 at every width (they fit at 375px); side by side with Today the tiles share the row's height. */}
                    {totals ? (
                        <div className="grid grid-cols-3 gap-2 md:flex-1 md:auto-rows-fr">
                            {tiles.map(t => (
                                <TotalTile key={t.label} {...t} />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-3 gap-2 md:flex-1 md:auto-rows-fr">
                            {Array.from({ length: 9 }, (_, i) => (
                                <span
                                    key={i}
                                    className="block h-[58px] rounded-lg bg-[var(--peko-track)] animate-pulse"
                                />
                            ))}
                        </div>
                    )}
                </Panel>
                {/* PROTOTYPE-SETUP (Leave module; Attendance module): every deduction this leave year and its dispute. */}
                <LateNotesPanel className="att-notes" reloadKey={notesKey} onDispute={date => setModal({ date })} />
                <Panel
                    className="att-cal"
                    title="Attendance calendar"
                    extra={<CalendarMonthNav month={month} view={view} loading={loading} today={today} onMonth={changeMonth} />}
                >
                    {view?.month === month && view.locked && (
                        <Alert
                            type="info"
                            showIcon
                            icon={<LockOutlined />}
                            className="mb-3"
                            message={`Payroll for ${view.monthLabel} has been processed — this month is read-only.`}
                        />
                    )}
                    <AttendanceCalendar
                        month={month}
                        view={view}
                        loading={loading}
                        today={today}
                        selected={selected}
                        onSelect={d => setSelected(d.date)}
                        onMonth={changeMonth}
                        hideNav
                    />
                    <span className="mt-2 block text-xs text-[var(--peko-muted)]">Tap a day for its details or to raise a dispute.</span>
                </Panel>
                {/* Spans both rows; ≥1200px its content never makes the rows taller — the list scrolls inside. */}
                <div className="att-req">
                    <Panel className="att-req-in" title="My disputes">
                        {/* PROTOTYPE-SETUP (Attendance final, Slice 3): Pending / All with counts (default Pending). */}
                        <Segmented<CorrectionsFilter>
                            className="mb-3 self-start"
                            value={reqFilter}
                            onChange={setReqFilter}
                            options={[
                                { value: 'pending', label: `Pending (${pendingCount})` },
                                { value: 'all', label: `All (${allCount})` },
                            ]}
                        />
                        <div className="att-req-list">
                            <CorrectionsList
                                items={corrections}
                                filter={reqFilter}
                                onRequest={requestCorrection}
                                onUpdated={list => {
                                    setCorrections(list);
                                    setNotesKey(k => k + 1);
                                    loadMonth(month, true);
                                    onChanged?.();
                                }}
                                onOpenDay={openDay}
                            />
                        </div>
                    </Panel>
                </div>
                <Panel className="att-table" title="My attendance" subtitle={view?.monthLabel}>
                    <MyAttendanceTable
                        days={view?.month === month ? view.days : []}
                        today={today}
                        locationName={locationName}
                        onOpen={openDay}
                        onDispute={d => setModal({ date: d.date, current: { checkIn: d.checkIn, checkOut: d.checkOut, outDays: d.outDays, open: d.open } })}
                        onEditDispute={editDispute}
                    />
                </Panel>
            </div>

            <DayDetailDrawer
                day={selectedDay}
                today={today}
                correction={selectedCorrection}
                cancelling={cancelling}
                onClose={() => setSelected(null)}
                onCancelCorrection={onCancelCorrection}
                onRequest={() =>
                    selectedDay &&
                    setModal({
                        date: selectedDay.date,
                        current: {
                            checkIn: selectedDay.checkIn,
                            checkOut: selectedDay.checkOut,
                            outDays: selectedDay.outDays,
                            open: selectedDay.open,
                        },
                    })
                }
            />

            <CorrectionModal
                open={Boolean(modal)}
                date={modal?.date ?? null}
                current={modal?.current}
                editing={modal?.editing ?? null}
                shiftEnd={overview.shift.end}
                shiftStart={overview.shift.start}
                onClose={() => setModal(null)}
                onSubmitted={() => {
                    setSelected(null);
                    refreshAll();
                }}
            />
            <AttendanceDownloadModal
                open={downloading}
                title="Download my attendance"
                fileStem="my-attendance"
                onClose={() => setDownloading(false)}
                fetchExport={p => getMyAttendanceExport(scope, p)}
            />
        </div>
    );
};

export default AttendanceTab;
