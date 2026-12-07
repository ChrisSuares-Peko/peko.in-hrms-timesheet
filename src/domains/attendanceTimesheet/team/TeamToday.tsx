// PROTOTYPE-SETUP (Attendance module): "Team today" — the counts, then a Grid / List switch (remembered per browser).
// Grid: one card per person — photo or initials, name, email, ID · title, a status chip (Present / Present · late,
// Checked out, Yet to check in, On leave, Absent, Weekly off / Holiday), then Shift · Attendance ("In 9:40 AM · Out
// 6:35 PM · 8h 55m at work", "(auto)", "Edited · checked in at …") · Timesheet (hours logged today; leave shows "On
// leave"). List: a table with the same. Someone still on last night's night shift is Present with "In 10:00 PM (Fri 4
// Dec)". A card or row opens the team member summary.
// PROTOTYPE-SETUP: ESS Service 1, Slice 6 — "Team today" tab of ESS - Manager "My team": counts on top, then one
// card per direct report with today's status, check-in / out, time at work and time logged. In timesheet mode
// there is no check-in, so the cards show time logged only.
import { useEffect, useState } from 'react';


import { Avatar, Col, Flex, Row, Segmented, Skeleton, Table, Typography } from 'antd';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';

import StatusTag from '@src/components/peko/StatusTag';
import { hasCheckIn as checkInOn, hasTimesheets } from '@src/prototype/rules/attendance';
import { editedNote } from '@src/prototype/rules/attendanceEngine';

import { getTeamToday } from '../api';
import { CountTile, NoTeamEmpty } from './teamShared';
import { displayTime, displayTimeOn, fmtDay, formatDuration } from '../components/format';
import { useAtsPaths } from '../hooks/useAtsPaths';
import { useAtsScope } from '../hooks/useAtsScope';
import type { AtsMode, TeamTodayRow, TeamTodayView } from '../types';

/** The card's status chip. */
const chipOf = (row: TeamTodayRow): { text: string; color: string } => {
    if (row.status === 'on-leave') return { text: 'On leave', color: 'purple' };
    if (row.status === 'holiday') return { text: 'Holiday', color: 'purple' };
    if (row.status === 'weekly-off') return { text: 'Weekly off', color: 'default' };
    if (row.status === 'absent') return { text: 'Absent', color: 'error' };
    if (row.checkOut) return { text: 'Checked out', color: 'default' };
    if (row.checkIn) return (row.lateMinutes ?? 0) > 0 ? { text: 'Present · late', color: 'warning' } : { text: 'Present', color: 'success' };
    if (row.status === 'worked-off-day') return { text: 'Present', color: 'success' };
    return { text: 'Yet to check in', color: 'default' };
};

/** "In 9:40 AM · Out 6:35 PM (auto) · 8h 55m at work" / "In 10:00 PM (Fri 4 Dec) · 3h 10m so far". */
const attendanceLine = (row: TeamTodayRow) => {
    if (!row.checkIn) return row.openFrom ? `Still checked in from ${dayjs(row.openFrom.date).format('ddd D MMM')}` : '—';
    const since = row.sessionDate ? ` (${dayjs(row.sessionDate).format('ddd D MMM')})` : '';
    const inPart = `In ${displayTime(row.checkIn)}${since}`;
    if (!row.checkOut) return `${inPart} · ${formatDuration(row.minutesAtWork)} so far`;
    return `${inPart} · Out ${displayTimeOn(row.checkOut, row.outDays ?? 0)}${row.auto ? ' (auto)' : ''} · ${formatDuration(row.minutesAtWork)} at work`;
};

const editedLine = (row: TeamTodayRow) => [editedNote('in', row.inEdited), editedNote('out', row.outEdited)].filter(Boolean).join(' · ');

const timesheetLine = (row: TeamTodayRow) => (row.status === 'on-leave' ? 'On leave' : `${formatDuration(row.loggedMinutesToday)} logged`);

