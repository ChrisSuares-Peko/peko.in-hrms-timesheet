// PROTOTYPE-SETUP (Attendance module): "Last 10 working days" — newest first (weekly offs and holidays only when
// worked). Columns by mode:
//   both        Date | Check in | Check out | Timesheet (when approval is on) | Hours logged | Overtime | Action
//   attendance  Date | Check in | Check out | Overtime | Action
//   timesheet   Date | Timesheet | Hours logged | Overtime | Action
// Cells open their page (attendance / timesheet / overtime). The Action column stays pinned on the right: View (the
// day in Attendance) and Raise dispute — "Edit dispute" when one is open (approvals start again), disabled with a
// tooltip outside the "how far back" window. Full-day leave: Check in shows "{Type} leave", the other columns NA,
// only View. Missing check-out: "Missing check-out", hours "–". Edited times show "Edited · checked in at …".
import { ReactNode, useState } from 'react';

import { Button, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Link } from 'react-router-dom';

import { EssCard, EssSectionHeading } from '@src/components/ess/EssUi';
import StatusTag from '@src/components/peko/StatusTag';
import { hasCheckIn, hasTimesheets } from '@src/prototype/rules/attendance';
import { editedNote } from '@src/prototype/rules/attendanceEngine';

import CorrectionModal from '../components/CorrectionModal';
import { WEEK_STATUS, displayTime, formatDuration } from '../components/format';
import type { AtsMode, AtsTab, OverviewDay } from '../types';

const OT_COLOR = { pending: 'processing', approved: 'success', rejected: 'error', update_requested: 'warning' } as const;

const Chip = ({ color, children }: { color: string; children: ReactNode }) => (
    <StatusTag color={color} className="!m-0 inline-block whitespace-normal px-2 align-middle text-xs leading-4">
        {children}
    </StatusTag>
);

/** Full-day leave: the day is the leave (no times, no dispute). */
const onLeave = (d: OverviewDay) => d.attendance.status === 'on-leave' && !d.attendance.halfLeave;
const NA = <span className="text-[var(--peko-muted)]">NA</span>;
const Edited = ({ text }: { text: string }) => (text ? <span className="block text-[11px] leading-4 text-[var(--peko-muted)]">{text}</span> : null);

const checkInCell = (d: OverviewDay, today: string) => {
    const a = d.attendance;
    if (onLeave(d)) return <Chip color="purple">{a.label ?? 'Leave'}</Chip>;
    if (a.checkIn) {
        return (
            <>
                {displayTime(a.checkIn)} {a.lateMinutes > 0 && <Chip color="gold">Late</Chip>}
                <Edited text={editedNote('in', a.inEdited)} />
            </>
        );
    }
    if (a.status === 'absent' && d.date <= today) return <Chip color="red">Absent</Chip>;
    return <span className="text-[var(--peko-muted)]">—</span>;
};

// PROTOTYPE-SETUP (HR rules, Slice 4): 12-hour times; a "next day" chip on overnight check-outs. PROTOTYPE-SETUP
// (Attendance module): "(auto)" after an automatic check-out; "Missing check-out" for an earlier day never checked out.
const checkOutCell = (d: OverviewDay) => {
    const a = d.attendance;
    if (onLeave(d)) return NA;
    if (a.checkOut) {
        return (
            <>
                {displayTime(a.checkOut)}
                {a.auto ? ' (auto)' : ''} {a.outDays > 0 && <Chip color="default">{a.outDays === 1 ? 'next day' : `+${a.outDays} days`}</Chip>}
                {(a.earlyMinutes ?? 0) > 0 && <Chip color="gold">Left early</Chip>}
                <Edited text={editedNote('out', a.outEdited)} />
            </>
        );
    }
    if (a.status === 'missing-check-out') return <Chip color="red">Missing check-out</Chip>;
    if (a.checkIn) return <span className="text-[var(--peko-muted)]">{a.carried ? 'Still checked in' : 'Still in'}</span>;
    return <span className="text-[var(--peko-muted)]">—</span>;
};

const timesheetCell = (d: OverviewDay) => {
    if (onLeave(d)) return NA;
    const st = WEEK_STATUS[d.timesheet.weekStatus];
    return <Chip color={st?.color ?? 'default'}>{st?.label ?? d.timesheet.weekStatus}</Chip>;
};

const loggedCell = (d: OverviewDay) => {
    if (onLeave(d)) return NA;
    if (d.attendance.status === 'missing-check-out') return '–';
    return d.timesheet.loggedMinutes ? formatDuration(d.timesheet.loggedMinutes) : <span className="text-[var(--peko-muted)]">0h</span>;
};

const overtimeCell = (d: OverviewDay) => {
    if (onLeave(d)) return NA;
    const o = d.overtime;
    if (o.kind === 'unclaimed') return <Chip color="gold">{formatDuration(o.minutes)} not claimed</Chip>;
    if (o.kind === 'request') return <Chip color={OT_COLOR[o.state === 'cancelled' ? 'pending' : o.state]}>{o.statusLabel}</Chip>;
    return <span className="text-[var(--peko-muted)]">No</span>;
};

interface Col {
    key: string;
    title: string;
    tab: AtsTab;
    /** Overtime opens the tab without a day. */
    withDate: boolean;
    hint: string;
    cell: (d: OverviewDay) => ReactNode;
}

