// PROTOTYPE-SETUP (Overview; ESS design, Slice 2; HR rules, Slice 2; Attendance module): "Attendance today".
// The status block carries the day:
//   Yet to check in · Shift 9:30 AM–6:30 PM          (grey)
//   Checked in at 9:40 AM · 2h 10m                   (live; green on time, amber late)
//   On break since 1:05 PM · 3h 40m since check-in   (amber)
//   Checked out at 6:40 PM · 9h 16m at work          (done)
//   Still checked in from Wed, 14 Oct                (amber — an earlier shift isn't checked out)
//   On casual leave / {holiday} / Weekly off         (blue / blue / grey)
// Four buttons in a 3-row grid: Check in (full width) · Start break | End break · Check out (full width). Only the
// one that makes sense is active, and each disables as soon as it's pressed (and while its popup is open), so a
// double click counts once. Check in / Check out open the confirmation popup (PunchModal); breaks don't. An earlier
// shift never checked out: a warning, Check in disabled, and row 3 becomes "Check out from {date}". Last night's
// night shift is the current session, not an earlier one. The note under the buttons follows the auto check-out
// setting.
import { useState } from 'react';

import { Alert, Button, Tooltip, Typography } from 'antd';
import dayjs from 'dayjs';

import { ESS_BUTTON, ESS_CAPTION } from '@src/components/ess/essTokens';
import { EssCard, EssSectionHeading, EssStatusBlock, EssStatusTone } from '@src/components/ess/EssUi';
import { useAppDispatch } from '@src/hooks/store';
import { REMEMBER_CHECK_OUT_NOTE } from '@src/prototype/rules/attendance';
import { lateTodayNote } from '@src/prototype/rules/leave';
import { showToast } from '@src/slices/apiSlice';

import { checkIn, checkOut, checkOutPrevious, endBreak, startBreak } from '../api';
import LocationBar from './LocationBar';
import PunchModal, { type PunchKind, type PunchResult } from './PunchModal';
import { displayTime, formatDuration } from '../components/format';
import BreaksModal from '../ess/BreaksModal';
import { useNow } from '../ess/ui';
import { useAtsScope } from '../hooks/useAtsScope';
import type { AtsOverview } from '../types';

const { Text } = Typography;

/** When the session started: the shift day plus inDays (a night-shift check-in after midnight). */
const startOf = (t: Pick<AtsOverview['today'], 'date' | 'checkIn' | 'inDays'>) => dayjs(`${t.date}T${t.checkIn}`).add(t.inDays ?? 0, 'day');

/** Minutes from check-in to check-out, or to now while still checked in (never negative). */
export const minutesAtWork = (t: Pick<AtsOverview['today'], 'date' | 'checkIn' | 'checkOut' | 'inDays' | 'outDays'>, now: number) => {
    if (!t.checkIn) return 0;
    if (t.checkOut) return Math.max(0, dayjs(`${t.date}T${t.checkOut}`).add(t.outDays ?? 0, 'day').diff(startOf(t), 'minute'));
    return Math.max(0, Math.floor(dayjs(now).diff(startOf(t), 'second') / 60));
};

/** "Wed, 14 Oct" */
const dayShort = (iso: string) => dayjs(iso).format('ddd, D MMM');

/** The status block's title and tone. */
export const attendanceStrip = (t: AtsOverview['today'], now: number): { text: string; tone: EssStatusTone } => {
    if (t.openFrom && !t.checkIn) return { text: `Still checked in from ${dayShort(t.openFrom.date)}`, tone: 'late' };
    if (t.status === 'on-leave') return { text: `On ${(t.label ?? 'leave').toLowerCase()} today`, tone: 'info' };
    const worked = formatDuration(minutesAtWork(t, now));
    const running = t.breaks.find(b => !b.end);
    if (t.checkIn && !t.checkOut && running) return { text: `On break since ${displayTime(running.start)} · ${worked} since check-in`, tone: 'late' };
    if (t.checkIn && t.checkOut) return { text: `Checked out at ${displayTime(t.checkOut)} · ${worked} at work`, tone: 'done' };
    if (t.checkIn) {
        const late = t.lateMinutes > 0 || t.status === 'late';
        const since = t.inDays ? ` (${dayShort(t.date)} shift)` : '';
        return { text: `Checked in at ${displayTime(t.checkIn)}${since} · ${worked}`, tone: late ? 'late' : 'onTime' };
    }
    if (t.status === 'holiday') return { text: `${t.label ?? 'Holiday'} · Office closed`, tone: 'info' };
    if (t.status === 'weekly-off') return { text: 'Weekly off', tone: 'idle' };
    return { text: `Yet to check in · Shift ${t.shiftText ?? ''}`.trim(), tone: 'idle' };
};

