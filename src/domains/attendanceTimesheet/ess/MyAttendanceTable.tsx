// PROTOTYPE-SETUP (Attendance module): ESS → Attendance → "My attendance" — every day of the month: shift, check-in
// ("Edited · checked in at …" under an edited time), check-out ("(auto)" after an automatic check-out, "Missing" when
// an earlier day was never checked out), breaks, hours, location, status and an Action column with "Raise a dispute"
// (disabled with a tooltip saying why — outside the "how far back" window, today, still checked in, payroll processed;
// not shown on full-day leave days; "Edit dispute" while one is open). A row opens the day details panel.
import { Button, Table, Tooltip, Typography } from 'antd';
import dayjs from 'dayjs';

import StatusTag from '@src/components/peko/StatusTag';
import { DAY_STATUS_LABEL } from '@src/prototype/rules/attendance';
import { dayDisputeBlock, editedNote } from '@src/prototype/rules/attendanceEngine';

import { DAY_STATUS_COLOR, displayTime, formatDuration } from '../components/format';
import type { AttendanceDay } from '../types';

const { Text } = Typography;

const breakMins = (d: AttendanceDay) => d.breakMinutes;
const fullLeave = (d: AttendanceDay) => d.status === 'on-leave' && !d.halfLeave;

/** The day's label where it says more (leave type, holiday, "Late · left early"), else the status. */
const statusText = (d: AttendanceDay) => {
    if (d.label === 'Late · left early') return d.label;
    if (d.label && !['present', 'late', 'absent', 'half-day', 'left-early', 'missing-check-out'].includes(d.status)) return d.label;
    return DAY_STATUS_LABEL[d.status] || '—';
};

const MyAttendanceTable = ({
    days,
    today,
    locationName,
    onOpen,
    onDispute,
    onEditDispute,
}: {
    days: AttendanceDay[];
    today: string;
    locationName: (id: string) => string;
    onOpen: (date: string) => void;
    onDispute: (day: AttendanceDay) => void;
    onEditDispute: (day: AttendanceDay) => void;
}) => {
    const rows = days.filter(d => d.date <= today && d.status !== 'upcoming');
    return (
        <Table<AttendanceDay>
            rowKey="date"
            size="small"
            pagination={false}
            scroll={{ x: 1000 }}
            dataSource={[...rows].reverse()}
            locale={{ emptyText: 'No days yet this month.' }}
            onRow={d => ({ onClick: () => onOpen(d.date), className: 'cursor-pointer' })}
            data-my-attendance
            columns={[
                { title: 'Date', key: 'date', width: 110, render: (_, d) => <span className="whitespace-nowrap font-medium">{dayjs(d.date).format('ddd D MMM')}</span> },
                { title: 'Shift', key: 'shift', render: (_, d) => <Text className="whitespace-nowrap text-xs">{d.shiftText ?? ''}</Text> },
                {
                    title: 'Check-in',
                    key: 'in',
                    render: (_, d) =>
                        d.checkIn ? (
                            <>
                                {displayTime(d.checkIn)}
                                {d.inEdited && <span className="block text-[11px] text-[var(--peko-muted)]">{editedNote('in', d.inEdited)}</span>}
                            </>
                        ) : (
                            '—'
                        ),
                },
                {
                    title: 'Check-out',
                    key: 'out',
                    render: (_, d) => {
                        if (d.status === 'missing-check-out') return <StatusTag color="error">Missing</StatusTag>;
                        if (!d.checkOut) return d.checkIn ? <Text type="secondary">Still in</Text> : '—';
                        return (
                            <>
                                {displayTime(d.checkOut)}
                                {d.outDays ? ` (+${d.outDays})` : ''}
                                {d.auto ? ' (auto)' : ''}
                                {d.outEdited && <span className="block text-[11px] text-[var(--peko-muted)]">{editedNote('out', d.outEdited)}</span>}
                            </>
                        );
                    },
                },
                { title: 'Breaks', key: 'brk', render: (_, d) => (breakMins(d) ? formatDuration(breakMins(d)) : '—') },
                { title: 'Hours', key: 'hrs', render: (_, d) => (d.checkIn && d.checkOut ? formatDuration(d.minutesAtWork) : '—') },
                {
                    title: 'Location',
                    key: 'loc',
                    render: (_, d) => (d.locations?.length ? d.locations.map(l => `${locationName(l.location)}${l.client ? ` (${l.client})` : ''}`).join(' → ') : '—'),
                },
                {
                    title: 'Status',
                    key: 'status',
                    render: (_, d) => (
                        <StatusTag color={DAY_STATUS_COLOR[d.status]} className="!m-0">
                            {statusText(d)}
                        </StatusTag>
                    ),
                },
                {
                    title: 'Action',
                    key: 'dispute',
                    fixed: 'right',
                    width: 150,
                    render: (_, d) => {
                        if (fullLeave(d)) return null;
                        const open = d.correction && (d.correction.state === 'pending' || d.correction.state === 'update_requested');
                        if (open)
                            return (
                                <Button
                                    size="small"
                                    type="link"
                                    className="!px-0"
                                    onClick={e => {
                                        e.stopPropagation();
                                        onEditDispute(d);
                                    }}
                                >
                                    Edit dispute
                                </Button>
                            );
                        const block = dayDisputeBlock(d, today);
                        return (
                            <Tooltip title={block}>
                                <Button
                                    size="small"
                                    disabled={Boolean(block)}
                                    onClick={e => {
                                        e.stopPropagation();
                                        onDispute(d);
                                    }}
                                    data-raise-dispute
                                >
                                    Raise a dispute
                                </Button>
                            </Tooltip>
                        );
                    },
                },
            ]}
        />
    );
};

export default MyAttendanceTable;
