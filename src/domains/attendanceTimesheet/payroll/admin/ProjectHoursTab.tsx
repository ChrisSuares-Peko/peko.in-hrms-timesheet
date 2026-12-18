// PROTOTYPE-SETUP (Timesheet update, part 2): Payroll → Timesheet → Hours by project, from the prototype's
// ProjectHours. Month (this and the last two) · Group by: By project / By sub code · department · All logged hours /
// Approved only. Tiles: Hours logged · On projects · Non-project and no code. Table: Project · Sub code · Hours ·
// Share · People · Entries · People (expands one row per employee). Logged entry time only (no breaks or leave).
// PROTOTYPE-SETUP (Timesheet update, 18 Dec): also Reports → By project and sub code (Payroll), and the same report for a
// manager's team (`load` = the team endpoint, no department filter).
import { useEffect, useState } from 'react';

import { Button, Flex, Segmented, Select, Skeleton, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';

import { formatDuration } from '@src/prototype/rules/attendance';

import { CountTile, recentMonths } from './adminShared';
import { getAdminDepartments, getProjectHours } from '../../api';
import type { ProjectHoursReport, ProjectHoursRow } from '../../types';
import { usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

const PROJECT_COLORS = ['#2E62E8', '#0E9384', '#7A5AF8', '#C11574', '#B54708', '#155EEF'];
const colorOf = (r: ProjectHoursRow) => {
    if (!r.project) return '#98A2B3';
    if (r.nonProject) return '#667085';
    const n = [...r.project].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
    return PROJECT_COLORS[n % PROJECT_COLORS.length];
};

const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

type ProjectHoursQuery = { month: string; by: 'project' | 'sub'; department?: string; approved?: boolean };

interface ProjectHoursTabProps {
    month: string;
    onMonth: (m: string) => void;
    /** Where the report comes from (default: Payroll's, for everyone). */
    load?: (q: ProjectHoursQuery) => Promise<ProjectHoursReport | false>;
    /** Show the department filter (default: yes). */
    departments?: boolean;
}

const ProjectHoursTab = ({ month, onMonth, load, departments: showDepartments = true }: ProjectHoursTabProps) => {
    const scope = usePayrollScope();
    const [by, setBy] = useState<'project' | 'sub'>('project');
    const [dept, setDept] = useState('all');
    const [which, setWhich] = useState<'all' | 'approved'>('all');
    const [departments, setDepartments] = useState<string[]>([]);
    const [report, setReport] = useState<ProjectHoursReport | null>(null);
    const [open, setOpen] = useState<string[]>([]);
    useEffect(() => {
        if (showDepartments) getAdminDepartments(scope).then(res => setDepartments(res || []));
    }, [scope, showDepartments]);
    useEffect(() => {
        let live = true;
        setReport(null);
        const q = { month, by, department: dept === 'all' ? undefined : dept, approved: which === 'approved' };
        (load ? load(q) : getProjectHours(scope, q)).then(res => {
            if (live) setReport(res || null);
        });
        return () => {
            live = false;
        };
    }, [scope, month, by, dept, which, load]);

    const total = report?.totals.minutes ?? 0;
    let pairsWord = report?.totals.onProjectsCount === 1 ? 'project' : 'projects';
    if (by === 'sub') pairsWord = 'project / sub code pairs';
    const columns: ColumnsType<ProjectHoursRow> = [
        {
            title: 'Project',
            key: 'p',
            render: (_, r) =>
                r.project ? (
                    <Flex vertical>
                        <Text className="font-medium">{r.project}</Text>
                        <Text type="secondary" className="text-xs">
                            {r.projectName ?? ''}
                            {r.nonProject ? ' · non-project' : ''}
                            {r.archived ? ' · archived' : ''}
                        </Text>
                    </Flex>
                ) : (
                    <Text type="secondary">No project code</Text>
                ),
        },
        ...(by === 'sub'
            ? [
                  {
                      title: 'Sub code',
                      key: 's',
                      render: (_: unknown, r: ProjectHoursRow) =>
                          r.sub ? (
                              <Flex vertical>
                                  <Text>{r.sub}</Text>
                                  <Text type="secondary" className="text-xs">
                                      {r.subName ?? ''}
                                  </Text>
                              </Flex>
                          ) : (
                              <Text type="secondary">—</Text>
                          ),
                  },
              ]
            : []),
        { title: 'Hours', key: 'h', render: (_, r) => <Text className="font-medium tabular-nums">{formatDuration(r.minutes)}</Text> },
        {
            title: 'Share',
            key: 'share',
            width: '22%',
            render: (_, r) => {
                const pct = total ? (r.minutes / total) * 100 : 0;
                return (
                    <Flex align="center" gap={8} className="min-w-[140px]">
                        <div className="h-2 min-w-[80px] flex-1 overflow-hidden rounded bg-[#EEF2F6]">
                            <span className="block h-full rounded" style={{ width: `${pct}%`, background: colorOf(r) }} />
                        </div>
                        <Text type="secondary" className="text-xs tabular-nums">
                            {Math.round(pct)}%
                        </Text>
                    </Flex>
                );
            },
        },
        { title: 'People', key: 'n', render: (_, r) => r.people.length },
        { title: 'Entries', dataIndex: 'entries', key: 'e' },
        {
            title: '',
            key: 'x',
            align: 'right',
            render: (_, r) => {
                const shown = open.includes(r.key);
                return (
                    <Button size="small" type="text" aria-expanded={shown} onClick={() => setOpen(o => (shown ? o.filter(k => k !== r.key) : [...o, r.key]))}>
                        {shown ? 'Hide people' : 'People'}
                    </Button>
                );
            },
        },
    ];

    return (
        <Flex vertical gap={14} className="min-w-0" data-project-hours>
            <Flex gap={10} wrap="wrap" align="center">
                <Segmented<string> value={month} onChange={onMonth} options={recentMonths().map(m => ({ value: m, label: monthName(m) }))} aria-label="Month" />
                <Segmented<'project' | 'sub'>
                    value={by}
                    onChange={v => {
                        setBy(v);
                        setOpen([]);
                    }}
                    options={[
                        { value: 'project', label: 'By project' },
                        { value: 'sub', label: 'By sub code' },
                    ]}
                    aria-label="Group by"
                />
                <span className="flex-1" />
                {showDepartments && (
                    <Select
                        value={dept}
                        onChange={setDept}
                        options={[{ value: 'all', label: 'All departments' }, ...departments.map(d => ({ value: d, label: d }))]}
                        className="!w-[180px]"
                        aria-label="Department"
                    />
                )}
                <Select
                    value={which}
                    onChange={setWhich}
                    options={[
                        { value: 'all', label: 'All logged hours' },
                        { value: 'approved', label: 'Approved only' },
                    ]}
                    className="!w-[170px]"
                    aria-label="Which hours"
                />
            </Flex>
            {!report ? (
                <Skeleton active paragraph={{ rows: 6 }} />
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <CountTile label="Hours logged" value={formatDuration(report.totals.minutes)} sub={`${report.monthLabel}${report.approvedOnly ? ' · approved' : ''}`} />
                        <CountTile
                            label="On projects"
                            value={formatDuration(report.totals.onProjects)}
                            sub={`${report.totals.onProjectsCount} ${pairsWord}`}
                        />
                        <CountTile label="Non-project and no code" value={formatDuration(report.totals.other)} sub="Admin, training, untagged…" />
                    </div>
                    <div className="min-w-0 overflow-hidden rounded-lg border border-solid border-[var(--peko-border)] bg-white">
                        <Table<ProjectHoursRow>
                            rowKey="key"
                            columns={columns}
                            dataSource={report.rows}
                            pagination={false}
                            size="middle"
                            scroll={{ x: 'max-content' }}
                            locale={{ emptyText: `Nothing logged for ${report.monthLabel} with these filters.` }}
                            expandable={{
                                expandedRowKeys: open,
                                showExpandColumn: false,
                                expandedRowRender: r => (
                                    <Flex vertical gap={4} className="pl-4" data-project-people={r.key}>
                                        {r.people.map(p => (
                                            <Flex key={p.employee.id} justify="space-between" className="max-w-[520px] text-[13px]">
                                                <span>
                                                    {p.employee.name} <Text type="secondary">· {p.employee.department}</Text>
                                                </span>
                                                <span className="tabular-nums">{formatDuration(p.minutes)}</span>
                                            </Flex>
                                        ))}
                                    </Flex>
                                ),
                            }}
                        />
                    </div>
                    <Text type="secondary" className="text-xs">
                        Logged time from timesheet entries (breaks and leave aren’t counted). Archived projects are included.
                    </Text>
                </>
            )}
        </Flex>
    );
};

export default ProjectHoursTab;