const Line = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <Flex gap={8} className="text-sm">
        <Typography.Text type="secondary" className="w-[84px] shrink-0 text-xs leading-5">
            {label}
        </Typography.Text>
        <span className="min-w-0 text-[var(--peko-text)]">{children}</span>
    </Flex>
);

const MemberCard = ({ row, hasCheckIn, hasTs, onOpen }: { row: TeamTodayRow; hasCheckIn: boolean; hasTs: boolean; onOpen: () => void }) => {
    const chip = chipOf(row);
    const edited = editedLine(row);
    return (
        <button
            type="button"
            onClick={onOpen}
            className="h-full w-full cursor-pointer rounded-lg border border-solid border-[var(--peko-border)] bg-white p-4 text-left transition-colors hover:border-[var(--peko-primary)]"
            data-team-card={row.employee.employeeId}
        >
            <Flex vertical gap={12}>
                <Flex justify="space-between" align="flex-start" gap={8}>
                    <Flex gap={10} align="center" className="min-w-0">
                        <Avatar className="shrink-0 !bg-[var(--peko-primary-bg,#FFF1F0)] !text-[var(--peko-primary)]">{initials(row.employee.name)}</Avatar>
                        <Flex vertical className="min-w-0">
                            <Typography.Text strong className="truncate">
                                {row.employee.name}
                            </Typography.Text>
                            {row.email && (
                                <Typography.Text type="secondary" className="truncate text-xs">
                                    {row.email}
                                </Typography.Text>
                            )}
                            <Typography.Text type="secondary" className="truncate text-xs">
                                {row.employee.employeeId} · {row.employee.designation}
                            </Typography.Text>
                        </Flex>
                    </Flex>
                    {hasCheckIn && (
                        <StatusTag color={chip.color} className="!m-0 shrink-0">
                            {chip.text}
                        </StatusTag>
                    )}
                </Flex>
                <Flex vertical gap={4}>
                    {row.shiftText && <Line label="Shift">{row.shiftText}</Line>}
                    {hasCheckIn && (
                        <Line label="Attendance">
                            {attendanceLine(row)}
                            {edited && <span className="block text-[11px] text-[var(--peko-muted)]">{edited}</span>}
                        </Line>
                    )}
                    {hasTs && <Line label="Timesheet">{timesheetLine(row)}</Line>}
                </Flex>
            </Flex>
        </button>
    );
};

const initials = (name: string) =>
    name
        .split(' ')
        .map(p => p[0])
        .join('')
        .slice(0, 2);

type ViewKind = 'grid' | 'list';
const VIEW_KEY = 'peko-team-today-view';
const readView = (): ViewKind => {
    try {
        return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
    } catch {
        return 'grid';
    }
};

