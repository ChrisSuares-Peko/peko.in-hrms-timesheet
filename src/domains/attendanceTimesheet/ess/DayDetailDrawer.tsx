// PROTOTYPE-SETUP (Attendance module): ESS → Attendance → day details side panel. Clicking a day in the calendar and a
// row in My attendance open the same right-side panel (440px, full height, scrim; Escape or the scrim closes it).
//   Header: "Attendance" and the date.
//   Body: status chip + shift (or the holiday / weekly off name); three tiles Check in · Check out · Time at work (amber
//   when late / left early / missing, with "Checked out automatically" and the edited note under the time; the check-in
//   and check-out locations under their tiles); Breaks, Location timeline (when there was more than one), Overtime and Leave rows; each deduction for the day as an amber note with the reason and what a
//   dispute gives back; an open dispute shows its status.
//   Footer: Cancel · Raise a dispute (primary). When a dispute can't be raised the button is disabled and a line above
//   the footer says why (rules: dayDisputeBlock). With a dispute already open only Cancel shows (edit it from My
//   disputes).
import { ReactNode } from 'react';

import { Button, Drawer, Flex, Typography } from 'antd';
import dayjs from 'dayjs';

import StatusTag from '@src/components/peko/StatusTag';
import { locationDetailText } from '@src/prototype/rules/attendance';
import { ATT_EVENT_LABEL, dayDisputeBlock, deductionIfDisputed, deductionReason, editedNote } from '@src/prototype/rules/attendanceEngine';

import type { CorrectionWithStatus } from '../api';
import { BEFORE_JOINING } from './AttendanceCalendar';
import { displayTime, displayTimeOn, formatDuration } from '../components/format';
import { DayStatusTag, RequestStatusTag } from '../components/StatusTags';
import TrailSteps from '../components/TrailSteps';
import type { AttendanceDay, DayDeduction } from '../types';

const { Text } = Typography;

const STATE_COLOR: Record<string, string> = {
    pending: 'processing',
    update_requested: 'warning',
    approved: 'success',
    rejected: 'error',
    cancelled: 'default',
};

const Tile = ({ label, value, warn, note, place }: { label: string; value: ReactNode; warn?: boolean; note?: ReactNode; place?: string }) => (
    <div className={`flex min-w-0 flex-col gap-0.5 rounded-[var(--peko-radius-inner)] border border-solid px-3 py-2 ${warn ? 'border-[#FEDF89] bg-[#FFFAEB]' : 'border-[var(--peko-border)] bg-white'}`} data-tile={label}>
        <Text className="text-[11px] text-[var(--peko-muted)]">{label}</Text>
        <Text className={`text-[15px] font-semibold tabular-nums ${warn ? '!text-[var(--peko-warning-ink)]' : ''}`}>{value}</Text>
        {place && (
            <Text className="text-[11px] leading-tight text-[var(--peko-text-2)]" data-place>
                {place}
            </Text>
        )}
        {note && <Text className="text-[11px] leading-tight text-[var(--peko-muted)]">{note}</Text>}
    </div>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="flex items-start justify-between gap-3 border-0 border-b border-solid border-[var(--peko-line)] py-2 last:border-b-0">
        <Text className="shrink-0 text-sm text-[var(--peko-muted)]">{label}</Text>
        <Text className="text-right text-sm font-medium tabular-nums">{children}</Text>
    </div>
);

const DeductionNote = ({ x }: { x: DayDeduction }) => (
    <div className="rounded-[var(--peko-radius-inner)] border border-solid border-[#FEDF89] bg-[#FFFAEB] px-3 py-2" data-deduction-note>
        <Text className="block text-sm font-medium !text-[var(--peko-warning-ink)]">
            {ATT_EVENT_LABEL[x.kind ?? 'late']} · −{x.days} day · {x.from === 'LOP' ? 'Loss of pay' : x.fromLabel}
            {x.state === 'reversed' ? ' (given back)' : ''}
        </Text>
        <Text className="block text-xs text-[var(--peko-text-2)]">{deductionReason({ kind: x.kind ?? 'late', minutes: x.minutes ?? 0, nth: x.nth ?? 1, every: x.every ?? 1 }, formatDuration)}.</Text>
        <Text className="block text-xs text-[var(--peko-muted)]">{deductionIfDisputed(x)}</Text>
    </div>
);

interface DayDetailDrawerProps {
    day: AttendanceDay | null;
    today: string;
    /** Full record of the day's latest dispute, when it's in the requests list. */
    correction?: CorrectionWithStatus;
    onClose: () => void;
    onRequest: () => void;
}

const openDispute = (d: AttendanceDay) => d.correction && (d.correction.state === 'pending' || d.correction.state === 'update_requested');

