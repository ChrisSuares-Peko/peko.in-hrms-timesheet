// PROTOTYPE-SETUP (Timesheet update, 18 Dec): Reports for managers (their team) and Admin / HR (everyone), from the
// prototype's TsReports.
//   By person ................. month (this and two before); tiles Hours logged (of needed so far) · Overtime logged ·
//                               People (n with short days); table Team member / Employee · (Department) · Logged ·
//                               Needed · Difference · Short days (1h+) · Overtime · Most time on · Weeks approved
//   By project and sub code ... Payroll's Hours by project, limited to the team for a manager
import { useCallback, useEffect, useState } from 'react';

import { InfoCircleOutlined } from '@ant-design/icons';
import { Flex, Segmented, Select, Skeleton, Table, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';

import StatusTag from '@src/components/peko/StatusTag';
import { formatDuration } from '@src/prototype/rules/attendance';
import { differenceText } from '@src/prototype/rules/timesheetReview';

import { useReviewScope } from './reviewShared';
import { getAdminDepartments, getTeamProjectHours, getTsPeopleReport, type TsAudience } from '../api';
import { CountTile, recentMonths } from '../payroll/admin/adminShared';
import ProjectHoursTab from '../payroll/admin/ProjectHoursTab';
import type { TsPeopleReport, TsPeopleRow } from '../types';

const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

const TsReports = ({ audience }: { audience: TsAudience }) => {
    const scope = useReviewScope(audience);
    const hr = audience === 'hr';
    const [view, setView] = useState<'person' | 'project'>('person');
    const [month, setMonth] = useState(recentMonths()[0]);
    const [dept, setDept] = useState('all');
    const [departments, setDepartments] = useState<string[]>([]);
    const [report, setReport] = useState<TsPeopleReport | null>(null);

    useEffect(() => {
        if (hr) getAdminDepartments(scope).then(res => setDepartments(res || []));
    }, [hr, scope]);
    useEffect(() => {
        if (view !== 'person') return undefined;
        let live = true;
        setReport(null);
        getTsPeopleReport(scope, audience, month, dept === 'all' ? undefined : dept).then(res => {
            if (live) setReport(res || null);
        });
        return () => {
            live = false;
        };
    }, [scope, audience, month, dept, view]);
    const loadTeamHours = useCallback((q: { month: string; by: 'project' | 'sub'; approved?: boolean }) => getTeamProjectHours(scope, q), [scope]);

    const columns: ColumnsType<TsPeopleRow> = [
        {
            title: hr ? 'Employee' : 'Team member',
            key: 'who',
            render: (_, r) => (
                <Flex vertical>
                    <b className="font-medium">{r.employee.name}</b>
                    <span className="text-xs text-[var(--peko-muted)]">{r.employee.designation}</span>
                </Flex>
            ),
        },
        ...(hr ? [{ title: 'Department', key: 'dept', render: (_: unknown, r: TsPeopleRow) => r.employee.department }] : []),
        { title: 'Logged', key: 'logged', render: (_, r) => formatDuration(r.loggedMinutes) },
        { title: 'Needed', key: 'needed', render: (_, r) => formatDuration(r.neededMinutes) },
        {
            title: 'Difference',
            key: 'diff',
            render: (_, r) => <span className={r.loggedMinutes < r.neededMinutes ? 'text-[var(--peko-error-ink)]' : ''}>{differenceText(r.loggedMinutes, r.neededMinutes)}</span>,
        },
        {
            title: (
                <span>
                    Short days{' '}
                    <Tooltip title="Working days with an hour or more not logged.">
                        <InfoCircleOutlined className="text-[var(--peko-faint)]" />
                    </Tooltip>
                </span>
            ),
            key: 'short',
            render: (_, r) => (r.shortDays ? <StatusTag tone="error">{r.shortDays}</StatusTag> : <span className="text-[var(--peko-muted)]">None</span>),
        },
        { title: 'Overtime', key: 'ot', render: (_, r) => (r.overtimeMinutes ? <StatusTag tone="warning">{formatDuration(r.overtimeMinutes)}</StatusTag> : <span className="text-[var(--peko-muted)]">None</span>) },
        {
            title: 'Most time on',
            key: 'top',
            render: (_, r) =>
                r.topCode ? (
                    <Flex vertical>
                        <span>{r.topCode.code}</span>
                        <span className="text-xs text-[var(--peko-muted)]">{r.topCode.name}</span>
                    </Flex>
                ) : (
                    <span className="text-[var(--peko-muted)]">—</span>
                ),
        },
        ...(report?.approvalOn ? [{ title: 'Weeks approved', key: 'wk', render: (_: unknown, r: TsPeopleRow) => `${r.weeksApproved} of ${r.weeks}` }] : []),
    ];

    return (
        <Flex vertical gap={14} className="min-w-0" data-ts-reports={audience}>
            <Flex gap={10} wrap="wrap" align="center">
                <Segmented<'person' | 'project'>
                    value={view}
                    onChange={setView}
                    aria-label="Report"
                    options={[
                        { value: 'person', label: 'By person' },
                        { value: 'project', label: 'By project and sub code' },
                    ]}
                />
                {view === 'person' && <Segmented<string> style={{ maxWidth: '100%', overflowX: 'auto' }} value={month} onChange={setMonth} aria-label="Month" options={recentMonths().map(m => ({ value: m, label: monthName(m) }))} />}
                <span className="flex-1" />
                {view === 'person' && hr && (
                    <Select
                        value={dept}
                        onChange={setDept}
                        aria-label="Department"
                        className="min-w-[180px]"
                        options={[{ value: 'all', label: 'All departments' }, ...departments.map(d => ({ value: d, label: d }))]}
                    />
                )}
            </Flex>
            {view === 'project' && (hr ? <ProjectHoursTab month={month} onMonth={setMonth} /> : <ProjectHoursTab month={month} onMonth={setMonth} load={loadTeamHours} departments={false} />)}
            {view === 'person' &&
                (!report ? (
                    <Skeleton active paragraph={{ rows: 6 }} />
                ) : (
                    <>
                        <div className="peko-kpi-strip grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <CountTile label="Hours logged" value={formatDuration(report.totals.loggedMinutes)} sub={`of ${formatDuration(report.totals.neededMinutes)} needed so far`} />
                            <CountTile label="Overtime logged" value={formatDuration(report.totals.overtimeMinutes)} sub="beyond the day’s hours" />
                            <CountTile label="People" value={report.totals.people} sub={`${report.totals.withShortDays} with short days`} />
                        </div>
                        <div className="min-w-0 overflow-hidden rounded-[var(--peko-radius-card,8px)] border border-solid border-[var(--peko-border)] bg-white">
                            <Table<TsPeopleRow>
                                rowKey={r => r.employee.id}
                                columns={columns}
                                dataSource={report.rows}
                                pagination={false}
                                size="middle"
                                scroll={{ x: 'max-content' }}
                                locale={{ emptyText: 'No one to show.' }}
                            />
                        </div>
                        <Typography.Text type="secondary" className="text-xs">
                            Counts days up to today. Needed = the hours each working day needs; leave and holidays fill their own hours.
                        </Typography.Text>
                    </>
                ))}
        </Flex>
    );
};

export default TsReports;