const TeamToday = ({ mode }: { mode: AtsMode }) => {
    const scope = useAtsScope();
    const paths = useAtsPaths();
    const navigate = useNavigate();
    const [data, setData] = useState<TeamTodayView | null>(null);
    const [loading, setLoading] = useState(true);
    const hasCheckIn = checkInOn(mode);
    const hasTs = hasTimesheets(mode);
    // PROTOTYPE-SETUP (Attendance module): Grid / List, remembered per browser.
    const [view, setView] = useState<ViewKind>(readView);
    const changeView = (v: ViewKind) => {
        setView(v);
        try {
            window.localStorage.setItem(VIEW_KEY, v);
        } catch {
            // private window or blocked storage: the choice lasts for this visit
        }
    };

    useEffect(() => {
        let alive = true;
        setLoading(true);
        getTeamToday(scope).then(res => {
            if (!alive) return;
            setData(res || null);
            setLoading(false);
        });
        return () => {
            alive = false;
        };
    }, [scope]);

    if (loading) {
        return (
            <Flex vertical gap={16}>
                <Row gutter={[12, 12]}>
                    {[0, 1, 2, 3].map(i => (
                        <Col key={i} xs={12} md={6}>
                            <Skeleton.Button active block style={{ height: 72 }} />
                        </Col>
                    ))}
                </Row>
                <Skeleton active avatar paragraph={{ rows: 4 }} />
            </Flex>
        );
    }
    if (!data || !data.rows.length) return <NoTeamEmpty />;

    const { counts, rows } = data;
    const loggedSome = rows.filter(r => r.loggedMinutesToday > 0).length;
    const tiles = hasCheckIn
        ? [
              { label: 'Checked in', value: counts.checkedIn },
              { label: 'Late', value: counts.late },
              { label: 'Yet to check in', value: counts.notCheckedIn },
              { label: 'On leave', value: counts.onLeave },
          ]
        : [
              { label: 'In the team', value: rows.length },
              { label: 'Logged time today', value: loggedSome },
              { label: 'Nothing logged yet', value: rows.length - loggedSome - counts.onLeave },
              { label: 'On leave', value: counts.onLeave },
          ];

    return (
        <Flex vertical gap={16}>
            <Typography.Text type="secondary">{fmtDay(data.date)} · {rows.length} direct reports</Typography.Text>
            <Row gutter={[12, 12]}>
                {tiles.map(tile => (
                    <Col key={tile.label} xs={12} md={6}>
                        <CountTile label={tile.label} value={Math.max(0, tile.value)} />
                    </Col>
                ))}
            </Row>
            <Flex justify="end">
                <Segmented<ViewKind>
                    value={view}
                    onChange={changeView}
                    options={[
                        { value: 'grid', label: 'Grid' },
                        { value: 'list', label: 'List' },
                    ]}
                    aria-label="Grid or list"
                    data-team-view
                />
            </Flex>
            {view === 'grid' ? (
                <Row gutter={[12, 12]}>
                    {rows.map(row => (
                        <Col key={row.employee.id} xs={24} md={12} xl={8}>
                            <MemberCard row={row} hasCheckIn={hasCheckIn} hasTs={hasTs} onOpen={() => navigate(paths.member(row.employee.id, { date: data.date }))} />
                        </Col>
                    ))}
                </Row>
            ) : (
                <Table<TeamTodayRow>
                    rowKey={r => r.employee.id}
                    size="small"
                    pagination={false}
                    scroll={{ x: 900 }}
                    dataSource={rows}
                    onRow={r => ({ onClick: () => navigate(paths.member(r.employee.id, { date: data.date })), className: 'cursor-pointer' })}
                    data-team-list
                    columns={[
                        {
                            title: 'Employee',
                            key: 'e',
                            render: (_, r) => (
                                <Flex vertical>
                                    <Typography.Text strong>{r.employee.name}</Typography.Text>
                                    <Typography.Text type="secondary" className="text-xs">
                                        {r.employee.employeeId} · {r.employee.designation}
                                    </Typography.Text>
                                </Flex>
                            ),
                        },
                        ...(hasCheckIn
                            ? [
                                  {
                                      title: 'Status',
                                      key: 's',
                                      render: (_: unknown, r: TeamTodayRow) => {
                                          const c = chipOf(r);
                                          return <StatusTag color={c.color}>{c.text}</StatusTag>;
                                      },
                                  },
                              ]
                            : []),
                        { title: 'Shift', key: 'sh', render: (_, r) => r.shiftText ?? '—' },
                        ...(hasCheckIn
                            ? [
                                  {
                                      title: 'Attendance',
                                      key: 'a',
                                      render: (_: unknown, r: TeamTodayRow) => (
                                          <>
                                              {attendanceLine(r)}
                                              {editedLine(r) && <span className="block text-[11px] text-[var(--peko-muted)]">{editedLine(r)}</span>}
                                          </>
                                      ),
                                  },
                              ]
                            : []),
                        ...(hasTs ? [{ title: 'Timesheet', key: 't', render: (_: unknown, r: TeamTodayRow) => timesheetLine(r) }] : []),
                    ]}
                />
            )}
        </Flex>
    );
};

export default TeamToday;