const DayDetailDrawer = ({ day, today, correction, onClose, onRequest }: DayDetailDrawerProps) => {
    const beforeJoining = day?.label === BEFORE_JOINING;
    let block: string | null = null;
    if (day) block = beforeJoining ? 'This day is before you joined.' : dayDisputeBlock(day, today);
    const hasOpen = Boolean(day && openDispute(day));

    const body = () => {
        if (!day) return null;
        const future = day.date > today;
        const offName = ['holiday', 'weekly-off'].includes(day.status) ? day.label || (day.status === 'holiday' ? 'Holiday' : 'Weekly off') : '';
        const missing = day.status === 'missing-check-out';
        const early = (day.earlyMinutes ?? 0) > 0;
        let outValue: ReactNode = day.checkOut ? displayTimeOn(day.checkOut, day.outDays) : '—';
        if (missing) outValue = 'Missing';
        else if (day.open && !day.checkOut) outValue = day.carried ? 'Still checked in' : 'At work';
        let atWork = day.checkIn ? formatDuration(day.minutesAtWork) : '—';
        if (day.open && !day.carried) atWork = `${formatDuration(day.minutesAtWork)} so far`;
        if (missing || day.carried) atWork = '0h (no check-out)';
        const deductions = day.deductions ?? [];
        return (
            <Flex vertical gap={16}>
                <Flex gap={8} align="center" wrap="wrap">
                    {beforeJoining ? <StatusTag className="!m-0">{BEFORE_JOINING}</StatusTag> : <DayStatusTag status={day.status} label={day.label} />}
                    <Text className="text-sm text-[var(--peko-muted)]">{offName || (day.shiftText ? `Shift ${day.shiftText}` : '')}</Text>
                </Flex>

                {!future && !beforeJoining && (
                    <div className="grid grid-cols-3 gap-2" data-day-tiles>
                        <Tile label="Check in" place={day.inLocationText} value={day.checkIn ? displayTime(day.checkIn) : '—'} warn={day.lateMinutes > 0} note={editedNote('in', day.inEdited) || (day.lateMinutes > 0 ? `Late by ${formatDuration(day.lateMinutes)}` : undefined)} />
                        <Tile
                            label="Check out"
                            place={day.outLocationText}
                            value={outValue}
                            warn={missing || early}
                            note={[day.auto ? 'Checked out automatically' : '', editedNote('out', day.outEdited), early ? `Left ${formatDuration(day.earlyMinutes ?? 0)} early` : ''].filter(Boolean).join(' · ') || undefined}
                        />
                        <Tile label="Time at work" value={atWork} warn={missing || day.status === 'half-day'} />
                    </div>
                )}

                {!future && !beforeJoining && (
                    <div>
                        <Row label="Breaks">
                            {day.breaks.length
                                ? day.breaks.map(b => (
                                      <span key={b.start} className="block font-normal" data-break>
                                          {displayTime(b.start)} – {b.end ? displayTime(b.end) : 'now'}
                                          {b.description ? ` · ${b.description}` : ''}
                                      </span>
                                  ))
                                : 'None'}
                        </Row>
                        {(day.locations?.length ?? 0) > 1 && <Row label="Location">{locationDetailText(day.locations!)}</Row>}
                        <Row label="Overtime">{day.overtimeMinutes > 0 ? formatDuration(day.overtimeMinutes) : '—'}</Row>
                        <Row label="Leave">{day.status === 'on-leave' || day.halfLeave ? day.label || 'On leave' : '—'}</Row>
                    </div>
                )}

                {deductions.length > 0 && (
                    <Flex vertical gap={8}>
                        {deductions.map((x, i) => (
                            <DeductionNote key={`${x.kind}-${i}`} x={x} />
                        ))}
                    </Flex>
                )}

                {day.correction && (
                    <div className="flex flex-col gap-2 rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] px-4 py-3" data-day-dispute>
                        <Flex justify="space-between" align="center" gap={8} wrap="wrap">
                            <Text className="text-sm font-semibold">Dispute</Text>
                            {correction ? (
                                <RequestStatusTag trail={correction.trail} label={correction.statusLabel} />
                            ) : (
                                <StatusTag color={STATE_COLOR[day.correction.state]} className="!m-0">
                                    {day.correction.statusLabel}
                                </StatusTag>
                            )}
                        </Flex>
                        {correction && (
                            <>
                                <Text className="text-sm text-[var(--peko-muted)]">
                                    Requested{' '}
                                    <b className="tabular-nums">
                                        {correction.requested.checkIn ? displayTime(correction.requested.checkIn) : '—'} –{' '}
                                        {correction.requested.checkOut ? displayTimeOn(correction.requested.checkOut, correction.requested.outDays) : '—'}
                                    </b>
                                </Text>
                                <Text className="break-words text-sm text-[var(--peko-muted)]">“{correction.reason}”</Text>
                                <TrailSteps trail={correction.trail} />
                            </>
                        )}
                        {hasOpen && <Text className="text-xs text-[var(--peko-muted)]">To change it, edit it from My disputes.</Text>}
                    </div>
                )}
            </Flex>
        );
    };

    const footer = day && (
        <Flex vertical gap={8}>
            {!hasOpen && block && (
                <Text className="text-xs text-[var(--peko-muted)]" data-dispute-block>
                    {block}
                </Text>
            )}
            <Flex justify="flex-end" gap={8}>
                <Button onClick={onClose}>Cancel</Button>
                {!hasOpen && (
                    <Button type="primary" disabled={Boolean(block)} onClick={onRequest}>
                        Raise a dispute
                    </Button>
                )}
            </Flex>
        </Flex>
    );

    return (
        <Drawer
            open={Boolean(day)}
            onClose={onClose}
            width="min(440px, 100vw)"
            title={
                day ? (
                    <div>
                        <div>Attendance</div>
                        <Text className="text-xs font-normal text-[var(--peko-muted)]">{dayjs(day.date).format('dddd, D MMMM YYYY')}</Text>
                    </div>
                ) : (
                    ''
                )
            }
            footer={footer}
            destroyOnHidden
            data-day-panel
        >
            {body()}
        </Drawer>
    );
};

export default DayDetailDrawer;