/** "1 break today · 45m" / "No breaks today" (a running break counts until now). */
export const breaksLine = (t: AtsOverview['today'], now: number) => {
    const nowMin = dayjs(now).hour() * 60 + dayjs(now).minute();
    const total = t.breaks.reduce((s, b) => {
        const [sh, sm] = b.start.split(':').map(Number);
        const end = b.end ? b.end.split(':').map(Number) : null;
        return s + Math.max(0, (end ? end[0] * 60 + end[1] : nowMin) - (sh * 60 + sm));
    }, 0);
    if (!t.breaks.length) return 'No breaks today';
    return `${t.breaks.length} break${t.breaks.length === 1 ? '' : 's'} today · ${formatDuration(total)}`;
};

const RED = { backgroundColor: 'var(--peko-primary)', borderColor: 'var(--peko-primary)', color: '#fff' };
const AMBER = { backgroundColor: '#FFFAEB', borderColor: '#F79009', color: '#B54708' };

type Busy = 'in' | 'out' | 'start' | 'end' | 'previous' | null;

/**
 * PROTOTYPE-SETUP (Attendance tab, Slice 1; HR rules, Slice 2; Attendance module): the status block, today's breaks,
 * the 3-row button grid, the popup and the note, shared by the Overview card and the Attendance tab's Today card.
 * Returns siblings so the card's own layout (gap, pinning) applies.
 */