const OvStatusTable = ({
    days,
    mode,
    today,
    linkTo,
    approvalOn = true,
    onChanged,
    className = '',
}: {
    days: OverviewDay[];
    mode: AtsMode;
    today: string;
    linkTo: (tab: AtsTab, date?: string) => string;
    /** Timesheet approval on: the Timesheet (status) column. */
    approvalOn?: boolean;
    /** A dispute was raised or edited — reload the overview. */
    onChanged?: () => void;
    className?: string;
}) => {
    const [dispute, setDispute] = useState<{ date: string; editing: OverviewDay['dispute'] | null } | null>(null);
    const dateTab: AtsTab = mode === 'attendance' ? 'attendance' : 'timesheet';
    const cols: Col[] = [
        {
            key: 'date',
            title: 'Date',
            tab: dateTab,
            withDate: true,
            hint: `Open in ${dateTab === 'attendance' ? 'Attendance' : 'Timesheet'}`,
            cell: d => (
                <span className={`whitespace-nowrap font-medium ${d.date === today ? 'text-[var(--peko-primary-ink)]' : 'text-[var(--peko-text)]'}`}>
                    {dayjs(d.date).format('ddd D MMM')}
                    {d.date === today && <span className="font-normal text-[var(--peko-muted)]"> today</span>}
                </span>
            ),
        },
        ...(hasCheckIn(mode)
            ? [
                  { key: 'in', title: 'Check in', tab: 'attendance' as const, withDate: true, hint: 'Open in Attendance', cell: (d: OverviewDay) => checkInCell(d, today) },
                  { key: 'out', title: 'Check out', tab: 'attendance' as const, withDate: true, hint: 'Open in Attendance', cell: checkOutCell },
              ]
            : []),
        ...(hasTimesheets(mode) && approvalOn ? [{ key: 'ts', title: 'Timesheet', tab: 'timesheet' as const, withDate: true, hint: 'Open in Timesheet', cell: timesheetCell }] : []),
        ...(hasTimesheets(mode) ? [{ key: 'hours', title: 'Hours logged', tab: 'timesheet' as const, withDate: true, hint: 'Open in Timesheet', cell: loggedCell }] : []),
        { key: 'ot', title: 'Overtime', tab: 'overtime', withDate: false, hint: 'Open Overtime', cell: overtimeCell },
    ];

    const columns: ColumnsType<OverviewDay> = [
        ...cols.map(c => ({
            key: c.key,
            title: c.title,
            onCell: () => ({ className: '!p-0' }),
            render: (_: unknown, d: OverviewDay) => (
                <Link
                    to={linkTo(c.tab, c.withDate ? d.date : undefined)}
                    title={c.hint}
                    aria-label={`${dayjs(d.date).format('D MMM')}: ${c.hint}`}
                    className="block min-h-[44px] px-2 py-3 text-sm tabular-nums text-[var(--peko-text)] decoration-[#c4c4c4] underline-offset-[3px] hover:bg-[var(--peko-info-bg)] hover:text-[var(--peko-text)] hover:underline"
                >
                    {c.cell(d)}
                </Link>
            ),
        })),
        {
            key: 'action',
            title: 'Action',
            fixed: 'right' as const,
            width: 190,
            render: (_: unknown, d: OverviewDay) => (
                <div className="flex flex-nowrap gap-1" data-day-actions={d.date}>
                    <Link to={linkTo('attendance', d.date)}>
                        <Button size="small">View</Button>
                    </Link>
                    {hasCheckIn(mode) && !onLeave(d) && d.dispute && (
                        <Tooltip title="A dispute for this day is open. Editing it starts the approvals again.">
                            <Button size="small" type="text" onClick={() => setDispute({ date: d.date, editing: d.dispute })} data-edit-dispute>
                                Edit dispute
                            </Button>
                        </Tooltip>
                    )}
                    {hasCheckIn(mode) && !onLeave(d) && !d.dispute && (
                        <Tooltip title={d.attendance.disputeBlock}>
                            <Button size="small" type="text" disabled={Boolean(d.attendance.disputeBlock)} onClick={() => setDispute({ date: d.date, editing: null })} data-raise-dispute>
                                Raise dispute
                            </Button>
                        </Tooltip>
                    )}
                </div>
            ),
        },
    ];

    return (
        <EssCard label="Last 10 working days" heading={<EssSectionHeading title="Last 10 working days" />} className={className}>
            {/* PROTOTYPE-SETUP (Overview v4, Slice 1): at a fixed height the table fills the card — its rows share the
                spare height (ov-stretch-table) and, if there are more days than fit, it scrolls inside. */}
            <div className="ov-stretch-table overflow-hidden rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
                <Table<OverviewDay>
                    rowKey="date"
                    columns={columns}
                    dataSource={days}
                    pagination={false}
                    size="middle"
                    scroll={{ x: 760 }}
                    locale={{ emptyText: 'No working days yet.' }}
                />
            </div>
            <CorrectionModal
                open={Boolean(dispute)}
                date={dispute?.date ?? null}
                editing={dispute?.editing ?? null}
                onClose={() => setDispute(null)}
                onSubmitted={() => onChanged?.()}
            />
        </EssCard>
    );
};

export default OvStatusTable;