export const AttendancePunch = ({
    overview,
    onOverview,
    pinActions = false,
}: {
    overview: AtsOverview;
    /** Check-in / check-out / breaks answer with a fresh overview. */
    onOverview: (next: AtsOverview) => void;
    /** PROTOTYPE-SETUP (Attendance final, Slice 1): push the buttons and note to the bottom of a taller card. */
    pinActions?: boolean;
}) => {
    const scope = useAtsScope();
    const dispatch = useAppDispatch();
    // The pressed button (and its popup) — every button is disabled until it's done, so a double click counts once.
    const [busy, setBusy] = useState<Busy>(null);
    const [popup, setPopup] = useState<PunchKind | null>(null);
    const [editing, setEditing] = useState(false);
    const t = overview.today;
    const onClock = Boolean(t.checkIn) && !t.checkOut;
    const now = useNow(onClock, 30000);
    const strip = attendanceStrip(t, now);
    const toast = (description: string) => dispatch(showToast({ description, variant: 'success' }));
    const locked = busy !== null || popup !== null;

    const breakRun = async (kind: 'start' | 'end') => {
        setBusy(kind);
        const res = kind === 'start' ? await startBreak(scope) : await endBreak(scope);
        setBusy(null);
        if (!res) return;
        onOverview(res);
        const last = res.today.breaks[res.today.breaks.length - 1];
        if (last) toast(kind === 'start' ? `Break started at ${displayTime(last.start)}` : `Break ended at ${displayTime(last.end ?? last.start)}`);
    };

    const confirm = async (r: PunchResult) => {
        const kind = popup;
        if (!kind) return;
        setBusy(kind);
        let res: AtsOverview | false = false;
        if (kind === 'in') res = await checkIn(scope, r);
        else if (kind === 'out') res = await checkOut(scope, r);
        else res = await checkOutPrevious(scope, r);
        setBusy(null);
        if (!res) return;
        setPopup(null);
        onOverview(res);
        const x = res.today;
        if (kind === 'in' && x.checkIn) toast(`Checked in at ${displayTime(x.checkIn)}`);
        if (kind === 'out' && x.checkOut) toast(`Checked out at ${displayTime(x.checkOut)}`);
        if (kind === 'previous' && t.openFrom) toast(`Checked out from ${dayShort(t.openFrom.date)}${r.at ? ` at ${displayTime(r.at)}` : ''}. If that’s not when you left, raise a dispute.`);
    };

    const sub = `${dayjs(t.sessionDate ?? t.date).format('dddd, D MMMM')} · Shift ${t.shiftText ?? `${displayTime(overview.shift.start)}–${displayTime(overview.shift.end)}`}`;
    const previous = Boolean(t.openFrom && !t.checkIn);
    const canStart = t.canStartBreak && !t.onBreak;
    const canEnd = t.canEndBreak && t.onBreak;
    let outTitle = t.hint;
    if (!t.checkIn) outTitle = 'Check in first';
    else if (t.checkOut) outTitle = `Checked out at ${displayTime(t.checkOut)}`;
    let inLabel = 'Check in';
    if (t.checkIn) inLabel = `Checked in ${displayTime(t.checkIn)}`;
    let inTip = t.hint;
    if (t.checkIn) inTip = `Checked in at ${displayTime(t.checkIn)}`;
    else if (previous) inTip = 'Check out from the previous shift first';

    return (
        <>
            <EssStatusBlock tone={strip.tone} title={strip.text} sub={sub} />
            {/* PROTOTYPE-SETUP (Final batch, Slice 5): the deduction for today's late check-in. */}
            {t.lateDeduction && t.lateDeduction.state !== 'reversed' && t.lateMinutes > 0 && (
                <span className="-mt-1 rounded-[14px] bg-[var(--peko-warning-bg)] px-3 py-2 text-xs leading-4 text-[var(--peko-text)]" data-late-note>
                    {lateTodayNote(t.lateDeduction, formatDuration(t.lateMinutes))}
                </span>
            )}
            {/* PROTOTYPE-SETUP (Final batch, Slice 2): Attendance only mode — "Working from". */}
            {overview.mode === 'attendance' && <LocationBar overview={overview} onOverview={onOverview} />}
            {previous && t.openFrom && (
                <Alert
                    type="warning"
                    showIcon
                    data-open-session
                    message={
                        <span className="text-sm">
                            You’re still checked in from <b>{dayShort(t.openFrom.date)}</b> (since {displayTime(t.openFrom.checkIn)}). Check out of that shift before checking in again.
                        </span>
                    }
                />
            )}
            {t.checkIn && (
                <div className="-mt-1 flex items-center justify-between gap-2 text-sm text-[var(--peko-muted)]" data-breaks-today>
                    <span>{breaksLine(t, now)}</span>
                    {t.breaks.length > 0 && (
                        <Button type="link" size="small" className="!h-auto !p-0" onClick={() => setEditing(true)}>
                            Edit breaks
                        </Button>
                    )}
                </div>
            )}
            <div className={`grid grid-cols-2 gap-2 ${pinActions ? 'mt-auto' : ''}`} data-punch>
                <Tooltip title={inTip}>
                    <Button
                        block
                        className={`${ESS_BUTTON} col-span-2`}
                        disabled={!t.canCheckIn || locked}
                        loading={busy === 'in'}
                        style={t.canCheckIn && !locked ? RED : undefined}
                        onClick={() => setPopup('in')}
                        data-check-in
                    >
                        {inLabel}
                    </Button>
                </Tooltip>
                {/* PROTOTYPE-SETUP (Timesheet module): no break buttons while breaks aren't recorded (End break stays for one running). */}
                {(overview.breaksOn !== false || t.onBreak) && (
                    <>
                        <Tooltip title={canStart ? undefined : 'Available while checked in and not on a break'}>
                            <Button block className={ESS_BUTTON} disabled={!canStart || locked} loading={busy === 'start'} onClick={() => breakRun('start')} data-start-break>
                                Start break
                            </Button>
                        </Tooltip>
                        <Tooltip title={canEnd ? undefined : 'Available while on a break'}>
                            <Button block className={ESS_BUTTON} disabled={!canEnd || locked} loading={busy === 'end'} style={canEnd && !locked ? AMBER : undefined} onClick={() => breakRun('end')} data-end-break>
                                End break
                            </Button>
                        </Tooltip>
                    </>
                )}
                {previous && t.openFrom ? (
                    <Button block className={`${ESS_BUTTON} col-span-2`} style={locked ? undefined : RED} disabled={locked} loading={busy === 'previous'} onClick={() => setPopup('previous')} data-check-out-previous>
                        Check out from {dayShort(t.openFrom.date)}
                    </Button>
                ) : (
                    <Tooltip title={t.canCheckOut ? undefined : outTitle}>
                        <Button
                            block
                            className={`${ESS_BUTTON} col-span-2`}
                            disabled={!t.canCheckOut || locked}
                            loading={busy === 'out'}
                            style={t.canCheckOut && !locked ? RED : undefined}
                            onClick={() => setPopup('out')}
                            data-check-out
                        >
                            {t.checkOut ? `Checked out ${displayTime(t.checkOut)}` : 'Check out'}
                        </Button>
                    </Tooltip>
                )}
            </div>
            <Text className={ESS_CAPTION}>{overview.punch?.note ?? REMEMBER_CHECK_OUT_NOTE}</Text>
            <PunchModal kind={popup} overview={overview} busy={busy !== null} onCancel={() => busy === null && setPopup(null)} onConfirm={confirm} />
            <BreaksModal open={editing} overview={overview} onClose={() => setEditing(false)} onSaved={onOverview} />
        </>
    );
};

const OvAttendanceCard = ({
    overview,
    onOverview,
    openPath,
    className = '',
}: {
    overview: AtsOverview;
    /** Check-in / check-out / breaks answer with a fresh overview. */
    onOverview: (next: AtsOverview) => void;
    /** The Attendance tab. */
    openPath: string;
    className?: string;
}) => (
    // PROTOTYPE-SETUP (Overview v5, Slice 1): the parts keep the card's normal gaps (no spreading to fill the row).
    <EssCard label="Attendance today" heading={<EssSectionHeading title="Attendance" link={{ to: openPath, text: 'Open' }} />} className={className}>
        <AttendancePunch overview={overview} onOverview={onOverview} />
    </EssCard>
);

export default OvAttendanceCard;
